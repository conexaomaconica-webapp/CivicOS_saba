import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const MIGRATION_282 = path.resolve(process.cwd(), '../../supabase/migrations/282_com_territorial_foundation.sql');
const MIGRATION_284 = path.resolve(process.cwd(), '../../supabase/migrations/284_com_commercial_assignments.sql');
const ROLLBACK_284 = path.resolve(
  process.cwd(),
  '../../supabase/migrations/rollbacks/284_com_commercial_assignments.rollback.sql',
);

async function initDb(db: PGlite) {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE auth.users (id UUID PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULL::uuid; $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
    END $$;

    CREATE TABLE public.tenants (id UUID PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE public.profiles (id UUID PRIMARY KEY, role TEXT);
    CREATE TABLE public.commercial_access_grants (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), user_id UUID NOT NULL REFERENCES auth.users(id), permission TEXT NOT NULL, revoked_at TIMESTAMPTZ);
    CREATE TABLE public.commercial_representatives (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), legal_name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active');
    CREATE TABLE public.expansion_regions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), name TEXT NOT NULL);
    CREATE TABLE public.commercial_leads (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id),
      company_name TEXT NOT NULL,
      representative_id UUID REFERENCES public.commercial_representatives(id),
      status TEXT NOT NULL DEFAULT 'new'
    );

    INSERT INTO public.tenants (id, name) VALUES ('11111111-1111-1111-1111-111111111111', 'Tenant A');
    INSERT INTO auth.users (id) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
    INSERT INTO public.commercial_representatives (id, tenant_id, legal_name, status) VALUES
      ('10000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Rep Um', 'active'),
      ('10000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Rep Dois', 'active');
  `);
  await db.exec(fs.readFileSync(MIGRATION_282, 'utf8'));
  await db.exec(fs.readFileSync(MIGRATION_284, 'utf8'));
}

describe('COM-2C — PostgreSQL Real (PGlite): Lock Transacional, Concorrência, Idempotência e Rollback', () => {
  it('garante que dois claims simultâneos resultam em exatamente 1 titular, protege contratos, suporta idempotência e rollback', async () => {
    const db = new PGlite();
    await initDb(db);

    const tenantA = '11111111-1111-1111-1111-111111111111';
    const actor1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const actor2 = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const rep1 = '10000000-0000-0000-0000-000000000001';
    const rep2 = '10000000-0000-0000-0000-000000000002';

    const lead = await db.query<{ id: string }>(
      `INSERT INTO public.commercial_leads (tenant_id, company_name, status) VALUES ($1, 'Empresa Concorrencia', 'new') RETURNING id`,
      [tenantA],
    );
    const leadId = lead.rows[0]!.id;

    // 1. Dois claims simultâneos: exatamente 1 vence, o outro falha com LEAD_ALREADY_ASSIGNED
    const [r1, r2] = await Promise.allSettled([
      db.query(
        `SELECT * FROM public.execute_commercial_lead_assignment($1, $2, $3, 'claim', $4, NULL, 1, 'Claim 1', NULL, 'idem-c1')`,
        [tenantA, leadId, actor1, rep1],
      ),
      db.query(
        `SELECT * FROM public.execute_commercial_lead_assignment($1, $2, $3, 'claim', $4, NULL, 1, 'Claim 2', NULL, 'idem-c2')`,
        [tenantA, leadId, actor2, rep2],
      ),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    // 2. Replay idempotente não duplica evento
    const winnerKey = r1.status === 'fulfilled' ? 'idem-c1' : 'idem-c2';
    const winnerActor = r1.status === 'fulfilled' ? actor1 : actor2;
    const winnerRep = r1.status === 'fulfilled' ? rep1 : rep2;
    const replay = await db.query<{ idempotent_replay: boolean }>(
      `SELECT idempotent_replay FROM public.execute_commercial_lead_assignment($1, $2, $3, 'claim', $4, NULL, 1, 'Replay', NULL, $5)`,
      [tenantA, leadId, winnerActor, winnerRep, winnerKey],
    );
    expect(replay.rows[0]?.idempotent_replay).toBe(true);

    // 3. Conflito de versão (optimistic lock) rejeita transferência obsoleta
    await expect(
      db.query(
        `SELECT * FROM public.execute_commercial_lead_assignment($1, $2, $3, 'transfer', $4, NULL, 1, 'Stale', NULL, NULL)`,
        [tenantA, leadId, actor1, rep2],
      ),
    ).rejects.toThrow(/ASSIGNMENT_VERSION_CONFLICT/);

    // 4. Transferência válida (versão 2) + devolução à carteira (versão 3)
    await db.query(
      `SELECT * FROM public.execute_commercial_lead_assignment($1, $2, $3, 'transfer', $4, NULL, 2, 'Transferencia autorizada', NULL, NULL)`,
      [tenantA, leadId, actor1, rep2],
    );
    await db.query(
      `SELECT * FROM public.execute_commercial_lead_assignment($1, $2, $3, 'return_to_pool', NULL, NULL, 3, 'Devolucao', NULL, NULL)`,
      [tenantA, leadId, actor1],
    );

    // 5. Bloqueio de reatribuição em lead em contratação
    await db.query(`UPDATE public.commercial_leads SET status = 'contract_sent' WHERE id = $1`, [leadId]);
    await expect(
      db.query(
        `SELECT * FROM public.execute_commercial_lead_assignment($1, $2, $3, 'assign', $4, NULL, NULL, 'Tentativa indevida', NULL, NULL)`,
        [tenantA, leadId, actor1, rep1],
      ),
    ).rejects.toThrow(/LEAD_CONTRACT_LOCKED/);

    // 6. Rollback e reaplicação da 284
    await db.exec(fs.readFileSync(ROLLBACK_284, 'utf8'));
    const checkDrop = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'commercial_lead_assignment_events'`,
    );
    expect(checkDrop.rows).toHaveLength(0);

    await db.exec(fs.readFileSync(MIGRATION_284, 'utf8'));
    const checkReapply = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'commercial_lead_assignment_events'`,
    );
    expect(checkReapply.rows).toHaveLength(1);

    await db.close();
  });
});

