import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const MIGRATION_282_PATH = path.resolve(
  process.cwd(),
  '../../supabase/migrations/282_com_territorial_foundation.sql',
);
const ROLLBACK_282_PATH = path.resolve(
  process.cwd(),
  '../../supabase/migrations/rollbacks/282_com_territorial_foundation.rollback.sql',
);

async function createBaselineSchema(db: PGlite) {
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
    CREATE TABLE public.commercial_access_grants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id),
      user_id UUID NOT NULL REFERENCES auth.users(id),
      permission TEXT NOT NULL,
      revoked_at TIMESTAMPTZ
    );
    CREATE TABLE public.commercial_representatives (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id),
      legal_name TEXT NOT NULL
    );
    CREATE TABLE public.expansion_regions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id),
      name TEXT NOT NULL
    );
    CREATE TABLE public.commercial_leads (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id),
      company_name TEXT NOT NULL
    );

    INSERT INTO public.tenants (id, name) VALUES
      ('11111111-1111-1111-1111-111111111111', 'Tenant A'),
      ('22222222-2222-2222-2222-222222222222', 'Tenant B');
    INSERT INTO auth.users (id) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'),
      ('cccccccc-cccc-cccc-cccc-cccccccccccc');
    INSERT INTO public.profiles (id, role) VALUES
      ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'master'),
      ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'member'),
      ('cccccccc-cccc-cccc-cccc-cccccccccccc', 'member');
    INSERT INTO public.commercial_leads (tenant_id, company_name) VALUES
      ('11111111-1111-1111-1111-111111111111', 'Empresa Legada 1');
  `);
}

describe('COM-1.1 — Homologação PostgreSQL Real (PGlite): Migration 282, Rollback, Reaplicação e Segurança', () => {
  it('aplica migration 282, preserva legados, executa rollback completo e reaplica sem objetos órfãos', async () => {
    const db = new PGlite();
    await createBaselineSchema(db);

    const migrationSql = fs.readFileSync(MIGRATION_282_PATH, 'utf8');
    const rollbackSql = fs.readFileSync(ROLLBACK_282_PATH, 'utf8');

    // 1. Aplicação
    await db.exec(migrationSql);

    // Preservação do registro legado em commercial_leads com country_code default 'BR' e territory_id NULL
    const legacy = await db.query<{ company_name: string; country_code: string; territory_id: string | null }>(
      `SELECT company_name, country_code, territory_id FROM public.commercial_leads`,
    );
    expect(legacy.rows).toHaveLength(1);
    expect(legacy.rows[0]?.company_name).toBe('Empresa Legada 1');
    expect(legacy.rows[0]?.country_code).toBe('BR');
    expect(legacy.rows[0]?.territory_id).toBeNull();

    // 2. Rollback completo
    await db.exec(rollbackSql);

    const orphanTables = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'commercial_territor%'`,
    );
    expect(orphanTables.rows).toHaveLength(0);

    // Registros legados preservados após rollback
    const legacyAfterRollback = await db.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM public.commercial_leads`,
    );
    expect(legacyAfterRollback.rows[0]?.count).toBe('1');

    // 3. Reaplicação após rollback
    await db.exec(migrationSql);
    const reappliedTables = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'commercial_territor%' ORDER BY tablename`,
    );
    expect(reappliedTables.rows.map((r) => r.tablename)).toEqual([
      'commercial_territories',
      'commercial_territory_audit_logs',
      'commercial_territory_memberships',
    ]);

    await db.close();
  });

  it('bloqueia pai-filho cross-tenant, ciclos hierárquicos, membership cross-tenant e valida autorização/expiração', async () => {
    const db = new PGlite();
    await createBaselineSchema(db);
    await db.exec(fs.readFileSync(MIGRATION_282_PATH, 'utf8'));

    const tenantA = '11111111-1111-1111-1111-111111111111';
    const tenantB = '22222222-2222-2222-2222-222222222222';
    const masterUser = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const managerUser = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

    const t1 = await db.query<{ id: string }>(
      `INSERT INTO public.commercial_territories (tenant_id, code, name, level, status)
       VALUES ($1, 'br', 'Brasil', 'country', 'active') RETURNING id`,
      [tenantA],
    );
    const t2 = await db.query<{ id: string }>(
      `INSERT INTO public.commercial_territories (tenant_id, parent_territory_id, code, name, level, status)
       VALUES ($1, $2, 'br-ba', 'Bahia', 'admin_division', 'active') RETURNING id`,
      [tenantA, t1.rows[0]!.id],
    );

    // 1. Rejeita pai-filho entre tenants diferentes
    await expect(
      db.query(
        `INSERT INTO public.commercial_territories (tenant_id, parent_territory_id, code, name, level)
         VALUES ($1, $2, 'cross-child', 'Invasor', 'admin_division')`,
        [tenantB, t1.rows[0]!.id],
      ),
    ).rejects.toThrow(/TERRITORY_CROSS_TENANT_PARENT/);

    // 2. Rejeita ciclo hierárquico (t1.parent = t2 onde t2.parent = t1)
    await expect(
      db.query(`UPDATE public.commercial_territories SET parent_territory_id = $1 WHERE id = $2`, [
        t2.rows[0]!.id,
        t1.rows[0]!.id,
      ]),
    ).rejects.toThrow(/TERRITORY_CYCLE_DETECTED/);

    // 3. Rejeita membership cross-tenant
    await expect(
      db.query(
        `INSERT INTO public.commercial_territory_memberships (tenant_id, territory_id, user_id, role, status)
         VALUES ($1, $2, $3, 'regional_manager', 'active')`,
        [tenantB, t2.rows[0]!.id, managerUser],
      ),
    ).rejects.toThrow(/MEMBERSHIP_CROSS_TENANT/);

    // 4. Concede vínculo vigente e valida is_active_commercial_territory_member + master
    await db.query(
      `INSERT INTO public.commercial_territory_memberships (tenant_id, territory_id, user_id, role, status, starts_at, ends_at)
       VALUES ($1, $2, $3, 'regional_manager', 'active', now() - interval '1 day', now() + interval '10 days')`,
      [tenantA, t2.rows[0]!.id, managerUser],
    );

    const isMemberBA = await db.query<{ ok: boolean }>(
      `SELECT public.is_active_commercial_territory_member($1, $2, $3) AS ok`,
      [tenantA, t2.rows[0]!.id, managerUser],
    );
    const isMemberBR = await db.query<{ ok: boolean }>(
      `SELECT public.is_active_commercial_territory_member($1, $2, $3) AS ok`,
      [tenantA, t1.rows[0]!.id, managerUser],
    );
    const isMasterAdmin = await db.query<{ ok: boolean }>(
      `SELECT public.is_commercial_territory_central_admin($1, $2) AS ok`,
      [tenantA, masterUser],
    );

    expect(isMemberBA.rows[0]?.ok).toBe(true);
    expect(isMemberBR.rows[0]?.ok).toBe(false);
    expect(isMasterAdmin.rows[0]?.ok).toBe(true);

    // 5. Revogação remove acesso imediatamente
    await db.query(
      `UPDATE public.commercial_territory_memberships SET status = 'revoked' WHERE user_id = $1`,
      [managerUser],
    );
    const isMemberAfterRevoke = await db.query<{ ok: boolean }>(
      `SELECT public.is_active_commercial_territory_member($1, $2, $3) AS ok`,
      [tenantA, t2.rows[0]!.id, managerUser],
    );
    expect(isMemberAfterRevoke.rows[0]?.ok).toBe(false);

    await db.close();
  });
});

