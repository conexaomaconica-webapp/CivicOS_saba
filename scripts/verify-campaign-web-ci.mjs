import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function runCampaignWebChecks({ api, env, users, request, tenantId }) {
  const requireWeb = createRequire(path.resolve('apps/web/package.json'));
  const { chromium, expect } = requireWeb('@playwright/test');
  const { createServerClient } = requireWeb('@supabase/ssr');
  const port = 3012;
  const desktop = 'http://127.0.0.1:' + port;
  const mobile = 'http://localhost:' + port;
  const output = path.resolve('campaign-web-evidence');
  await mkdir(output, { recursive: true });
  const dev = spawn(process.execPath, [
    requireWeb.resolve('next/dist/bin/next'), 'dev', '--port', String(port), '--hostname', '127.0.0.1',
  ], {
    cwd: path.resolve('apps/web'),
    env: {
      ...process.env,
      VERCEL_ENV: '',
      NEXT_TELEMETRY_DISABLED: '1',
      NEXT_PUBLIC_SUPABASE_URL: api.origin,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: env.ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY,
      FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED: 'true',
      PEDRA_CAMPAIGN_READ_ONLY: 'false',
      ASAAS_ENVIRONMENT: 'sandbox',
      ASAAS_API_KEY: '',
      ASAAS_ACCESS_TOKEN: '',
      ASAAS_API_URL: 'https://api-sandbox.asaas.com/v3',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  for (const stream of [dev.stdout, dev.stderr]) {
    stream.on('data', data => { serverLog = (serverLog + data.toString()).slice(-18000); });
  }
  const exited = once(dev, 'exit').catch(() => {});
  let browser;
  try {
    let started = false;
    for (let i = 0; i < 90; i++) {
      if (dev.exitCode !== null) break;
      try {
        const reply = await fetch(desktop + '/admin/campanhas', { redirect: 'manual', signal: AbortSignal.timeout(1500) });
        if (reply.status === 307 && reply.headers.get('location')?.includes('/login')) {
          started = true;
          break;
        }
      } catch {}
      await delay(500);
    }
    assert.ok(started, 'Web não redirecionou visitante anônimo para login');

    browser = await chromium.launch({ headless: true });
    async function pageFor(user, url, viewport) {
      const context = await browser.newContext({ viewport });
      if (user) {
        const jar = new Map();
        const client = createServerClient(api.origin, env.ANON_KEY, {
          cookies: {
            getAll: () => [...jar.values()],
            setAll: (items) => { for (const item of items) jar.set(item.name, item); },
          },
        });
        const result = await client.auth.setSession({ access_token: user.access_token, refresh_token: user.refresh_token });
        assert.ok(!result.error && result.data.user?.id === user.user.id);
        assert.ok(jar.size);
        await context.addCookies([...jar.values()].map(({ name, value }) => ({ name, value, url })));
      }
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      page.setDefaultNavigationTimeout(60000);
      return page;
    }

    const denied = await pageFor(users[2], desktop, { width: 1440, height: 900 });
    await denied.goto(desktop + '/admin/campanhas');
    assert.ok(!new URL(denied.url()).pathname.startsWith('/admin/'));
    await denied.context().close();
    console.log('PASS Web sem sessão e usuário comum sem acesso administrativo');

    const page = await pageFor(users[0], desktop, { width: 1440, height: 900 });
    await page.goto(desktop + '/admin/campanhas');
    await expect(page.getByRole('heading', { name: 'Campanhas Promocionais' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reativar' })).toBeEnabled();
    await page.screenshot({ path: path.join(output, 'campanhas-desktop-pausada.png'), fullPage: true });

    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Reativar' }).click();
    await expect(page.getByRole('button', { name: 'Pausar' })).toBeEnabled();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Encerrar campanha' }).click();
    const reason = page.getByRole('textbox', { name: /justificativa para reativação/i });
    await expect(reason).toBeVisible();
    await reason.fill('Homologação fictícia do retorno ao estado ativo');
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Reativar' }).click();
    await expect(page.getByRole('button', { name: 'Pausar' })).toBeEnabled();
    await page.getByRole('button', { name: 'Pausar' }).click();
    await expect(page.getByRole('button', { name: 'Reativar' })).toBeEnabled();
    console.log('PASS Web pausada, ativa, encerramento confirmado e reativação com justificativa');

    await page.getByPlaceholder('E-mail do responsável').fill('exception-ui@example.test');
    await page.getByPlaceholder(/Justificativa obrigatória para auditoria/).fill('Exceção individual de homologação fictícia');
    await page.getByRole('button', { name: /autorizar exceção/i }).click();
    await expect(page.getByText('Exceção individual registrada com auditoria.')).toBeVisible();
    await page.getByTitle('Revogar exceção').click();
    await expect(page.getByText('Exceção revogada.')).toBeVisible();
    console.log('PASS Web concessão e revogação de exceção');

    await page.goto(desktop + '/admin/planos');
    await expect(page.getByRole('heading', { name: /central comercial de planos/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reativar' })).toBeEnabled();
    await page.goto(desktop + '/admin/empresas/nova');
    await expect(page.getByRole('heading', { name: /cadastrar anunciante/i })).toBeVisible();
    await expect(page.getByRole('combobox').filter({ has: page.locator('option[value="acacia"]') })).toBeEnabled();
    async function rows(query) {
      const response = await request('/rest/v1/' + query, { key: env.SERVICE_ROLE_KEY });
      assert.ok(response.ok, query + ' HTTP ' + response.status);
      return response.json();
    }
    const campaignQuery = 'commercial_campaigns?select=status,redeemed_count&tenant_id=eq.' + tenantId;
    const before = await rows(campaignQuery);
    assert.equal(before[0]?.status, 'paused');
    for (const [name, value] of Object.entries({
      responsibleName: 'Responsavel Ficticio', responsibleEmail: 'acacia-regular@example.test',
      temporaryPassword: 'FixtureAcacia2026!Aa', confirmTemporaryPassword: 'FixtureAcacia2026!Aa',
      tradingName: 'Empresa Ficticia Acacia', legalName: 'Empresa Ficticia Acacia Ltda', cnpj: '98765432000100',
    })) {
      await page.locator('input[name="' + name + '"]').fill(value);
    }
    await page.locator('select[name="categoryId"]').selectOption('77777777-7777-7777-7777-777777777777');
    await page.getByRole('combobox').filter({ has: page.locator('option[value="acacia"]') }).selectOption('acacia');
    await page.getByRole('button', { name: 'Cadastrar anunciante', exact: true }).click();
    await page.waitForURL(/\/vinculo-maconico(?:[?#]|$)/);
    const companies = await rows('businesses?select=id,owner_id,plan_tier,commercial_status&tenant_id=eq.' + tenantId + '&cnpj=eq.98765432000100');
    assert.equal(companies.length, 1);
    const [company] = companies;
    assert.equal(company.plan_tier, 'acacia');
    assert.equal(company.commercial_status, 'pre_cadastro');
    const businessFilter = '&business_id=eq.' + company.id;
    assert.deepEqual(await rows('business_recognitions?select=id' + businessFilter), []);
    assert.deepEqual(await rows('business_commercial_terms?select=id' + businessFilter), []);
    assert.deepEqual(await rows(campaignQuery), before);
    const membership = await rows('tenant_members?select=membership_source&tenant_id=eq.' + tenantId + '&user_id=eq.' + company.owner_id);
    assert.deepEqual(membership, [{ membership_source: 'admin_advertiser_creation' }]);
    console.log('PASS Web cria Acácia regular com membership real, sem termos promocionais, reconhecimento ou consumo de vaga');

    await page.goto(desktop + '/admin/campanhas');
    await page.getByText('Nova campanha', { exact: true }).click();
    await page.locator('select[name="planCode"]').selectOption('compasso');
    const draftFields = {
      name: 'Campanha fictícia do CI', payInFull: '500,50', installmentTotal: '550',
      installments: '4', durationMonths: '12', maxRedemptions: '10',
      startsAt: '2027-01-01', endsAt: '2027-01-31',
    };
    for (const [name, value] of Object.entries(draftFields)) {
      await page.locator('input[name="' + name + '"]').fill(value);
    }
    await page.getByRole('button', { name: 'Criar rascunho' }).click();
    await expect(page.getByText('Campanha criada em rascunho.', { exact: true })).toBeVisible();
    await expect(page.getByText(draftFields.name, { exact: true })).toBeVisible();
    const drafts = await rows('commercial_campaigns?select=tenant_id,status,visibility,recognition_key,redeemed_count&status=eq.draft');
    assert.deepEqual(drafts, [{
      tenant_id: tenantId, status: 'draft', visibility: 'admin_only', recognition_key: null, redeemed_count: 0,
    }]);
    assert.deepEqual(await rows(campaignQuery + '&code=eq.PEDRA_FUNDAMENTAL'), before);
    console.log('PASS Web cria e lista rascunho privado sem alterar a campanha Pedra Fundamental');

    const mobilePage = await pageFor(users[1], mobile, { width: 390, height: 844 });
    await mobilePage.goto(mobile + '/admin/campanhas');
    await expect(mobilePage.getByRole('heading', { name: 'Campanhas Promocionais' })).toBeVisible();
    await expect(mobilePage.getByRole('button', { name: 'Pausar' })).toBeEnabled();
    await mobilePage.screenshot({ path: path.join(output, 'campanhas-mobile-ativa.png'), fullPage: true });
    console.log('PASS Web autenticado em desktop e mobile com domínios vinculados a tenants distintos');
  } catch (error) {
    console.error(serverLog);
    throw error;
  } finally {
    if (browser) await browser.close();
    if (dev.exitCode === null) dev.kill();
    await exited;
  }
}
