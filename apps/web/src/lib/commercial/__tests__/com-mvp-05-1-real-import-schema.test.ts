import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, it, expect } from 'vitest';
import { buildImportedLeadPayload } from '../commercial-import-persistence';
import { leadDedupeKey } from '../commercial-utils';
import type { NormalizedImportRow } from '../commercial-import-domain';

const migration = (name: string) => fs.readFileSync(path.resolve(process.cwd(), '../../supabase/migrations', name), 'utf8');
const tenant = '11111111-1111-4111-8111-111111111111';
const otherTenant = '22222222-2222-4222-8222-222222222222';
const actor = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const territory = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const batch = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const secret = 'synthetic-test-key';
const row: NormalizedImportRow = {
  rowNumber: 2, companyName: 'Empresa sintética', legalName: 'Empresa sintética LTDA',
  tradeName: 'Exemplo', contactName: null, taxIdRaw: '01234567000189',
  taxIdType: 'cnpj', taxIdNormalized: '01234567000189', countryCode: 'BR',
  adminDivision: 'BA', city: 'Feira de Santana', neighborhood: 'Centro',
  address: 'Rua de teste', postalCode: '04401-000', phone: '07532210000',
  whatsapp: '75999990000', email: 'teste@example.invalid', segment: 'Comércio',
  website: null, socialLinks: null, prospectorName: null, visitorName: null,
  visitDate: null, contactOutcome: null, commercialStatus: 'won', notes: null,
  sourceOrigin: 'teste', hasHistoricalVisit: false,
};

describe('COM-MVP-05.1 - contrato real do importador', () => {
  it('reutiliza a deduplicação legada, preserva campos e não presume venda', () => {
    const payload = buildImportedLeadPayload(row, secret, 'checksum', 'Aba');
    expect(payload.dedupe_key).toBe(leadDedupeKey({ document: row.taxIdNormalized }, secret));
    expect(payload.source).toBe('admin');
    expect(payload.status).toBe('new');
    expect(payload.segment).toBe('Comércio');
    expect(payload.contact_phone).toBe(row.phone);
    expect(payload.contact_whatsapp).toBe(row.whatsapp);
    expect(payload.postal_code).toBe('04401-000');
    const weakRow = { ...row, taxIdNormalized: null, email: null };
    const key = buildImportedLeadPayload(weakRow, secret, 'checksum', 'Aba').dedupe_key;
    expect(key).toBe(buildImportedLeadPayload(weakRow, secret, 'checksum', 'Aba').dedupe_key);
    expect(key).not.toBe(buildImportedLeadPayload({ ...weakRow, rowNumber: 3 }, secret, 'checksum', 'Aba').dedupe_key);
    expect(() => buildImportedLeadPayload({ ...row, countryCode: 'PY' }, secret, 'checksum', 'Aba')).toThrow();
  });

  it('aplica o DDL real de commercial_leads (229) + 282-283 + 290, e grava lead e linha atomicamente', async () => {
    const db = new PGlite();
    try {
      // Only unrelated FK targets are minimal fixtures; commercial_leads itself
      // is read directly from the checked-in migration, including NOT NULL,
      // CHECK and the unique active dedupe index (not a permissive mock).
      await db.exec(`
        CREATE SCHEMA auth;
        CREATE TABLE auth.users(id uuid PRIMARY KEY);
        CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
        CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE TABLE public.tenants(id uuid PRIMARY KEY);
        CREATE TABLE public.profiles(id uuid PRIMARY KEY, role text);
        CREATE TABLE public.businesses(id uuid PRIMARY KEY);
        CREATE TABLE public.business_signup_invites(id uuid PRIMARY KEY);
        CREATE TABLE public.landing_leads(id uuid PRIMARY KEY);
        CREATE TABLE public.expansion_regions(id uuid PRIMARY KEY);
        CREATE TABLE public.commercial_representatives(id uuid PRIMARY KEY, tenant_id uuid, UNIQUE(tenant_id,id));
        CREATE TABLE public.commercial_access_grants(tenant_id uuid, user_id uuid, revoked_at timestamptz, permission text);
        INSERT INTO public.tenants VALUES ('${tenant}'), ('${otherTenant}');
        INSERT INTO auth.users VALUES ('${actor}');
      `);
      const ddl = migration('229_commercial_leads_attributions.sql');
      await db.exec(ddl.slice(ddl.indexOf('CREATE TABLE IF NOT EXISTS public.commercial_leads'), ddl.indexOf('-- 2. commercial_lead_activities')));
      await db.exec(migration('282_com_territorial_foundation.sql'));
      await db.exec(migration('283_com_commercial_import.sql'));
      await db.exec(`
        INSERT INTO public.commercial_leads(tenant_id,source,company_name,dedupe_key)
          VALUES ('${tenant}','admin','Legado','legacy-key');
        INSERT INTO public.commercial_territories(id,tenant_id,code,name,level,status)
          VALUES ('${territory}','${tenant}','BR-TEST','Teste','commercial_region','active');
        INSERT INTO public.commercial_import_batches(id,tenant_id,territory_id,author_user_id,file_name,file_checksum_sha256,idempotency_key)
          VALUES ('${batch}','${tenant}','${territory}','${actor}','test.csv','checksum','batch-key');
      `);
      await db.exec(migration('290_com_mvp_05_1_import_schema_compatibility.sql'));
      const acl = await db.query<{ anon: boolean; auth: boolean; service: boolean }>(`
        SELECT
          has_function_privilege('anon','public.commercial_import_create_lead(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS anon,
          has_function_privilege('authenticated','public.commercial_import_create_lead(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS auth,
          has_function_privilege('service_role','public.commercial_import_create_lead(uuid,uuid,uuid,jsonb,jsonb)','EXECUTE') AS service
      `);
      expect(acl.rows[0]).toEqual({ anon: false, auth: false, service: true });
      const payload = buildImportedLeadPayload(row, secret, 'checksum', 'Aba');
      const provenance = { row_number: 2, row_checksum_sha256: 'rowhash', normalized_payload: row, historical_visit_payload: null };
      const create = (lead: object, origin: object, id = tenant) => db.query<{ id: string }>(
        'SELECT public.commercial_import_create_lead($1,$2,$3,$4::jsonb,$5::jsonb) AS id',
        [id, batch, actor, JSON.stringify(lead), JSON.stringify(origin)],
      );
      const imported = await create(payload, provenance);
      const leadId = imported.rows[0]!.id;
      const check = await db.query<{ source: string; status: string; segment: string; territory_id: string; postal_code: string }>(
        'SELECT source,status,segment,territory_id,postal_code FROM public.commercial_leads WHERE id=$1', [leadId],
      );
      expect(check.rows[0]).toEqual({ source: 'admin', status: 'new', segment: 'Comércio', territory_id: territory, postal_code: '04401-000' });
      const lineage = await db.query<{ created_lead_id: string }>('SELECT created_lead_id FROM public.commercial_import_rows WHERE batch_id=$1', [batch]);
      expect(lineage.rows[0]?.created_lead_id).toBe(leadId);
      await expect(create(payload, { ...provenance, row_number: 3 })).rejects.toThrow(/duplicate key|unique constraint/i);
      // Different prospect but repeated line number: its INSERT must roll back too.
      await expect(create({ ...payload, dedupe_key: 'different-key' }, provenance)).rejects.toThrow(/duplicate key|unique constraint/i);
      await expect(create({ ...payload, dedupe_key: 'other-tenant-key' }, { ...provenance, row_number: 4 }, otherTenant)).rejects.toThrow(/IMPORT_BATCH_NOT_AUTHORIZED/);
      const count = await db.query<{ count: string }>('SELECT count(*)::text AS count FROM public.commercial_leads');
      expect(count.rows[0]?.count).toBe('2');
      await db.exec(migration('rollbacks/290_com_mvp_05_1_import_schema_compatibility.rollback.sql'));
      const preserved = await db.query<{ segment: string }>('SELECT segment FROM public.commercial_leads WHERE id=$1', [leadId]);
      expect(preserved.rows[0]?.segment).toBe('Comércio');
      await db.exec(migration('290_com_mvp_05_1_import_schema_compatibility.sql'));
    } finally { await db.close(); }
  }, 30000);
});
