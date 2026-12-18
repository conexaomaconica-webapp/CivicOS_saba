import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

interface SearchRpcItem {
  id: string;
  name: string;
  is_pedra_fundamental?: boolean;
}

interface SearchRpcResult {
  total: number;
  rotation_cycle_id?: string | null;
  items: SearchRpcItem[];
}

const REPO_ROOT = resolve(__dirname, '../../../../../..');
const MIGRATION_276_PATH = resolve(REPO_ROOT, 'supabase/migrations/276_business_smart_rotation.sql');
const ROLLBACK_276_PATH = resolve(REPO_ROOT, 'supabase/rollbacks/impulso/276_business_smart_rotation_rollback.sql');

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';

async function setupPgliteDb() {
  const db = new PGlite();

  // Schema mínimo compatível com as dependências da Migration 276
  await db.exec(`
    CREATE TABLE public.tenants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      slug TEXT NOT NULL,
      domain TEXT
    );
    INSERT INTO public.tenants (id, slug, domain) VALUES
      ('${TENANT_A}', 'tenant-a', 'localhost:3000'),
      ('${TENANT_B}', 'tenant-b', 'outro.local');

    CREATE TABLE public.businesses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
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
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      state TEXT,
      city TEXT,
      latitude NUMERIC,
      longitude NUMERIC,
      is_headquarters BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE public.categories (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE public.business_categories (
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE
    );

    CREATE TABLE public.business_benefits (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      is_active BOOLEAN NOT NULL DEFAULT true
    );

    CREATE TABLE public.business_media (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      media_type TEXT NOT NULL,
      url TEXT NOT NULL,
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE public.plans (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), code TEXT NOT NULL);
    CREATE TABLE public.plan_versions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), plan_id UUID NOT NULL REFERENCES public.plans(id));
    CREATE TABLE public.subscriptions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      plan_version_id UUID REFERENCES public.plan_versions(id),
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE public.business_recognitions (
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      recognition_key TEXT NOT NULL
    );

    CREATE TABLE public.organizations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT);
    CREATE TABLE public.business_masonic_links (
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      organization_id UUID REFERENCES public.organizations(id),
      link_type TEXT,
      status TEXT,
      is_primary BOOLEAN DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    CREATE TABLE public.business_responsibles (
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      name TEXT,
      community_label TEXT
    );

    CREATE TABLE public.business_services (
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
      name TEXT,
      description TEXT,
      is_active BOOLEAN DEFAULT true
    );

    CREATE TABLE public.analytics_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      event_name TEXT NOT NULL,
      business_id UUID,
      pseudonymous_subject_id TEXT,
      source TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );

    -- Roles stub para GRANTs da migration
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
    END $$;

    CREATE OR REPLACE FUNCTION public._resolve_public_tenant_id(p_host TEXT)
    RETURNS UUID LANGUAGE sql STABLE AS $$
      SELECT id FROM public.tenants WHERE domain = p_host LIMIT 1;
    $$;

    CREATE OR REPLACE FUNCTION public._normalize_search(p_text TEXT)
    RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
      SELECT lower(btrim(COALESCE(p_text, '')));
    $$;

    CREATE OR REPLACE FUNCTION public._safe_public_url(p_url TEXT)
    RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
      SELECT p_url;
    $$;

    CREATE OR REPLACE FUNCTION public._business_is_registration_verified(p_tenant_id UUID, p_business_id UUID)
    RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
      SELECT true;
    $$;

    CREATE OR REPLACE FUNCTION public.has_tenant_admin_access(p_tenant_id UUID)
    RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
      SELECT false;
    $$;

    -- Assinatura inicial 18 parâmetros (Migration 259)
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

  const migrationSql = readFileSync(MIGRATION_276_PATH, 'utf8');
  await db.exec(migrationSql);
  await db.exec(readFileSync(resolve(REPO_ROOT, 'supabase/migrations/277_fix_business_rotation.sql'), 'utf8'));

  // Popula 36 empresas em Tenant A (Salvador/BA) + 2 em Feira de Santana + 1 oculta + 1 em Tenant B
  await db.exec(`
    INSERT INTO public.categories (id, name, slug) VALUES
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'Advocacia', 'advocacia'),
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'Saúde', 'saude'),
      ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'Tecnologia', 'tecnologia');
  `);

  for (let i = 1; i <= 36; i += 1) {
    const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
    const name = `Empresa ${String(i).padStart(2, '0')}`;
    const catId = `aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa${((i - 1) % 3) + 1}`;
    await db.exec(`
      INSERT INTO public.businesses (id, tenant_id, slug, name, plan_tier, created_at)
      VALUES ('${id}', '${TENANT_A}', 'empresa-${i}', '${name}', 'esquadro', now() - interval '60 days');
      INSERT INTO public.business_locations (tenant_id, business_id, state, city)
      VALUES ('${TENANT_A}', '${id}', 'BA', 'Salvador');
      INSERT INTO public.business_categories (tenant_id, business_id, category_id)
      VALUES ('${TENANT_A}', '${id}', '${catId}');
    `);
  }

  // Empresa oculta (draft) + Empresa em outra cidade + Empresa em outro tenant
  await db.exec(`
    INSERT INTO public.businesses (id, tenant_id, slug, name, is_active, publication_status)
    VALUES
      ('99999999-0000-4000-8000-000000000001', '${TENANT_A}', 'oculta', 'Oculta Draft', true, 'draft'),
      ('99999999-0000-4000-8000-000000000002', '${TENANT_A}', 'feira-biz', 'Feira Corp', true, 'published'),
      ('99999999-0000-4000-8000-000000000003', '${TENANT_B}', 'tenant-b-biz', 'Tenant B Corp', true, 'published');

    INSERT INTO public.business_locations (tenant_id, business_id, state, city)
    VALUES
      ('${TENANT_A}', '99999999-0000-4000-8000-000000000002', 'BA', 'Feira de Santana'),
      ('${TENANT_B}', '99999999-0000-4000-8000-000000000003', 'BA', 'Salvador');
  `);

  return db;
}

describe('IMPULSO — Testes Reais em PostgreSQL (PGlite)', () => {
  it('preserva ordenação original com rotatividade desligada e não gera métricas artificiais', async () => {
    const db = await setupPgliteDb();
    const res = await db.query<{ result: SearchRpcResult }>(
      `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 12) AS result`,
    );

    const payload = res.rows[0]!.result;
    expect(payload.rotation_cycle_id).toBeNull();
    expect(payload.total).toBe(36);
    expect(payload.items).toHaveLength(12);
    expect(payload.items[0]!.name).toBe('Empresa 01');
    expect(payload.items[11]!.name).toBe('Empresa 12');

    // Garante que nenhuma impressão ou visualização artificial foi gravada
    const eventsCount = await db.query<{ cnt: string }>(`SELECT count(*) AS cnt FROM public.analytics_events`);
    expect(Number(eventsCount.rows[0]!.cnt)).toBe(0);
    await db.close();
  });

  it('renova o ciclo regional ao redistribuir e descarta a ordem anterior ao salvar ajustes', async () => {
    const db = await setupPgliteDb();
    try {
      await db.exec(`INSERT INTO public.business_rotation_settings (tenant_id, rotation_enabled) VALUES ('${TENANT_A}', true)`);
      const regional = await db.query<{ id: string }>(
        `SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, 'Salvador') AS id`,
      );
      expect(regional.rows[0]!.id).toBeTruthy();
      const global = await db.query<{ id: string }>(
        `SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, NULL, true, 'manual') AS id`,
      );
      expect(global.rows[0]!.id).toBeTruthy();
      const previous = await db.query<{ status: string }>(
        'SELECT status FROM public.business_rotation_cycles WHERE id = $1', [regional.rows[0]!.id],
      );
      expect(previous.rows[0]!.status).toBe('superseded');
      await db.exec(`UPDATE public.business_rotation_settings SET first_page_size = 6, apply_on_directory_without_search = true WHERE tenant_id = '${TENANT_A}'`);
      const refreshed = await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_origin => 'directory', p_rotation_cycle_id => '${global.rows[0]!.id}') AS result`,
      );
      expect(refreshed.rows[0]!.result.rotation_cycle_id).toBeTruthy();
      expect(refreshed.rows[0]!.result.rotation_cycle_id).not.toBe(global.rows[0]!.id);
    } finally {
      await db.close();
    }
  });

  it('cobre 36 empresas em 3 ciclos, mantém paginação estável na virada de ciclo e filtra inativas', async () => {
    const db = await setupPgliteDb();

    // Ativa rotatividade equilibrada (sem diversificação para testar cobertura pura 3x12=36)
    await db.exec(`
      INSERT INTO public.business_rotation_settings (
        tenant_id, rotation_enabled, smart_boost_enabled, diversify_segments, avoid_consecutive_first_page
      ) VALUES ('${TENANT_A}', true, false, false, true);
    `);

    // Ciclo 1 - Página 1
    const c1p1 = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 12) AS result`,
      )
    ).rows[0]!.result;

    const cycle1Id = c1p1.rotation_cycle_id;
    expect(cycle1Id).toBeTruthy();
    expect(c1p1.items).toHaveLength(12);

    // Força geração do Ciclo 2 no meio da navegação do usuário!
    const cycle2Res = await db.query<{ id: string }>(
      `SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, 'Salvador', true, 'manual') AS id`,
    );
    const cycle2Id = cycle2Res.rows[0]!.id;
    expect(cycle2Id).not.toBe(cycle1Id);

    // Usuário pede Página 2 informando p_rotation_cycle_id = cycle1Id -> deve receber itens do ciclo 1 sem duplicar página 1!
    const c1p2 = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 2, p_page_size => 12, p_rotation_cycle_id => '${cycle1Id}') AS result`,
      )
    ).rows[0]!.result;

    const p1Ids = new Set(c1p1.items.map((x: SearchRpcItem) => x.id));
    const p2Ids = new Set(c1p2.items.map((x: SearchRpcItem) => x.id));
    expect(c1p2.items).toHaveLength(12);
    for (const id of p2Ids) {
      expect(p1Ids.has(id)).toBe(false);
    }

    // Ciclo 3
    await db.query(`SELECT public.ensure_business_rotation_cycle('${TENANT_A}', NULL, 'Salvador', true, 'manual')`);
    const c3p1 = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 12) AS result`,
      )
    ).rows[0]!.result;

    const c2p1 = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 12, p_rotation_cycle_id => '${cycle2Id}') AS result`,
      )
    ).rows[0]!.result;

    // Cobertura total das 36 empresas em 3 ciclos
    const seenAcross3Cycles = new Set([
      ...c1p1.items.map((x: SearchRpcItem) => x.id),
      ...c2p1.items.map((x: SearchRpcItem) => x.id),
      ...c3p1.items.map((x: SearchRpcItem) => x.id),
    ]);
    expect(seenAcross3Cycles.size).toBe(36);

    // Desativa 1 empresa no meio do ciclo ativo -> deve sumir imediatamente da busca pública
    const targetId = c3p1.items[0]!.id;
    const targetName = c3p1.items[0]!.name;
    await db.exec(`UPDATE public.businesses SET is_active = false WHERE id = '${targetId}'`);
    const afterDeactivate = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 12) AS result`,
      )
    ).rows[0]!.result;
    expect(afterDeactivate.total).toBe(35);
    expect(afterDeactivate.items.some((x: SearchRpcItem) => x.id === targetId)).toBe(false);

    // Busca textual e ordenação alfabética preservam comportamento original
    const searchName = targetName === 'Empresa 36' ? 'Empresa 35' : 'Empresa 36';
    const searchRes = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_query => $1, p_city => 'Salvador') AS result`,
        [searchName],
      )
    ).rows[0]!.result;
    expect(searchRes.rotation_cycle_id).toBeNull();
    expect(searchRes.items[0]?.name).toBe(searchName);

    const alphaRes = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_sort => 'name') AS result`,
      )
    ).rows[0]!.result;
    expect(alphaRes.rotation_cycle_id).toBeNull();
    expect(alphaRes.items[0]!.name).toBe(targetName === 'Empresa 01' ? 'Empresa 02' : 'Empresa 01');

    // EXPLAIN ANALYZE sem erro
    const explain = await db.query(
      `EXPLAIN ANALYZE SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 12)`,
    );
    expect(explain.rows.length).toBeGreaterThan(0);

    // Valida Rollback completo
    const rollbackSql = readFileSync(ROLLBACK_276_PATH, 'utf8');
    await db.exec(rollbackSql);

    const postRollback = (
      await db.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 12) AS result`,
      )
    ).rows[0]!.result;
    expect(postRollback.rotation_cycle_id).toBeUndefined();
    expect(postRollback.total).toBe(35);

    await db.close();
  }, 60_000);

  it('mantém invariância absoluta em PostgreSQL ao alterar is_pedra_fundamental/is_founder e preserva busca textual', async () => {
    const dbBase = await setupPgliteDb();
    const dbMutated = await setupPgliteDb();

    // Em ambos, ativa rotatividade equilibrada (sem alteração de reconhecimentos em dbBase)
    await dbBase.exec(`
      INSERT INTO public.business_rotation_settings (tenant_id, rotation_enabled, smart_boost_enabled, consider_plan_priority)
      VALUES ('${TENANT_A}', true, false, false);
    `);

    // Em dbMutated, adiciona Pedra Fundamental, Coluna de Honra (is_founder) e planos variados (com consider_plan_priority = false)
    await dbMutated.exec(`
      INSERT INTO public.business_rotation_settings (tenant_id, rotation_enabled, smart_boost_enabled, consider_plan_priority)
      VALUES ('${TENANT_A}', true, false, false);

      INSERT INTO public.business_recognitions (tenant_id, business_id, recognition_key)
      SELECT tenant_id, id, 'pedra_fundamental' FROM public.businesses
      WHERE tenant_id = '${TENANT_A}' AND slug IN ('empresa-10', 'empresa-20', 'empresa-30');

      INSERT INTO public.business_recognitions (tenant_id, business_id, recognition_key)
      SELECT tenant_id, id, 'coluna_de_honra' FROM public.businesses
      WHERE tenant_id = '${TENANT_A}' AND slug IN ('empresa-05', 'empresa-15', 'empresa-25');

      UPDATE public.businesses SET plan_tier = 'acacia'
      WHERE tenant_id = '${TENANT_A}' AND slug IN ('empresa-01', 'empresa-02', 'empresa-03');
    `);

    const baseRes = (
      await dbBase.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 36) AS result`,
      )
    ).rows[0]!.result;

    const mutRes = (
      await dbMutated.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_city => 'Salvador', p_page => 1, p_page_size => 36) AS result`,
      )
    ).rows[0]!.result;

    expect(mutRes.items.map((i: SearchRpcItem) => i.id)).toEqual(baseRes.items.map((i: SearchRpcItem) => i.id));

    // Na busca textual (p_query = 'Empresa'), o benefício Pedra Fundamental é preservado!
    const searchRes = (
      await dbMutated.query<{ result: SearchRpcResult }>(
        `SELECT public.public_businesses_search('localhost:3000', p_query => 'Empresa', p_city => 'Salvador', p_page => 1, p_page_size => 12) AS result`,
      )
    ).rows[0]!.result;
    expect(searchRes.rotation_cycle_id).toBeNull();
    expect(searchRes.items.slice(0, 3).every((i: SearchRpcItem) => i.is_pedra_fundamental === true)).toBe(true);

    await dbBase.close();
    await dbMutated.close();
  }, 60_000);
});
