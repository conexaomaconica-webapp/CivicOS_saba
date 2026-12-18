import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SMART_ROTATION_SETTINGS,
  computeRotationDistribution,
  type RotationCandidateInput,
} from '../smart-rotation-engine';

interface SearchRpcItem {
  id: string;
  name: string;
}

interface SearchRpcResult {
  total: number;
  rotation_cycle_id?: string | null;
  items: SearchRpcItem[];
}

const REPO_ROOT = resolve(__dirname, '../../../../../..');
const MIGRATION_276_PATH = resolve(REPO_ROOT, 'supabase/migrations/276_business_smart_rotation.sql');
const TENANT_A = '11111111-1111-4111-8111-111111111111';

async function setupValidationDb(businessCount = 36) {
  const db = new PGlite();

  await db.exec(`
    CREATE TABLE public.tenants (id UUID PRIMARY KEY, slug TEXT NOT NULL, domain TEXT);
    INSERT INTO public.tenants VALUES ('${TENANT_A}', 'tenant-a', 'localhost:3000');

    CREATE TABLE public.businesses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      slug TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      logo_url TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      publication_status TEXT NOT NULL DEFAULT 'published',
      plan_tier TEXT NOT NULL DEFAULT 'esquadro',
      views_count BIGINT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE public.business_locations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL, business_id UUID NOT NULL,
      state TEXT, city TEXT, latitude NUMERIC, longitude NUMERIC,
      is_headquarters BOOLEAN NOT NULL DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE public.categories (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT NOT NULL, slug TEXT NOT NULL, is_active BOOLEAN NOT NULL DEFAULT true);
    CREATE TABLE public.business_categories (tenant_id UUID NOT NULL, business_id UUID NOT NULL, category_id UUID NOT NULL);
    CREATE TABLE public.business_benefits (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL, business_id UUID NOT NULL, is_active BOOLEAN NOT NULL DEFAULT true);
    CREATE TABLE public.business_media (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL, business_id UUID NOT NULL, media_type TEXT NOT NULL, url TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE public.plans (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), code TEXT NOT NULL);
    CREATE TABLE public.plan_versions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), plan_id UUID NOT NULL);
    CREATE TABLE public.subscriptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL, business_id UUID NOT NULL, plan_version_id UUID, status TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE public.business_recognitions (tenant_id UUID NOT NULL, business_id UUID NOT NULL, recognition_key TEXT NOT NULL);
    CREATE TABLE public.organizations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT);
    CREATE TABLE public.business_masonic_links (tenant_id UUID NOT NULL, business_id UUID NOT NULL, organization_id UUID, link_type TEXT, status TEXT, is_primary BOOLEAN DEFAULT true, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
    CREATE TABLE public.business_responsibles (tenant_id UUID NOT NULL, business_id UUID NOT NULL, name TEXT, community_label TEXT);
    CREATE TABLE public.business_services (tenant_id UUID NOT NULL, business_id UUID NOT NULL, name TEXT, description TEXT, is_active BOOLEAN DEFAULT true);
    CREATE TABLE public.analytics_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL, event_name TEXT NOT NULL, business_id UUID,
      pseudonymous_subject_id TEXT, source TEXT, metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
    END $$;

    CREATE OR REPLACE FUNCTION public._resolve_public_tenant_id(p_host TEXT) RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT id FROM public.tenants WHERE domain = p_host LIMIT 1; $$;
    CREATE OR REPLACE FUNCTION public._normalize_search(p_text TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$ SELECT lower(btrim(COALESCE(p_text, ''))); $$;
    CREATE OR REPLACE FUNCTION public._safe_public_url(p_url TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$ SELECT p_url; $$;
    CREATE OR REPLACE FUNCTION public._business_is_registration_verified(p_tenant_id UUID, p_business_id UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT true; $$;
    CREATE OR REPLACE FUNCTION public.has_tenant_admin_access(p_tenant_id UUID) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT false; $$;

    CREATE OR REPLACE FUNCTION public.public_businesses_search(
      p_host TEXT, p_query TEXT DEFAULT NULL, p_slugs TEXT[] DEFAULT NULL,
      p_state TEXT DEFAULT NULL, p_city TEXT DEFAULT NULL,
      p_category_slug TEXT DEFAULT NULL, p_subcategory_slug TEXT DEFAULT NULL,
      p_relationships TEXT[] DEFAULT NULL, p_recognitions TEXT[] DEFAULT NULL,
      p_plans TEXT[] DEFAULT NULL, p_verified BOOLEAN DEFAULT NULL,
      p_has_benefits BOOLEAN DEFAULT NULL, p_user_lat NUMERIC DEFAULT NULL,
      p_user_lng NUMERIC DEFAULT NULL, p_max_distance_km NUMERIC DEFAULT NULL,
      p_sort TEXT DEFAULT 'relevance', p_page INTEGER DEFAULT 1,
      p_page_size INTEGER DEFAULT 12
    ) RETURNS JSONB LANGUAGE sql AS $$ SELECT '{}'::jsonb; $$;
  `);

  await db.exec(readFileSync(MIGRATION_276_PATH, 'utf8'));
  await db.exec(readFileSync(resolve(REPO_ROOT, 'supabase/migrations/277_fix_business_rotation.sql'), 'utf8'));

  await db.exec(`
    INSERT INTO public.categories (id, name, slug) VALUES
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Advocacia', 'advocacia'),
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'Saúde', 'saude'),
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'Tecnologia', 'tecnologia');
  `);

  for (let i = 1; i <= businessCount; i += 1) {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    const name = `Empresa ${String(i).padStart(3, '0')}`;
    const catId = `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${((i - 1) % 3) + 1}`;
    await db.exec(`
      INSERT INTO public.businesses (id, tenant_id, slug, name, plan_tier, views_count, created_at)
      VALUES ('${id}', '${TENANT_A}', 'empresa-${i}', '${name}', 'esquadro', 42, now() - interval '${2 + (i % 40)} days');
      INSERT INTO public.business_locations (tenant_id, business_id, state, city)
      VALUES ('${TENANT_A}', '${id}', 'BA', 'Salvador');
      INSERT INTO public.business_categories (tenant_id, business_id, category_id)
      VALUES ('${TENANT_A}', '${id}', '${catId}');
    `);
  }

  return db;
}

describe('IMPULSO-2.2 — Validações Obrigatórias Complementares', () => {
  it('1) Equivalência entre motor TypeScript e SQL + 6) Integridade de views_count (Migration 258)', async () => {
    const db = await setupValidationDb(18);

    // Configura modo smart_boost com random=0 para comparar fórmula determinística exata entre SQL e TS
    await db.exec(`
      INSERT INTO public.business_rotation_settings (
        tenant_id, rotation_enabled, smart_boost_enabled, consider_plan_priority,
        diversify_segments, avoid_consecutive_first_page,
        weight_impressions_deficit, weight_time_without_exposure,
        weight_plan_priority, weight_new_business, weight_controlled_random
      ) VALUES (
        '${TENANT_A}', true, true, false,
        false, false,
        45.00, 40.00,
        0.00, 15.00, 0.00
      );
    `);

    // Insere impressões reais diferenciadas por empresa e 1 evento view (Migration 258)
    for (let i = 1; i <= 18; i += 1) {
      const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
      for (let k = 0; k < i; k += 1) {
        await db.exec(`
          INSERT INTO public.analytics_events (tenant_id, event_name, business_id, metadata)
          VALUES ('${TENANT_A}', 'search_impression', '${id}', '{"origin":"home"}'::jsonb);
        `);
      }
    }
    await db.exec(`
      INSERT INTO public.analytics_events (tenant_id, event_name, business_id, metadata)
      VALUES ('${TENANT_A}', 'view', '00000000-0000-4000-8000-000000000001', '{"eligible_view":true}'::jsonb);
    `);

    const sqlCycleId = (
      await db.query<{ id: string }>(
        `SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, 'Salvador', false, 'auto') AS id`,
      )
    ).rows[0]!.id;

    const sqlItems = (
      await db.query<{ business_id: string; position: number }>(
        `SELECT business_id, position FROM public.business_rotation_items WHERE cycle_id = '${sqlCycleId}' ORDER BY position ASC`,
      )
    ).rows;

    // Monta os mesmos candidatos em TS a partir do banco
    const dbRows = (
      await db.query<{
        id: string;
        name: string;
        published_at: string;
        weighted_impressions: string;
      }>(`
        SELECT b.id, b.name, b.created_at::text AS published_at,
               COALESCE(SUM(CASE WHEN ae.metadata->>'origin' = 'home' THEN 1.5 ELSE 1.0 END), 0)::text AS weighted_impressions
        FROM public.businesses b
        LEFT JOIN public.analytics_events ae
          ON ae.business_id = b.id AND ae.event_name = 'search_impression'
        GROUP BY b.id, b.name, b.created_at
        ORDER BY b.id
      `)
    ).rows;

    const tsCandidates: RotationCandidateInput[] = dbRows.map((r) => ({
      id: r.id,
      name: r.name,
      category_slug: null,
      plan_code: 'esquadro',
      published_at: r.published_at,
      weighted_impressions: Number(r.weighted_impressions),
    }));

    const tsItems = computeRotationDistribution({
      candidates: tsCandidates,
      settings: {
        ...DEFAULT_SMART_ROTATION_SETTINGS,
        rotation_enabled: true,
        smart_boost_enabled: true,
        consider_plan_priority: false,
        diversify_segments: false,
        avoid_consecutive_first_page: false,
        weights: {
          impressions_deficit: 45,
          time_without_exposure: 40,
          plan_priority: 0,
          new_business: 15,
          controlled_random: 0,
        },
      },
      cycleNumber: 1,
      seed: 'eq-check',
    });

    expect(sqlItems.map((x) => x.business_id)).toEqual(tsItems.map((x) => x.business_id));

    // Integridade Migration 258: views_count e analytics_events não são alterados pela rotatividade
    const viewsCheck = await db.query<{ cnt: string }>(`SELECT COUNT(*) AS cnt FROM public.businesses WHERE views_count <> 42`);
    expect(Number(viewsCheck.rows[0]!.cnt)).toBe(0);
    const eventsTotal = await db.query<{ cnt: string }>(`SELECT COUNT(*) AS cnt FROM public.analytics_events`);
    expect(Number(eventsTotal.rows[0]!.cnt)).toBe((18 * 19) / 2 + 1);

    await db.close();
  }, 60_000);

  it('2) Concorrência + 3) Compatibilidade 18 params + 4) Controles por plataforma', async () => {
    const db = await setupValidationDb(24);

    await db.exec(`
      INSERT INTO public.business_rotation_settings (
        tenant_id, rotation_enabled, apply_on_web, apply_on_android, apply_on_ios
      ) VALUES ('${TENANT_A}', true, true, false, false);
    `);

    // 2) Chamadas concorrentes simultâneas devem convergir para o mesmo ciclo único
    const [cA, cB] = await Promise.all([
      db.query<{ id: string }>(`SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, 'Salvador', false, 'auto') AS id`),
      db.query<{ id: string }>(`SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, 'Salvador', false, 'auto') AS id`),
    ]);
    expect(cA.rows[0]!.id).toBe(cB.rows[0]!.id);
    const cycleCount = await db.query<{ cnt: string }>(`SELECT COUNT(*) AS cnt FROM public.business_rotation_cycles`);
    expect(Number(cycleCount.rows[0]!.cnt)).toBe(1);

    // 3) Chamada exata com 18 parâmetros (compatível com apps publicados)
    const legacy18 = (
      await db.query<{ result: SearchRpcResult }>(`
        SELECT public.public_businesses_search(
          'localhost:3000', NULL, NULL, NULL, 'Salvador', NULL, NULL,
          NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'relevance', 1, 12
        ) AS result
      `)
    ).rows[0]!.result;
    expect(legacy18.items).toHaveLength(12);
    expect(legacy18.rotation_cycle_id).toBeTruthy();

    // 4) Controles individuais por plataforma (Android=false, iOS=false, Web=true)
    const androidOff = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_platform => 'android') AS result`,
      )
    ).rows[0]!.result;
    expect(androidOff.rotation_cycle_id).toBeNull();
    expect(androidOff.items[0]!.name).toBe('Empresa 001');

    const iosOff = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_platform => 'ios') AS result`,
      )
    ).rows[0]!.result;
    expect(iosOff.rotation_cycle_id).toBeNull();

    const webOn = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_platform => 'web_mobile') AS result`,
      )
    ).rows[0]!.result;
    expect(webOn.rotation_cycle_id).toBeTruthy();

    await db.close();
  }, 60_000);

  it('5) Mobile p_page_size=100 com 120 empresas + 7) Comparativo EXPLAIN ANALYZE', async () => {
    const db = await setupValidationDb(120);

    // Baseline OFF
    const planOff = (
      await db.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN ANALYZE SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 100)`,
      )
    ).rows.map((r) => r['QUERY PLAN']);

    // Ativa rotatividade (first_page_size=12, mobile pede p_page_size=100)
    await db.exec(`
      INSERT INTO public.business_rotation_settings (
        tenant_id, rotation_enabled, smart_boost_enabled, first_page_size, diversify_segments
      ) VALUES ('${TENANT_A}', true, false, 12, false);
    `);

    const cycle1Res = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 100) AS result`,
      )
    ).rows[0]!.result;
    expect(cycle1Res.items).toHaveLength(100);
    const c1Ids = new Set(cycle1Res.items.map((x: SearchRpcItem) => x.id));

    // Gera próximo ciclo: empresas que ficaram fora dos 100 primeiros devem entrar na 1ª página
    await db.query(`SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, 'Salvador', true, 'manual')`);
    const cycle2Res = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 100) AS result`,
      )
    ).rows[0]!.result;
    expect(cycle2Res.items).toHaveLength(100);
    const newlyCoveredInTop100 = cycle2Res.items.filter((x: SearchRpcItem) => !c1Ids.has(x.id));
    expect(newlyCoveredInTop100.length).toBeGreaterThanOrEqual(12);

    // EXPLAIN ANALYZE com ciclo em cache
    const planOn = (
      await db.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN ANALYZE SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 100)`,
      )
    ).rows.map((r) => r['QUERY PLAN']);

    console.info('[EXPLAIN OFF]', planOff[planOff.length - 1]);
    console.info('[EXPLAIN ON ]', planOn[planOn.length - 1]);
    expect(planOff.length).toBeGreaterThan(0);
    expect(planOn.length).toBeGreaterThan(0);

    await db.close();
  }, 60_000);
});
