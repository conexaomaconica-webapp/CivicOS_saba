import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const { createRequire } = await import('node:module');
const { pathToFileURL } = await import('node:url');
const require = createRequire(path.resolve('.gate1d.tmp/pg/package.json'));
const { default: EmbeddedPostgres } = await import(pathToFileURL(require.resolve('embedded-postgres')));
const pg = require('pg');
const tenant = '11111111-1111-1111-1111-111111111111';
const actor = '99999999-9999-9999-9999-999999999999';
const first = '33333333-3333-3333-3333-333333333341';
const second = '33333333-3333-3333-3333-333333333342';
const prior = '33333333-3333-3333-3333-333333333331';
const port = 55419;
const options = {
  user: 'postgres', password: 'gate1d-local-only', port,
  databaseDir: path.resolve('.gate1d.tmp/pg/cluster-' + process.pid),
  postgresFlags: ['-h', '127.0.0.1'],
  initdbFlags: ['--locale=C', '--encoding=UTF8', '--no-sync'], persistent: false, autoRehydrateSymlinks: true, onLog: console.log, onError: console.error,
};
const cluster = new EmbeddedPostgres(options);
const { spawn } = await import('node:child_process');
const { once } = await import('node:events');
const packageRequire = createRequire(require.resolve('embedded-postgres'));
const { pg_ctl: pgCtl } = await import(pathToFileURL(packageRequire.resolve('@embedded-postgres/windows-x64')));
const runPgCtl = async args => {
  const child = spawn(pgCtl, ['-D', options.databaseDir, ...args], { stdio: 'ignore', windowsHide: true });
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, 'pg_ctl ' + args.at(-1) + ': consulte ' + options.databaseDir + '.log');
};
const clients = [];
const connect = async () => {
  const client = new pg.Client({ host: '127.0.0.1', port, user: options.user, password: options.password, database: 'postgres' });
  clients.push(client);
  await client.connect();
  await client.query("SET statement_timeout='10s'");
  return client;
};
const apply = async (sql, name) => sql.query(await readFile(path.join(root, 'supabase', name), 'utf8'));
const confirm = (sql, business = first) => sql.query('SELECT public.finalize_pedra_campaign_signup($1,$2,$3,$4)', [tenant, business, actor, 'avista_1200']);
const outcome = (promise) => promise.then(() => null, error => error);
const source = await readFile(path.resolve('apps/web/src/lib/commercial/__tests__/campaign-pedra-closure.test.ts'), 'utf8');
const fixture = source.match(/await db\.exec\(`([\s\S]+?)`\);/)?.[1];
assert.ok(fixture);
const ids = { TENANT_A: tenant, TENANT_B: '22222222-2222-2222-2222-222222222222', ADMIN_ID: actor, BIZ_PENDING_ID: prior };

await cluster.initialise();
try {
  await runPgCtl(['-w', '-t', '30', '-l', options.databaseDir + '.log', '-o', '-p 55419 -h 127.0.0.1', 'start']);
} catch (error) {
  console.error(error.stderr);
  throw error;
}
try {
  const control = await connect();
  const a = await connect();
  const b = await connect();
  const pid = (await b.query('SELECT pg_backend_pid() AS id')).rows[0].id;
  assert.notEqual(pid, (await a.query('SELECT pg_backend_pid() AS id')).rows[0].id);
  console.log((await control.query('SHOW server_version')).rows[0]);
  await control.query(fixture.replace(/\$\{([A-Z_]+)\}/g, (_, key) => {
    assert.ok(ids[key], key);
    return ids[key];
  }));
  await control.query('ALTER ROLE service_role BYPASSRLS');
  await apply(control, 'migrations/257_commercial_campaigns_pedra_closure.sql');
  await apply(control, 'migrations/260_pedra_campaign_transactional_signup.sql');
  const beforeContract = (await control.query('SELECT public.pedra_campaign_cutover_ready() AS ready')).rows[0].ready;
  if (!beforeContract) await apply(control, 'migrations/261_pedra_campaign_contract_legacy_access.sql');
  assert.equal((await control.query('SELECT public.pedra_campaign_cutover_ready() AS ready')).rows[0].ready, true);

  await control.query("UPDATE auth.users SET email='fixture@example.test' WHERE id=$1", [actor]);
  await control.query('INSERT INTO public.businesses(id,tenant_id,owner_id) VALUES ($1,$3,$4),($2,$3,$4)', [first, second, tenant, actor]);
  const campaign = (await control.query('SELECT id FROM public.commercial_campaigns WHERE tenant_id=$1', [tenant])).rows[0].id;
  const status = (sql, expected, next) => sql.query('SELECT public.set_pedra_campaign_status($1,$2,$3,$4,$5,true,$6)', [tenant, campaign, actor, expected, next, 'Homologacao local sintetica']);
  const state = async () => (await control.query(`
    SELECT redeemed_count, status,
      (SELECT count(*)::int FROM public.business_commercial_terms WHERE business_id=ANY($2::uuid[])) AS terms,
      (SELECT count(*)::int FROM public.business_recognitions WHERE business_id=ANY($2::uuid[])) AS recognitions,
      (SELECT count(*)::int FROM public.admin_audit_logs WHERE action='FINALIZE_PEDRA_CAMPAIGN_SIGNUP') AS audit
    FROM public.commercial_campaigns WHERE id=$1`, [campaign, [first, second]])).rows[0];
  const reset = async (next = 'active', cap = 30) => {
    await control.query('DELETE FROM public.commercial_campaign_exceptions WHERE campaign_id=$1', [campaign]);
    await control.query('DELETE FROM public.business_commercial_terms WHERE business_id=ANY($1::uuid[])', [[first, second]]);
    await control.query('DELETE FROM public.business_recognitions WHERE business_id=ANY($1::uuid[])', [[first, second]]);
    await control.query("DELETE FROM public.admin_audit_logs WHERE action='FINALIZE_PEDRA_CAMPAIGN_SIGNUP'");
    await control.query('UPDATE public.commercial_campaigns SET status=$2,redeemed_count=1,max_redemptions=$3 WHERE id=$1', [campaign, next, cap]);
  };
  const grant = async () => (await control.query(`
    INSERT INTO public.commercial_campaign_exceptions(tenant_id,campaign_id,target_email,justification,authorized_by)
    VALUES ($1,$2,'fixture@example.test','Homologacao local sintetica',$3) RETURNING id`, [tenant, campaign, actor])).rows[0].id;
  const waitForLock = async () => {
    for (let attempt = 0; attempt < 80; attempt++) {
      const { rows } = await control.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'", [pid]);
      if (rows.length) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.fail('A segunda sessao nao aguardou o bloqueio esperado');
  };
  const race = async (lead, follow) => {
    await a.query('BEGIN');
    try {
      await lead();
      const result = outcome(follow());
      await waitForLock();
      await a.query('COMMIT');
      return await result;
    } catch (error) {
      await a.query('ROLLBACK');
      throw error;
    }
  };
  await reset('active', 2);
  assert.match((await race(() => confirm(a), () => confirm(b, second))).message, /CAMPAIGN_CAPACITY_REACHED/);
  assert.deepEqual(await state(), { redeemed_count: 2, status: 'active', terms: 1, recognitions: 1, audit: 1 });
  console.log('PASS disputa pela ultima vaga');

  await reset();
  assert.equal(await race(() => confirm(a), () => confirm(b)), null);
  assert.deepEqual(await state(), { redeemed_count: 2, status: 'active', terms: 1, recognitions: 1, audit: 1 });
  console.log('PASS idempotencia concorrente');

  await reset();
  assert.match((await race(() => status(a, 'active', 'ended'), () => confirm(b))).message, /CAMPAIGN_EXCEPTION_REQUIRED/);
  assert.deepEqual(await state(), { redeemed_count: 1, status: 'ended', terms: 0, recognitions: 0, audit: 0 });
  assert.equal((await control.query('SELECT amount_cents FROM public.business_commercial_terms WHERE business_id=$1', [prior])).rows[0].amount_cents, 130000);
  await reset();
  assert.equal(await race(() => confirm(a), () => status(b, 'active', 'ended')), null);
  assert.deepEqual(await state(), { redeemed_count: 2, status: 'ended', terms: 1, recognitions: 1, audit: 1 });
  console.log('PASS encerramento e adesao nas duas ordens, com termos anteriores preservados');

  await reset('ended');
  const consumed = await grant();
  assert.match((await race(() => confirm(a), () => confirm(b, second))).message, /CAMPAIGN_EXCEPTION_REQUIRED/);
  assert.equal((await control.query('SELECT status FROM public.commercial_campaign_exceptions WHERE id=$1', [consumed])).rows[0].status, 'consumed');
  assert.deepEqual(await state(), { redeemed_count: 2, status: 'ended', terms: 1, recognitions: 1, audit: 1 });
  console.log('PASS excecao consumida uma vez');

  await reset('ended');
  const revoked = await grant();
  assert.match((await race(
    () => a.query("UPDATE public.commercial_campaign_exceptions SET status='revoked', revoked_by=$2 WHERE id=$1", [revoked, actor]),
    () => confirm(b),
  )).message, /CAMPAIGN_EXCEPTION_REQUIRED/);
  assert.deepEqual(await state(), { redeemed_count: 1, status: 'ended', terms: 0, recognitions: 0, audit: 0 });
  console.log('PASS revogacao durante tentativa de adesao');

  for (const [table, condition] of [
    ['business_recognitions', 'false'],
    ['business_commercial_terms', 'false'],
    ['admin_audit_logs', "action <> 'FINALIZE_PEDRA_CAMPAIGN_SIGNUP'"],
  ]) {
    await reset('ended');
    const id = await grant();
    await control.query(`ALTER TABLE public.${table} ADD CONSTRAINT gate1d_fail CHECK (${condition}) NOT VALID`);
    try {
      await assert.rejects(confirm(b), /gate1d_fail/);
      assert.deepEqual(await state(), { redeemed_count: 1, status: 'ended', terms: 0, recognitions: 0, audit: 0 });
      assert.equal((await control.query('SELECT status FROM public.commercial_campaign_exceptions WHERE id=$1', [id])).rows[0].status, 'authorized');
    } finally {
      await control.query(`ALTER TABLE public.${table} DROP CONSTRAINT gate1d_fail`);
    }
    console.log('PASS rollback apos falha em', table);
  }
  const before = await state();
  const count = async (table) => (await control.query(`SELECT count(*)::int AS n FROM public.${table}`)).rows[0].n;
  const exceptions = await count('commercial_campaign_exceptions');
  const audits = await count('admin_audit_logs');
  await apply(control, 'rollbacks/commercial/260_rollback.sql');
  await apply(control, 'migrations/260_pedra_campaign_transactional_signup.sql');
  assert.deepEqual(await state(), before);
  assert.equal(await count('commercial_campaign_exceptions'), exceptions);
  assert.equal(await count('admin_audit_logs'), audits);
  console.log('PASS rollback e reaplicacao preservam autorizacoes e auditoria');

  const rls = await control.query(`
    SELECT relrowsecurity FROM pg_class WHERE oid IN (
      'public.commercial_campaigns'::regclass, 'public.commercial_campaign_exceptions'::regclass
    )
  `);
  assert.deepEqual(rls.rows.map(row => row.relrowsecurity), [true, true]);
  for (const role of ['anon', 'authenticated']) {
    await b.query('SET ROLE ' + role);
    await assert.rejects(b.query('SELECT * FROM public.commercial_campaign_exceptions'), { code: '42501' });
    await assert.rejects(confirm(b), { code: '42501' });
    await b.query('RESET ROLE');
  }
  const acl = await control.query(`
    SELECT proconfig, prosecdef
    FROM pg_proc WHERE oid='public.finalize_pedra_campaign_signup(uuid,uuid,uuid,text,text)'::regprocedure
  `);
  assert.equal(acl.rows[0].prosecdef, true);
  assert.deepEqual(acl.rows[0].proconfig, ['search_path=""']);
  console.log('PASS permissoes SQL nas sessoes e configuracao SECURITY DEFINER');
  if (process.argv[2]) {
    const { verifyPostgrest } = await import('./postgrest-local.mjs');
    await verifyPostgrest(control, { port, executable: path.resolve(process.argv[2]), postgresBin: path.dirname(pgCtl), tenant, campaign, actor, business: first });
  }
} finally {
  await Promise.allSettled(clients.map(client => client.end()));
  await runPgCtl(['-w', '-m', 'fast', 'stop']);
}
