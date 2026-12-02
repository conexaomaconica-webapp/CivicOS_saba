import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../../../supabase/migrations');

function readMigration(filename: string): string {
  return fs
    .readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8')
    .replace(/NOTIFY pgrst,\s*'reload schema';/gi, '');
}

describe('Migration 264 — PostgreSQL real (PGlite): busca inteligente por search_keywords', () => {
  let db: PGlite;
  const TENANT_ID = '11111111-1111-1111-1111-111111111111';
  const CAT_ID = '22222222-2222-2222-2222-222222222221';
  const BIZ_SOLAR_ID = '33333333-3333-3333-3333-333333333331';
  const BIZ_DESC_ID = '33333333-3333-3333-3333-333333333332';

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;

      CREATE TABLE public.categories (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        name text NOT NULL,
        slug text NOT NULL,
        is_active boolean NOT NULL DEFAULT true
      );

      CREATE TABLE public.businesses (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL,
        slug text NOT NULL,
        name text NOT NULL,
        description text,
        logo_url text,
        plan_tier text DEFAULT 'esquadro',
        is_active boolean NOT NULL DEFAULT true,
        publication_status text NOT NULL DEFAULT 'published',
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.business_locations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        city text,
        state text,
        latitude numeric,
        longitude numeric,
        is_headquarters boolean DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE public.business_categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        category_id uuid NOT NULL
      );

      CREATE TABLE public.business_benefits (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        is_active boolean DEFAULT true
      );

      CREATE TABLE public.business_media (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        url text,
        media_type text,
        display_order int DEFAULT 0,
        created_at timestamptz DEFAULT now()
      );

      CREATE TABLE public.plans (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), code text NOT NULL);
      CREATE TABLE public.plan_versions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plan_id uuid NOT NULL);
      CREATE TABLE public.subscriptions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        plan_version_id uuid,
        status text NOT NULL DEFAULT 'active',
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.business_recognitions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        recognition_key text NOT NULL
      );
      CREATE TABLE public.organizations (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text);
      CREATE TABLE public.business_masonic_links (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        organization_id uuid,
        link_type text,
        reference_mason_name text,
        status text DEFAULT 'verified',
        is_primary boolean DEFAULT true,
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.business_responsibles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        name text NOT NULL,
        community_label text
      );
      CREATE TABLE public.business_services (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        name varchar(120) NOT NULL,
        description text,
        is_active boolean NOT NULL DEFAULT true,
        display_order int NOT NULL DEFAULT 0,
        created_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE OR REPLACE FUNCTION public._resolve_public_tenant_id(p_host text)
      RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${TENANT_ID}'::uuid; $$;

      CREATE OR REPLACE FUNCTION public._normalize_search(p_text text)
      RETURNS text LANGUAGE sql IMMUTABLE AS $$
        SELECT lower(translate(btrim(COALESCE(p_text, '')),
          'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
          'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc'));
      $$;

      CREATE OR REPLACE FUNCTION public._safe_public_url(p_url text)
      RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT p_url; $$;

      CREATE OR REPLACE FUNCTION public._business_is_registration_verified(p_tenant_id uuid, p_business_id uuid)
      RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true; $$;
    `);

    await db.exec(readMigration('124_fix_public_businesses_search_plan_tier_priority.sql'));
    await db.exec(readMigration('158_public_search_headquarters_location.sql'));
    await db.exec(readMigration('175_businesses_search_distance_and_links.sql'));
    await db.exec(readMigration('191_search_filter_masonic_relationship.sql'));
    await db.exec(readMigration('214_search_by_masonic_responsible_names.sql'));
    await db.exec(readMigration('259_smart_search_stage2a.sql'));
    await db.exec(readMigration('264_business_search_keywords.sql'));
    // Idempotência: 2ª execução sem erro
    await db.exec(readMigration('264_business_search_keywords.sql'));

    await db.query(
      `INSERT INTO public.categories (id, tenant_id, name, slug) VALUES ($1, $2, 'Engenharia', 'engenharia')`,
      [CAT_ID, TENANT_ID],
    );
    await db.query(
      `INSERT INTO public.businesses (id, tenant_id, slug, name, description, search_keywords, plan_tier) VALUES
        ($1, $2, 'alfa-engenharia', 'Alfa Engenharia', 'Projetos residenciais e comerciais', 'energia solar, placas fotovoltaicas, inversor', 'acacia'),
        ($3, $2, 'beta-projetos', 'Beta Projetos', 'Também trabalhamos com inversor básico na descrição', NULL, 'acacia')`,
      [BIZ_SOLAR_ID, TENANT_ID, BIZ_DESC_ID],
    );
    await db.query(
      `INSERT INTO public.business_categories (tenant_id, business_id, category_id) VALUES ($1, $2, $3), ($1, $4, $3)`,
      [TENANT_ID, BIZ_SOLAR_ID, CAT_ID, BIZ_DESC_ID],
    );
  });

  afterAll(async () => {
    await db.close();
  });

  async function search(query: string) {
    const res = await db.query<{ data: { items: Array<{ slug: string }> } }>(
      `SELECT public.public_businesses_search('conexaomaconica.com.br', $1) AS data`,
      [query],
    );
    return res.rows[0]?.data.items ?? [];
  }

  it('encontra empresa por palavra-chave mesmo sem o termo no nome, categoria ou descrição', async () => {
    const items = await search('placas fotovoltaicas');
    expect(items.map((i) => i.slug)).toEqual(['alfa-engenharia']);
  });

  it('normaliza acentos e maiúsculas e prioriza match exato de palavra-chave antes de descrição', async () => {
    const items = await search('INVERSOR');
    expect(items.map((i) => i.slug)).toEqual(['alfa-engenharia', 'beta-projetos']);
  });
});

