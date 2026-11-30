import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import path from 'node:path';
import { once } from 'node:events';

export async function verifyPostgrest(sql, { port, executable, postgresBin, tenant, campaign, actor, business }) {
  const password = randomBytes(24).toString('hex');
  const secret = randomBytes(48).toString('hex');
  await sql.query(`
    CREATE ROLE gate1d_authenticator NOINHERIT LOGIN PASSWORD '${password}';
    GRANT anon, authenticated, service_role TO gate1d_authenticator;
  `);
  const server = spawn(executable, [], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'path')),
      PATH: postgresBin + path.delimiter + process.env.PATH,
      PGRST_DB_URI: `postgresql://gate1d_authenticator:${password}@127.0.0.1:${port}/postgres`,
      PGRST_DB_SCHEMAS: 'public',
      PGRST_DB_ANON_ROLE: 'anon',
      PGRST_DB_CHANNEL_ENABLED: 'false',
      PGRST_JWT_SECRET: secret,
      PGRST_SERVER_HOST: '127.0.0.1',
      PGRST_SERVER_PORT: '55420',
    },
  });
  const exited = once(server, 'exit').catch(() => {});
  server.stderr.setEncoding('utf8').on('data', chunk => process.stderr.write(chunk));
  server.stdout.setEncoding('utf8').on('data', chunk => process.stdout.write(chunk));
  let started = false;
  let readiness = 'sem resposta';
  const api = 'http://127.0.0.1:55420';
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = (role, key = secret) => {
    const unsigned = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role, sub: actor, exp: Math.floor(Date.now() / 1000) + 300 })}`;
    return `${unsigned}.${createHmac('sha256', key).update(unsigned).digest('base64url')}`;
  };
  const request = (resource, bearer, method = 'GET', body) => fetch(api + resource, {
    method,
    headers: {
      ...(bearer && { Authorization: 'Bearer ' + bearer }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(3000),
  });
  try {
    for (let attempt = 0; attempt < 90; attempt++) {
      if (server.exitCode !== null) break;
      try {
        const response = await request('/commercial_campaigns?select=id&limit=1', token('service_role'));
        readiness = response.status + " " + (await response.text()).slice(0, 200);
        if (response.ok) {
          started = true;
          break;
        }
      } catch (error) { readiness = error.cause?.code ?? error.message; }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    assert.ok(started, 'PostgREST nao atingiu prontidao, exit=' + server.exitCode + ', HTTP=' + readiness);
    const payload = { p_tenant_id: tenant, p_campaign_id: campaign, p_actor_id: actor, p_expected: 'ended',
      p_status: 'active', p_confirmed: true, p_reason: 'Homologacao local por PostgREST' };
    const signUp = { p_tenant_id: tenant, p_business_id: business, p_actor_id: actor, p_condition: 'avista_1200' };
    for (const bearer of [undefined, token('authenticated')]) {
      for (const [resource, method, body] of [
        ['/commercial_campaign_exceptions?select=id', 'GET'],
        ['/commercial_campaigns?select=id', 'GET'],
        ['/commercial_campaigns?id=eq.' + campaign, 'PATCH', { status: 'active' }],
        ['/rpc/set_pedra_campaign_status', 'POST', payload],
        ['/rpc/finalize_pedra_campaign_signup', 'POST', signUp],
      ]) {
        const response = await request(resource, bearer, method, body);
        assert.ok([401, 403, 404].includes(response.status), `${method} ${resource}: ${response.status}`);
        await response.text();
      }
    }
    const forged = await request('/rpc/set_pedra_campaign_status', token('service_role', 'fixture-wrong-key'), 'POST', payload);
    assert.equal(forged.status, 401);
    await forged.text();
    const service = token('service_role');
    const cross = await request('/rpc/set_pedra_campaign_status', service, 'POST', {
      ...payload, p_tenant_id: '22222222-2222-2222-2222-222222222222',
    });
    assert.ok(!cross.ok);
    await cross.text();
    const allowed = await request('/rpc/set_pedra_campaign_status', service, 'POST', payload);
    assert.ok(allowed.ok, await allowed.text());
    const result = await sql.query('SELECT status FROM public.commercial_campaigns WHERE id=$1', [campaign]);
    assert.equal(result.rows[0].status, 'active');
    console.log('PASS PostgREST HTTP: JWT valido, assinatura invalida, grants, RPC e isolamento por tenant');
  } finally {
    if (server.exitCode === null) server.kill();
    await exited;
  }
}
