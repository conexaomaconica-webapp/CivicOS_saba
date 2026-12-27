import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const MIG_284 = path.join(REPO_ROOT, 'supabase/migrations/284_com_commercial_assignments.sql');
const MIG_286 = path.join(REPO_ROOT, 'supabase/migrations/286_com_commercial_protection.sql');
const MIG_289 = path.join(REPO_ROOT, 'supabase/migrations/289_com_mvp_04_rls_grants_final_hardening.sql');

describe('COM-MVP-04 · Hardening Final RLS e Grants (P0/P1)', () => {
  it('revoga EXECUTE de anon/authenticated nas 3 RPCs SECURITY DEFINER e corrige policy cross-tenant de commercial_import_rows', async () => {
    const db = new PGlite();

    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL AS $$ SELECT NULL::uuid $$;
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
      END $$;
      CREATE TABLE IF NOT EXISTS public.tenants (id UUID PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS public.commercial_territories (id UUID PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS public.commercial_representatives (id UUID PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS public.commercial_leads (
        id UUID PRIMARY KEY, tenant_id UUID NOT NULL, territory_id UUID, representative_id UUID,
        status TEXT NOT NULL DEFAULT 'new', converted_business_id UUID, updated_at TIMESTAMPTZ DEFAULT now(),
        UNIQUE (tenant_id, id)
      );
      CREATE TABLE IF NOT EXISTS public.commercial_lead_activities (id UUID PRIMARY KEY);
      CREATE OR REPLACE FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) RETURNS BOOLEAN LANGUAGE SQL AS $$ SELECT false $$;
      CREATE OR REPLACE FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) RETURNS BOOLEAN LANGUAGE SQL AS $$ SELECT false $$;
      CREATE TABLE IF NOT EXISTS public.commercial_import_batches (
        id UUID PRIMARY KEY, tenant_id UUID NOT NULL, territory_id UUID, author_user_id UUID
      );
      CREATE TABLE IF NOT EXISTS public.commercial_import_rows (
        id UUID PRIMARY KEY, tenant_id UUID NOT NULL, batch_id UUID NOT NULL
      );
      ALTER TABLE public.commercial_import_rows ENABLE ROW LEVEL SECURITY;
    `);

    await db.exec(fs.readFileSync(MIG_284, 'utf8'));
    await db.exec(fs.readFileSync(MIG_286, 'utf8'));

    // Simular default privileges do Supabase que concedem EXECUTE a anon e authenticated
    await db.exec(`
      GRANT EXECUTE ON FUNCTION public.execute_commercial_lead_assignment(UUID, UUID, UUID, TEXT, UUID, UUID[], INTEGER, TEXT, UUID, TEXT) TO anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.execute_commercial_lead_protection(UUID, UUID, UUID, TEXT, UUID, UUID, UUID, INTEGER, INTEGER, TEXT, TEXT, TIMESTAMPTZ) TO anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.expire_commercial_lead_protections(UUID, TIMESTAMPTZ) TO anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.is_active_commercial_territory_member(UUID, UUID, UUID) TO anon, authenticated;
      GRANT EXECUTE ON FUNCTION public.is_commercial_territory_central_admin(UUID, UUID) TO anon, authenticated;
    `);

    // Aplicar hardening 289
    await db.exec(fs.readFileSync(MIG_289, 'utf8'));

    // 1. Verificar privilégios efetivos das 3 RPCs de mutação
    const privs = await db.query<{
      anon_assign: boolean;
      auth_assign: boolean;
      sr_assign: boolean;
      anon_prot: boolean;
      auth_prot: boolean;
      sr_prot: boolean;
      anon_exp: boolean;
      auth_exp: boolean;
      sr_exp: boolean;
      anon_helper: boolean;
      auth_helper: boolean;
    }>(`
      SELECT
        has_function_privilege('anon', 'public.execute_commercial_lead_assignment(uuid,uuid,uuid,text,uuid,uuid[],integer,text,uuid,text)', 'EXECUTE') AS anon_assign,
        has_function_privilege('authenticated', 'public.execute_commercial_lead_assignment(uuid,uuid,uuid,text,uuid,uuid[],integer,text,uuid,text)', 'EXECUTE') AS auth_assign,
        has_function_privilege('service_role', 'public.execute_commercial_lead_assignment(uuid,uuid,uuid,text,uuid,uuid[],integer,text,uuid,text)', 'EXECUTE') AS sr_assign,
        has_function_privilege('anon', 'public.execute_commercial_lead_protection(uuid,uuid,uuid,text,uuid,uuid,uuid,integer,integer,text,text,timestamptz)', 'EXECUTE') AS anon_prot,
        has_function_privilege('authenticated', 'public.execute_commercial_lead_protection(uuid,uuid,uuid,text,uuid,uuid,uuid,integer,integer,text,text,timestamptz)', 'EXECUTE') AS auth_prot,
        has_function_privilege('service_role', 'public.execute_commercial_lead_protection(uuid,uuid,uuid,text,uuid,uuid,uuid,integer,integer,text,text,timestamptz)', 'EXECUTE') AS sr_prot,
        has_function_privilege('anon', 'public.expire_commercial_lead_protections(uuid,timestamptz)', 'EXECUTE') AS anon_exp,
        has_function_privilege('authenticated', 'public.expire_commercial_lead_protections(uuid,timestamptz)', 'EXECUTE') AS auth_exp,
        has_function_privilege('service_role', 'public.expire_commercial_lead_protections(uuid,timestamptz)', 'EXECUTE') AS sr_exp,
        has_function_privilege('anon', 'public.is_active_commercial_territory_member(uuid,uuid,uuid)', 'EXECUTE') AS anon_helper,
        has_function_privilege('authenticated', 'public.is_active_commercial_territory_member(uuid,uuid,uuid)', 'EXECUTE') AS auth_helper
    `);

    const p = privs.rows[0]!;
    expect(p.anon_assign).toBe(false);
    expect(p.auth_assign).toBe(false);
    expect(p.sr_assign).toBe(true);
    expect(p.anon_prot).toBe(false);
    expect(p.auth_prot).toBe(false);
    expect(p.sr_prot).toBe(true);
    expect(p.anon_exp).toBe(false);
    expect(p.auth_exp).toBe(false);
    expect(p.sr_exp).toBe(true);
    expect(p.anon_helper).toBe(false);
    expect(p.auth_helper).toBe(true);

    // 2. Verificar definição da policy corrigida (sem tautologia b.tenant_id = b.tenant_id)
    const pol = await db.query<{ qual: string }>(
      `SELECT qual FROM pg_policies WHERE schemaname = 'public' AND tablename = 'commercial_import_rows' AND policyname = 'Import rows readable by authorized batch viewer'`
    );
    expect(pol.rows[0]?.qual).toContain('commercial_import_rows.tenant_id');
    expect(pol.rows[0]?.qual).not.toContain('b.tenant_id = b.tenant_id');

    await db.close();
  }, 30000);
});

