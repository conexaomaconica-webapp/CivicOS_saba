/**
 * COM-MVP-03 — Concorrência Real Multi-Sessão TCP (PostgreSQL 16+)
 * Executa os 10 cenários obrigatórios usando 2 conexões TCP independentes (pg.Client)
 * sobre as migrations reais 284, 286, 287 e 288 em banco temporário isolado.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

async function main() {
  const connStr = process.env.DATABASE_URL;
  if (!connStr) {
    console.error('Defina DATABASE_URL apontando para um PostgreSQL temporário isolado.');
    process.exit(1);
  }
  if (/supabase\.co|pooler\.supabase\.com/i.test(connStr)) {
    console.error('BLOQUEADO: Este script nunca pode rodar contra bancos remotos Supabase.');
    process.exit(1);
  }

  const { Client } = await import('pg');
  const c1 = new Client({ connectionString: connStr });
  const c2 = new Client({ connectionString: connStr });
  await Promise.all([c1.connect(), c2.connect()]);

  // Bootstrap mínimo compatível + migrations reais 284, 286, 287, 288
  await c1.query(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL AS $$ SELECT NULL::uuid $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
    END $$;
    CREATE TABLE IF NOT EXISTS public.tenants (id UUID PRIMARY KEY);
    CREATE OR REPLACE FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) RETURNS BOOLEAN LANGUAGE SQL AS $$ SELECT true $$;
    CREATE OR REPLACE FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) RETURNS BOOLEAN LANGUAGE SQL AS $$ SELECT true $$;
    CREATE TABLE IF NOT EXISTS public.commercial_territories (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_representatives (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_leads (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL,
      territory_id UUID,
      representative_id UUID,
      status TEXT NOT NULL DEFAULT 'new',
      converted_business_id UUID,
      updated_at TIMESTAMPTZ DEFAULT now(),
      UNIQUE (tenant_id, id)
    );
    CREATE TABLE IF NOT EXISTS public.commercial_lead_activities (id UUID PRIMARY KEY);
  `);

  for (const file of [
    'supabase/migrations/284_com_commercial_assignments.sql',
    'supabase/migrations/286_com_commercial_protection.sql',
    'supabase/migrations/287_com_agenda_alerts_jobs.sql',
    'supabase/migrations/288_com_mvp_01_rls_grants_hardening.sql',
  ]) {
    await c1.query(fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'));
  }

  const t1 = '11111111-1111-1111-1111-111111111111';
  const t2 = '11111111-1111-1111-1111-111111111112';
  const u1 = '33333333-3333-3333-3333-333333333331';
  const u2 = '33333333-3333-3333-3333-333333333332';
  const r1 = '44444444-4444-4444-4444-444444444441';
  const r2 = '44444444-4444-4444-4444-444444444442';
  const leadClaim = '22222222-2222-2222-2222-222222222201';
  const leadRes = '22222222-2222-2222-2222-222222222202';
  const leadContract = '22222222-2222-2222-2222-222222222203';
  const leadExpire = '22222222-2222-2222-2222-222222222204';
  const act1 = '55555555-5555-5555-5555-555555555501';
  const act2 = '55555555-5555-5555-5555-555555555502';

  await c1.query(`INSERT INTO public.tenants (id) VALUES ($1), ($2)`, [t1, t2]);
  await c1.query(`INSERT INTO auth.users (id) VALUES ($1), ($2)`, [u1, u2]);
  await c1.query(`INSERT INTO public.commercial_representatives (id) VALUES ($1), ($2)`, [r1, r2]);
  await c1.query(`INSERT INTO public.commercial_lead_activities (id) VALUES ($1), ($2)`, [act1, act2]);
  await c1.query(
    `INSERT INTO public.commercial_leads (id, tenant_id, status, protection_state) VALUES
      ($1, $5, 'new', 'available'),
      ($2, $5, 'new', 'available'),
      ($3, $5, 'won', 'unavailable_active_contract'),
      ($4, $5, 'new', 'available')`,
    [leadClaim, leadRes, leadContract, leadExpire, t1]
  );

  const report = [];
  const check = (name, ok, detail) => {
    report.push({ scenario: name, status: ok ? 'PASS' : 'FAIL', detail });
    if (!ok) throw new Error(`FALHA NO CENÁRIO [${name}]: ${JSON.stringify(detail)}`);
  };

  // 1. Dois usuários assumindo simultaneamente a mesma empresa (284)
  const claimRes = await Promise.allSettled([
    c1.query(`SELECT * FROM public.execute_commercial_lead_assignment($1,$2,$3,'claim',$4,NULL,1,'Claim 1',NULL,'idem-c1')`, [t1, leadClaim, u1, r1]),
    c2.query(`SELECT * FROM public.execute_commercial_lead_assignment($1,$2,$3,'claim',$4,NULL,1,'Claim 2',NULL,'idem-c2')`, [t1, leadClaim, u2, r2]),
  ]);
  check('1_concurrent_claim', claimRes.filter((x) => x.status === 'fulfilled').length === 1, {
    wins: claimRes.filter((x) => x.status === 'fulfilled').length,
  });

  // 2. Reservas concorrentes (286)
  const resConc = await Promise.allSettled([
    c1.query(`SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'Res 1','idem-r1','2026-12-26T12:00:00Z')`, [t1, leadRes, u1, r1]),
    c2.query(`SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'Res 2','idem-r2','2026-12-26T12:00:00Z')`, [t1, leadRes, u2, r2]),
  ]);
  check('2_concurrent_reserve', resConc.filter((x) => x.status === 'fulfilled').length === 1, {
    wins: resConc.filter((x) => x.status === 'fulfilled').length,
  });

  // 3. Proteção 30d + Transferência durante proteção vigente
  await c1.query(`SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'protect_qualified',$4,NULL,$5,30,NULL,'Prot 30d','idem-p1','2026-12-27T12:00:00Z')`, [t1, leadRes, u1, r1, act1]);
  const tr = await c1.query(`SELECT * FROM public.execute_commercial_lead_assignment($1,$2,$3,'transfer',$4,NULL,NULL,'Transf sob proteção',NULL,'idem-tr1')`, [t1, leadRes, u1, r2]);
  check('3_transfer_during_protection', tr.rows.length === 1, { newVersion: tr.rows[0]?.new_version });

  // 4. Expiração concorrente com renovação (sem encerrar recém-renovada)
  const [renR, expR] = await Promise.allSettled([
    c1.query(`SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'renew_evolution',$4,NULL,$5,30,NULL,'Renovação','idem-ren1','2027-01-20T12:00:00Z')`, [t1, leadRes, u2, r2, act2]),
    c2.query(`SELECT public.expire_commercial_lead_protections($1, '2027-01-20T12:00:00Z')`, [t1]),
  ]);
  const afterRen = await c1.query(`SELECT protection_state FROM public.commercial_leads WHERE id = $1`, [leadRes]);
  check('4_concurrent_renew_vs_expire', renR.status === 'fulfilled' && afterRen.rows[0]?.protection_state === 'protected_qualified', {
    state: afterRen.rows[0]?.protection_state,
  });

  // 5. Idempotência de atribuição e proteção
  const replay = await c1.query(`SELECT * FROM public.execute_commercial_lead_assignment($1,$2,$3,'transfer',$4,NULL,NULL,'Replay',NULL,'idem-tr1')`, [t1, leadRes, u1, r2]);
  check('5_idempotency_replay', replay.rows[0]?.idempotent_replay === true, { replay: replay.rows[0]?.idempotent_replay });

  // 6 & 7. Aprovação de prorrogação por terceiro e bloqueio de autoaprovação
  let selfBlocked = false;
  try {
    await c1.query(
      `INSERT INTO public.commercial_protection_extensions (tenant_id, lead_id, requested_by, requested_days, justification, status, reviewed_by)
       VALUES ($1,$2,$3,15,'Autoaprovacao indevida','approved',$3)`,
      [t1, leadRes, u1]
    );
  } catch {
    selfBlocked = true;
  }
  check('6_self_approval_blocked', selfBlocked, { selfBlocked });

  const extOk = await c1.query(
    `INSERT INTO public.commercial_protection_extensions (tenant_id, lead_id, requested_by, requested_days, justification, status, reviewed_by)
     VALUES ($1,$2,$3,15,'Aprovado por terceiro','approved',$4) RETURNING id`,
    [t1, leadRes, u1, u2]
  );
  check('7_third_party_extension_approval', extOk.rows.length === 1, { extensionId: extOk.rows[0]?.id });

  // 8. Preservação de estado contratual
  let contractProtected = false;
  try {
    await c1.query(`SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,NULL,'Tentativa','idem-cp1','2026-12-27T12:00:00Z')`, [t1, leadContract, u1, r1]);
  } catch (e) {
    contractProtected = /LEAD_CONTRACT_PROTECTED/.test(String(e));
  }
  check('8_contract_state_preserved', contractProtected, { contractProtected });

  // 9. Isolamento multi-tenant
  let crossTenantBlocked = false;
  try {
    await c1.query(`SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,NULL,'Cross','idem-ct1','2026-12-27T12:00:00Z')`, [t2, leadRes, u1, r1]);
  } catch (e) {
    crossTenantBlocked = /LEAD_NOT_FOUND/.test(String(e));
  }
  check('9_cross_tenant_isolation', crossTenantBlocked, { crossTenantBlocked });

  // 10. Processamento concorrente de jobs de expiração (FOR UPDATE SKIP LOCKED)
  await c1.query(`SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'Vai expirar','idem-exp-setup','2026-12-01T12:00:00Z')`, [t1, leadExpire, u1, r1]);
  const [job1, job2] = await Promise.all([
    c1.query(`SELECT public.expire_commercial_lead_protections($1, '2026-12-20T12:00:00Z') AS n`, [t1]),
    c2.query(`SELECT public.expire_commercial_lead_protections($1, '2026-12-20T12:00:00Z') AS n`, [t1]),
  ]);
  const totalExpired = Number(job1.rows[0]?.n || 0) + Number(job2.rows[0]?.n || 0);
  check('10_concurrent_expiration_jobs', totalExpired === 1, { job1: job1.rows[0]?.n, job2: job2.rows[0]?.n, totalExpired });

  console.log(JSON.stringify({ ok: true, scenarios: report }, null, 2));
  await Promise.all([c1.end(), c2.end()]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
