/**
 * COM-MVP-02 — Script de Concorrência Real Multi-Sessão TCP (PostgreSQL 16+)
 * Uso (com Docker Desktop ativo):
 *   docker run --rm -d --name pg-com-mvp02 -e POSTGRES_PASSWORD=postgres -p 54329:5432 postgres:16
 *   DATABASE_URL=postgres://postgres:postgres@127.0.0.1:54329/postgres node scripts/com-mvp-02-pg-concurrency.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

async function main() {
  const connStr = process.env.DATABASE_URL;
  if (!connStr) {
    console.error('Defina DATABASE_URL apontando para um PostgreSQL local descartável (nunca produção).');
    process.exit(1);
  }
  const { Client } = await import('pg');
  const c1 = new Client({ connectionString: connStr });
  const c2 = new Client({ connectionString: connStr });
  await Promise.all([c1.connect(), c2.connect()]);

  console.log('Conectado com 2 sessões TCP independentes.');

  // Bootstrap mínimo + migrations 284, 286, 287, 288
  const mig286 = fs.readFileSync(path.join(REPO_ROOT, 'supabase/migrations/286_com_commercial_protection.sql'), 'utf8');
  const mig287 = fs.readFileSync(path.join(REPO_ROOT, 'supabase/migrations/287_com_agenda_alerts_jobs.sql'), 'utf8');
  const mig288 = fs.readFileSync(path.join(REPO_ROOT, 'supabase/migrations/288_com_mvp_01_rls_grants_hardening.sql'), 'utf8');

  await c1.query(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL AS $$ SELECT NULL::uuid $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
    END $$;
    CREATE TABLE IF NOT EXISTS public.commercial_territories (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_representatives (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_leads (
      id UUID PRIMARY KEY, tenant_id UUID NOT NULL, representative_id UUID, UNIQUE (tenant_id, id)
    );
    CREATE TABLE IF NOT EXISTS public.commercial_lead_activities (id UUID PRIMARY KEY);
  `);
  await c1.query(mig286);
  await c1.query(mig287);
  await c1.query(mig288);

  const tenantId = '11111111-1111-1111-1111-111111111111';
  const leadId = '22222222-2222-2222-2222-222222222222';
  const u1 = '33333333-3333-3333-3333-333333333331';
  const u2 = '33333333-3333-3333-3333-333333333332';
  const r1 = '44444444-4444-4444-4444-444444444441';
  const r2 = '44444444-4444-4444-4444-444444444442';

  await c1.query(`INSERT INTO auth.users (id) VALUES ($1), ($2) ON CONFLICT DO NOTHING`, [u1, u2]);
  await c1.query(`INSERT INTO public.commercial_representatives (id) VALUES ($1), ($2) ON CONFLICT DO NOTHING`, [r1, r2]);
  await c1.query(`INSERT INTO public.commercial_leads (id, tenant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [leadId, tenantId]);

  // Teste real: 2 sessões TCP tentando reservar o mesmo lead simultaneamente
  const results = await Promise.allSettled([
    c1.query(
      `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'TCP 1','tcp-r1','2026-12-26T12:00:00Z')`,
      [tenantId, leadId, u1, r1]
    ),
    c2.query(
      `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'TCP 2','tcp-r2','2026-12-26T12:00:00Z')`,
      [tenantId, leadId, u2, r2]
    ),
  ]);

  const wins = results.filter((r) => r.status === 'fulfilled').length;
  console.log({ scenario: 'concurrent_reserve_tcp', wins, expected: 1 });
  if (wins !== 1) process.exit(1);

  await Promise.all([c1.end(), c2.end()]);
  console.log('Concorrência TCP validada com sucesso.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
