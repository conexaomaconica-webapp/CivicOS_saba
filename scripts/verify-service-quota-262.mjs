import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

// Tool dependencies are installed in a disposable folder, outside the application's dependency graph.
const toolDir = path.resolve(process.argv[2] ?? '.gate1d.tmp/pg');
const requireTool = createRequire(path.join(toolDir, 'package.json'));
const embeddedPath = requireTool.resolve('embedded-postgres');
const { default: EmbeddedPostgres } = await import(pathToFileURL(embeddedPath));
const { pg_ctl: pgCtl } = await import(pathToFileURL(createRequire(embeddedPath).resolve('@embedded-postgres/windows-x64')));
const { Client } = requireTool('pg');
const port = 55426;
const databaseDir = path.join(toolDir, 'service-quota-262-' + process.pid);
const password = 'service-quota-fixture-only';
const cluster = new EmbeddedPostgres({
  user: 'postgres', password, port, databaseDir,
  initdbFlags: ['--locale=C', '--encoding=UTF8', '--no-sync'],
  autoRehydrateSymlinks: true,
});
const controlPg = async (args) => {
  const process = spawn(pgCtl, ['-D', databaseDir, ...args], { windowsHide: true, stdio: 'ignore' });
  const [code] = await once(process, 'exit');
  assert.equal(code, 0, 'pg_ctl: ' + args.at(-1));
};
const clients = [];
async function connect() {
  const client = new Client({ host: '127.0.0.1', port, user: 'postgres', password, database: 'postgres' });
  clients.push(client);
  await client.connect();
  await client.query("SET statement_timeout='12s'");
  return client;
}

const originalHash = 'cc7655642e71e5684086f85aaf13b53a';
const targetHash = '5e554bba3005398d0f657c2fcfe94a8d';
const hardenedOriginalHash = '848880e57311f3d086398f5d31bce2a8';
const tenantA = '11111111-1111-1111-1111-111111111111';
const tenantB = '22222222-2222-2222-2222-222222222222';
const business = (n) => '33333333-3333-3333-3333-' + String(n).padStart(12, '0');
const migration = await readFile('supabase/migrations/262_service_quota_plan_aliases.sql', 'utf8');
const rollback = await readFile('supabase/rollbacks/commercial/262_rollback.sql', 'utf8');
const historical = await readFile('supabase/migrations/042_business_benefits_and_services.sql', 'utf8');
const fixture = historical.match(/CREATE OR REPLACE FUNCTION public\._trg_enforce_business_service_quota\(\)[\s\S]+?\$\$;/)?.[0];
assert.ok(fixture);
await cluster.initialise();
await controlPg(['-w', '-t', '30', '-l', databaseDir + '.log', '-o', '-p 55426 -h 127.0.0.1', 'start']);

try {
  const sql = await connect();
  const a = await connect();
  const b = await connect();
  console.log((await sql.query('SHOW server_version')).rows[0]);
  await sql.query(`
    CREATE ROLE quota_fixture_owner;
    CREATE ROLE quota_fixture_executor;
    CREATE TABLE public.businesses (
      tenant_id uuid NOT NULL, id uuid NOT NULL, plan_code text NOT NULL,
      PRIMARY KEY (tenant_id, id)
    );
    CREATE TABLE public.business_services (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL, business_id uuid NOT NULL,
      is_active boolean NOT NULL DEFAULT true, label text NOT NULL DEFAULT 'fixture',
      FOREIGN KEY (tenant_id, business_id) REFERENCES public.businesses (tenant_id, id)
    );
    CREATE FUNCTION public._effective_business_plan(p_tenant uuid, p_business uuid)
    RETURNS TABLE(plan_code text) LANGUAGE sql STABLE SET search_path = ''
    AS $$ SELECT plan_code FROM public.businesses WHERE tenant_id = p_tenant AND id = p_business $$;
    GRANT SELECT, UPDATE ON public.businesses TO quota_fixture_owner;
    GRANT SELECT ON public.business_services TO quota_fixture_owner;
  `);
  await sql.query(fixture.replace(/\r?\n/g, '\r\n'));
  await sql.query(`
    ALTER FUNCTION public._trg_enforce_business_service_quota() OWNER TO quota_fixture_owner;
    REVOKE ALL ON FUNCTION public._trg_enforce_business_service_quota() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public._trg_enforce_business_service_quota() TO quota_fixture_executor;
    CREATE TRIGGER trg_enforce_business_service_quota
    BEFORE INSERT OR UPDATE ON public.business_services
    FOR EACH ROW EXECUTE FUNCTION public._trg_enforce_business_service_quota();
  `);
  const state = async () => (await sql.query(`
    SELECT p.oid, p.proowner, p.proacl::text AS acl, p.prosecdef, p.proconfig,
      md5(pg_get_functiondef(p.oid)) AS hash, t.oid AS trigger_oid, t.tgenabled
    FROM pg_proc p JOIN pg_trigger t ON t.tgfoid=p.oid
    WHERE p.oid='public._trg_enforce_business_service_quota()'::regprocedure
  `)).rows[0];
  const initial = await state();
  assert.equal(initial.hash, originalHash);
  assert.equal(initial.prosecdef, true);
  assert.match(initial.acl, /quota_fixture_executor=X/);
  const expected = (hash) => ({ ...initial, hash, proconfig: ['search_path=""'] });

  const plans = [['acacia', 25], ['ouro', 25], ['compasso', 10], ['prata', 10], ['esquadro', 3], ['bronze', 3]];
  for (let i = 0; i < plans.length; i++) {
    await sql.query('INSERT INTO public.businesses VALUES ($1,$2,$3)', [tenantA, business(i), plans[i][0]]);
  }
  await sql.query('INSERT INTO public.businesses VALUES ($1,$2,$3)', [tenantB, business(4), 'esquadro']);
  await sql.query('INSERT INTO public.businesses VALUES ($1,$2,$3),($1,$4,$3)', [tenantA, business(10), 'esquadro', business(11)]);

  const insert = (client, tenant, id, active = true) => client.query(
    'INSERT INTO public.business_services (tenant_id,business_id,is_active) VALUES ($1,$2,$3) RETURNING id',
    [tenant, id, active],
  );
  const rows = async (tenant, id) => (await sql.query(
    'SELECT id,is_active,label FROM public.business_services WHERE tenant_id=$1 AND business_id=$2 ORDER BY id',
    [tenant, id],
  )).rows;

  await sql.query('ALTER TABLE public.business_services DISABLE TRIGGER trg_enforce_business_service_quota');
  for (let i = 0; i < 4; i++) await insert(sql, tenantA, business(10));
  await sql.query('ALTER TABLE public.business_services ENABLE TRIGGER trg_enforce_business_service_quota');
  const overLimit = await rows(tenantA, business(10));
  await sql.query(migration);
  assert.deepEqual(await state(), expected(targetHash));
  assert.deepEqual(await rows(tenantA, business(10)), overLimit);
  await assert.rejects(insert(sql, tenantA, business(10)), /Quota de serviços ativos excedida/);
  await sql.query(migration);
  assert.deepEqual(await state(), expected(targetHash));

  for (const [index, [plan, cap]] of plans.entries()) {
    const id = business(index);
    for (let i = 0; i < cap; i++) await insert(sql, tenantA, id);
    await assert.rejects(insert(sql, tenantA, id), /Quota de serviços ativos excedida/);
    const existing = (await rows(tenantA, id))[0].id;
    const inactive = (await insert(sql, tenantA, id, false)).rows[0].id;
    await sql.query("UPDATE public.business_services SET label='updated' WHERE id=$1", [existing]);
    await assert.rejects(sql.query('UPDATE public.business_services SET is_active=true WHERE id=$1', [inactive]), /Quota de serviços ativos excedida/);
    await sql.query('UPDATE public.business_services SET is_active=false WHERE id=$1', [existing]);
    await sql.query('UPDATE public.business_services SET is_active=true WHERE id=$1', [inactive]);
    assert.equal((await rows(tenantA, id)).filter(row => row.is_active).length, cap);
    console.log('PASS', plan, cap, 'limite, atualização, ativação e desativação');
  }

  await insert(sql, tenantB, business(4));
  assert.equal((await rows(tenantB, business(4))).length, 1);
  assert.equal((await rows(tenantA, business(4))).filter(row => row.is_active).length, 3);
  console.log('PASS isolamento entre tenants com ID de empresa igual');

  const concurrent = business(11);
  await insert(sql, tenantA, concurrent);
  await insert(sql, tenantA, concurrent);
  await a.query('BEGIN');
  await insert(a, tenantA, concurrent);
  const pid = (await b.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  const attempt = insert(b, tenantA, concurrent).then(() => null, error => error);
  let blocked = false;
  for (let i = 0; i < 80; i++) {
    const lock = await sql.query("SELECT 1 FROM pg_stat_activity WHERE pid=$1 AND wait_event_type='Lock'", [pid]);
    if (lock.rowCount) { blocked = true; break; }
    await delay(50);
  }
  assert.ok(blocked, 'a segunda sessão deve aguardar o lock da empresa');
  await a.query('COMMIT');
  assert.match((await attempt)?.message ?? '', /Quota de serviços ativos excedida/);
  assert.equal((await rows(tenantA, concurrent)).length, 3);
  console.log('PASS concorrência pela última vaga em sessões independentes');

  await a.query('BEGIN');
  await a.query('SELECT pg_advisory_xact_lock(262,1)');
  await assert.rejects(b.query(migration), /SERVICE_QUOTA_262_BUSY/);
  await assert.rejects(b.query(rollback), /SERVICE_QUOTA_262_BUSY/);
  await a.query('ROLLBACK');

  await sql.query("ALTER FUNCTION public._trg_enforce_business_service_quota() SET search_path = public");
  const drift = await state();
  await assert.rejects(sql.query(migration), /SERVICE_QUOTA_262_UNEXPECTED_DEFINITION/);
  await assert.rejects(sql.query(rollback), /SERVICE_QUOTA_262_UNEXPECTED_DEFINITION/);
  assert.deepEqual(await state(), drift);
  await sql.query("ALTER FUNCTION public._trg_enforce_business_service_quota() SET search_path = ''");

  const allRows = (await sql.query('SELECT * FROM public.business_services ORDER BY id')).rows;
  await sql.query(rollback);
  assert.deepEqual(await state(), expected(hardenedOriginalHash));
  await sql.query(rollback);
  assert.deepEqual(await state(), expected(hardenedOriginalHash));
  await sql.query(migration);
  assert.deepEqual(await state(), expected(targetHash));
  assert.deepEqual((await sql.query('SELECT * FROM public.business_services ORDER BY id')).rows, allRows);
  console.log('PASS drift, lock de implantação, ACL, proprietário, gatilho, search_path, reaplicação e rollback');
  console.log('PASS registros intactos, incluindo empresa acima da cota');
} finally {
  await Promise.allSettled(clients.map(client => client.end()));
  await controlPg(['-w', '-m', 'fast', 'stop']);
}
