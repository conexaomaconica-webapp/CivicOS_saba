import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const MIGRATION_282 = path.resolve(process.cwd(), '../../supabase/migrations/282_com_territorial_foundation.sql');
const MIGRATION_283 = path.resolve(process.cwd(), '../../supabase/migrations/283_com_commercial_import.sql');
const ROLLBACK_283 = path.resolve(process.cwd(), '../../supabase/migrations/rollbacks/283_com_commercial_import.rollback.sql');

async function initDbWithCom1(db: PGlite) {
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
    CREATE TABLE public.businesses (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), name TEXT NOT NULL);
    CREATE TABLE public.commercial_access_grants (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), user_id UUID NOT NULL REFERENCES auth.users(id), permission TEXT NOT NULL, revoked_at TIMESTAMPTZ);
    CREATE TABLE public.commercial_representatives (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), legal_name TEXT NOT NULL);
    CREATE TABLE public.expansion_regions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), name TEXT NOT NULL);
    CREATE TABLE public.commercial_leads (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES public.tenants(id), company_name TEXT NOT NULL);

    INSERT INTO public.tenants (id, name) VALUES
      ('11111111-1111-1111-1111-111111111111', 'Tenant A'),
      ('22222222-2222-2222-2222-222222222222', 'Tenant B');
    INSERT INTO auth.users (id) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
    INSERT INTO public.commercial_leads (tenant_id, company_name) VALUES
      ('11111111-1111-1111-1111-111111111111', 'Lead Preexistente');
  `);
  await db.exec(fs.readFileSync(MIGRATION_282, 'utf8'));
}

describe('COM-2A — PostgreSQL Real (PGlite): Migration 283, Rollback, Idempotência e Cross-Tenant', () => {
  it('aplica migration 283, garante idempotência de lote, bloqueia cross-tenant, faz rollback e reaplica', async () => {
    const db = new PGlite();
    await initDbWithCom1(db);

    const mig283 = fs.readFileSync(MIGRATION_283, 'utf8');
    const rb283 = fs.readFileSync(ROLLBACK_283, 'utf8');

    // 1. Aplicação
    await db.exec(mig283);

    const tenantA = '11111111-1111-1111-1111-111111111111';
    const tenantB = '22222222-2222-2222-2222-222222222222';
    const author = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

    const batch = await db.query<{ id: string }>(
      `INSERT INTO public.commercial_import_batches (tenant_id, author_user_id, file_name, file_checksum_sha256, idempotency_key)
       VALUES ($1, $2, 'lote1.xlsx', 'abc123', 'idem-001') RETURNING id`,
      [tenantA, author],
    );

    // 2. Idempotência: mesmo idempotency_key no mesmo tenant é rejeitado
    await expect(
      db.query(
        `INSERT INTO public.commercial_import_batches (tenant_id, author_user_id, file_name, file_checksum_sha256, idempotency_key)
         VALUES ($1, $2, 'lote1.xlsx', 'abc123', 'idem-001')`,
        [tenantA, author],
      ),
    ).rejects.toThrow(/duplicate key|unique constraint/i);

    // 3. Cross-tenant: linha do Tenant B não pode ser inserida em lote do Tenant A
    await expect(
      db.query(
        `INSERT INTO public.commercial_import_rows (tenant_id, batch_id, row_number, row_checksum_sha256, decision)
         VALUES ($1, $2, 2, 'rowhash', 'new')`,
        [tenantB, batch.rows[0]!.id],
      ),
    ).rejects.toThrow(/IMPORT_ROW_CROSS_TENANT/);

    // 4. Rollback completo preservando commercial_leads e commercial_territories
    await db.exec(rb283);
    const remainingImportTables = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'commercial_import_%'`,
    );
    expect(remainingImportTables.rows).toHaveLength(0);

    const leadsPreserved = await db.query<{ count: string }>(`SELECT count(*)::text AS count FROM public.commercial_leads`);
    expect(leadsPreserved.rows[0]?.count).toBe('1');

    // 5. Reaplicação limpa
    await db.exec(mig283);
    const reapplied = await db.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename LIKE 'commercial_import_%' ORDER BY tablename`,
    );
    expect(reapplied.rows.map((r) => r.tablename)).toEqual(['commercial_import_batches', 'commercial_import_rows']);

    await db.close();
  });
});

