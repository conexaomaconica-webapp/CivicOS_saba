import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../../../supabase/migrations');

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
}

describe('Etapa 2A — PostgreSQL real (PGlite): public_businesses_search + business_services + SQL ranking', () => {
  let db: PGlite;

  const TENANT_ID = '11111111-1111-1111-1111-111111111111';
  const CAT_VET_ID = '22222222-2222-2222-2222-222222222221';
  const CAT_ADV_ID = '22222222-2222-2222-2222-222222222222';
  const CAT_SEG_ID = '22222222-2222-2222-2222-222222222223';

  const BIZ_AMO_ID = '33333333-3333-3333-3333-333333333331';
  const BIZ_COMANDOS_ID = '33333333-3333-3333-3333-333333333332';
  const BIZ_MARCOS_ID = '33333333-3333-3333-3333-333333333333';
  const BIZ_DRAFT_ID = '33333333-3333-3333-3333-333333333334';
  const BIZ_INACTIVE_ID = '33333333-3333-3333-3333-333333333335';

  beforeAll(async () => {
    db = new PGlite();

    // Schema mínimo compatível com public_businesses_search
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

      CREATE TABLE public.plans (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        code text NOT NULL
      );

      CREATE TABLE public.plan_versions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_id uuid NOT NULL
      );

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

      CREATE TABLE public.organizations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text
      );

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
      RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT '${TENANT_ID}'::uuid;
      $$;

      CREATE OR REPLACE FUNCTION public._normalize_search(p_text text)
      RETURNS text LANGUAGE sql IMMUTABLE AS $$
        SELECT lower(
          translate(
            btrim(COALESCE(p_text, '')),
            'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
            'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuuc'
          )
        );
      $$;

      CREATE OR REPLACE FUNCTION public._safe_public_url(p_url text)
      RETURNS text LANGUAGE sql IMMUTABLE AS $$
        SELECT p_url;
      $$;

      CREATE OR REPLACE FUNCTION public._business_is_registration_verified(p_tenant_id uuid, p_business_id uuid)
      RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT true;
      $$;
    `);

    // Aplica cadeia canônica de definição da RPC até 214, seguida da 255
    await db.exec(readMigration('124_fix_public_businesses_search_plan_tier_priority.sql'));
    await db.exec(readMigration('158_public_search_headquarters_location.sql'));
    await db.exec(readMigration('175_businesses_search_distance_and_links.sql'));
    await db.exec(readMigration('191_search_filter_masonic_relationship.sql'));
    await db.exec(readMigration('214_search_by_masonic_responsible_names.sql'));
    await db.exec(readMigration('259_smart_search_stage2a.sql'));

    // Seed de homologação
    await db.exec(`
      INSERT INTO public.categories (id, tenant_id, name, slug) VALUES
        ('${CAT_VET_ID}', '${TENANT_ID}', 'Serviços Veterinários', 'servicos-veterinarios'),
        ('${CAT_ADV_ID}', '${TENANT_ID}', 'Advocacia', 'advocacia'),
        ('${CAT_SEG_ID}', '${TENANT_ID}', 'Segurança', 'seguranca');

      INSERT INTO public.businesses (id, tenant_id, slug, name, description, plan_tier, is_active, publication_status) VALUES
        ('${BIZ_AMO_ID}', '${TENANT_ID}', 'amo-clinica-veterinaria', 'AMO Clínica Veterinária', 'Atendimento veterinário completo.', 'esquadro', true, 'published'),
        ('${BIZ_COMANDOS_ID}', '${TENANT_ID}', 'comandos', 'Comandos', 'Segurança patrimonial.', 'acacia', true, 'published'),
        ('${BIZ_MARCOS_ID}', '${TENANT_ID}', 'marcos-augusto-advocacia', 'Marcos Augusto Advocacia', 'Escritório jurídico.', 'compasso', true, 'published'),
        ('${BIZ_DRAFT_ID}', '${TENANT_ID}', 'rascunho-vet', 'Rascunho Vet', 'Não publicada.', 'acacia', true, 'draft'),
        ('${BIZ_INACTIVE_ID}', '${TENANT_ID}', 'inativa-vet', 'Inativa Vet', 'Desativada.', 'acacia', false, 'published');

      INSERT INTO public.business_recognitions (tenant_id, business_id, recognition_key) VALUES
        ('${TENANT_ID}', '${BIZ_COMANDOS_ID}', 'pedra_fundamental');

      INSERT INTO public.business_locations (tenant_id, business_id, city, state, is_headquarters) VALUES
        ('${TENANT_ID}', '${BIZ_AMO_ID}', 'Feira de Santana', 'BA', true),
        ('${TENANT_ID}', '${BIZ_COMANDOS_ID}', 'Feira de Santana', 'BA', true),
        ('${TENANT_ID}', '${BIZ_MARCOS_ID}', 'Feira de Santana', 'BA', true),
        ('${TENANT_ID}', '${BIZ_DRAFT_ID}', 'Feira de Santana', 'BA', true),
        ('${TENANT_ID}', '${BIZ_INACTIVE_ID}', 'Feira de Santana', 'BA', true);

      INSERT INTO public.business_categories (tenant_id, business_id, category_id) VALUES
        ('${TENANT_ID}', '${BIZ_AMO_ID}', '${CAT_VET_ID}'),
        ('${TENANT_ID}', '${BIZ_COMANDOS_ID}', '${CAT_SEG_ID}'),
        ('${TENANT_ID}', '${BIZ_MARCOS_ID}', '${CAT_ADV_ID}');

      INSERT INTO public.business_responsibles (tenant_id, business_id, name, community_label) VALUES
        ('${TENANT_ID}', '${BIZ_COMANDOS_ID}', 'Douglas Ramos', 'Irmão');

      -- Múltiplos serviços correspondentes em Marcos Augusto Advocacia (não deve duplicar) + serviço inativo no rascunho
      INSERT INTO public.business_services (tenant_id, business_id, name, description, is_active) VALUES
        ('${TENANT_ID}', '${BIZ_MARCOS_ID}', 'Inventário e Partilha', 'Atuação em inventário judicial e extrajudicial.', true),
        ('${TENANT_ID}', '${BIZ_MARCOS_ID}', 'Inventário Extrajudicial', 'Procedimento em cartório.', true),
        ('${TENANT_ID}', '${BIZ_MARCOS_ID}', 'Direito Civil', 'Consultoria cível.', true),
        ('${TENANT_ID}', '${BIZ_AMO_ID}', 'Consultas Veterinárias', 'Clínica geral.', true),
        ('${TENANT_ID}', '${BIZ_AMO_ID}', 'Vacinação Inativa', 'Serviço desativado secreto.', false),
        ('${TENANT_ID}', '${BIZ_DRAFT_ID}', 'Inventário Secreto', 'Não pode vazar.', true);
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  async function runSearch(params: { q?: string | null; page?: number; pageSize?: number; city?: string | null; sort?: string }) {
    const res = await db.query<{ data: any }>(
      `SELECT public.public_businesses_search(
        p_host => 'localhost:3000',
        p_query => $1::text,
        p_city => $2::text,
        p_page => $3::integer,
        p_page_size => $4::integer,
        p_sort => $5::text
      ) AS data`,
      [params.q ?? null, params.city ?? null, params.page ?? 1, params.pageSize ?? 12, params.sort ?? 'relevance'],
    );
    return res.rows[0]!.data;
  }

  it('prioritizes AMO Clínica Veterinária (esquadro) before Comandos (acacia + Pedra Fundamental, Douglas Ramos) before LIMIT/OFFSET', async () => {
    const page1 = await runSearch({ q: 'AMO', page: 1, pageSize: 1 });
    expect(page1.total).toBe(2);
    expect(page1.items.map((i: any) => i.name)).toEqual(['AMO Clínica Veterinária']);

    const page2 = await runSearch({ q: 'AMO', page: 2, pageSize: 1 });
    expect(page2.items.map((i: any) => i.name)).toEqual(['Comandos']);
  });

  it('preserves search by entrepreneur surname (Ramos) and full name (Douglas)', async () => {
    const byRamos = await runSearch({ q: 'Ramos' });
    expect(byRamos.items.map((i: any) => i.name)).toEqual(['Comandos']);

    const byDouglas = await runSearch({ q: 'Douglas' });
    expect(byDouglas.items.map((i: any) => i.name)).toEqual(['Comandos']);
  });

  it('finds business by business_services without duplicating multiple matching services and ignores inactive/draft', async () => {
    const byService = await runSearch({ q: 'Inventário' });
    expect(byService.total).toBe(1);
    expect(byService.items).toHaveLength(1);
    expect(byService.items[0].name).toBe('Marcos Augusto Advocacia');

    const inactiveService = await runSearch({ q: 'Vacinação Inativa' });
    expect(inactiveService.total).toBe(0);

    const draftBiz = await runSearch({ q: 'Rascunho Vet' });
    expect(draftBiz.total).toBe(0);

    const inactiveBiz = await runSearch({ q: 'Inativa Vet' });
    expect(inactiveBiz.total).toBe(0);
  });

  it('preserves commercial ordering (Pedra Fundamental -> Acácia -> Compasso -> Esquadro) when query is null or whitespace', async () => {
    const nullQ = await runSearch({ q: null });
    expect(nullQ.items.map((i: any) => i.name)).toEqual([
      'Comandos',
      'Marcos Augusto Advocacia',
      'AMO Clínica Veterinária',
    ]);

    const blankQ = await runSearch({ q: '   ' });
    expect(blankQ.items.map((i: any) => i.name)).toEqual([
      'Comandos',
      'Marcos Augusto Advocacia',
      'AMO Clínica Veterinária',
    ]);
  });

  it('validates rollback restores previous behavior and 259 re-applies cleanly', async () => {
    await db.exec(readMigration('../rollbacks/directory/259_rollback.sql'));
    const afterRollback = await runSearch({ q: 'AMO' });
    // Sem 259, Comandos (Pedra Fundamental + Acácia) volta a aparecer antes de AMO
    expect(afterRollback.items.map((i: any) => i.name)).toEqual([
      'Comandos',
      'AMO Clínica Veterinária',
    ]);

    // Reaplica 259 de forma idempotente
    await db.exec(readMigration('259_smart_search_stage2a.sql'));
    await db.exec(readMigration('259_smart_search_stage2a.sql'));
    const afterReapply = await runSearch({ q: 'AMO' });
    expect(afterReapply.items.map((i: any) => i.name)).toEqual([
      'AMO Clínica Veterinária',
      'Comandos',
    ]);
  });

  it('supports combined filters (q + city) and executes EXPLAIN ANALYZE cleanly', async () => {
    const filtered = await runSearch({ q: 'Inventário', city: 'Feira de Santana' });
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].name).toBe('Marcos Augusto Advocacia');

    const emptyCity = await runSearch({ q: 'Inventário', city: 'Salvador' });
    expect(emptyCity.total).toBe(0);

    const explainRes = await db.query<{ 'QUERY PLAN': string }>(
      `EXPLAIN ANALYZE SELECT public.public_businesses_search(
        p_host => 'localhost:3000',
        p_query => 'Inventário',
        p_city => 'Feira de Santana',
        p_page => 1,
        p_page_size => 12
      )`,
    );
    const planText = explainRes.rows.map((r) => r['QUERY PLAN']).join('\n');
    expect(planText).toContain('Execution Time');
  });
  it('ranks an exact public name over description and respects an explicit sort', async () => {
    await db.exec('BEGIN');
    await db.query("UPDATE public.businesses SET description = 'Douglas Ramos' WHERE id = $1", [BIZ_AMO_ID]);
    try {
      const byName = await runSearch({ q: 'Douglas Ramos', pageSize: 1 });
      expect(byName.total).toBe(2);
      expect(byName.items[0].id).toBe(BIZ_COMANDOS_ID);
      expect((await runSearch({ q: 'Ir. Douglas' })).items.map((item: any) => item.id)).toEqual([BIZ_COMANDOS_ID]);
      expect((await runSearch({ q: 'Douglas Ramos', sort: 'name' })).items[0].id).toBe(BIZ_AMO_ID);
      expect((await runSearch({ q: 'Douglas Ramos', page: 10 })).items).toEqual([]);
    } finally {
      await db.exec('ROLLBACK');
    }
  });

  it('excludes ambiguous and cross-tenant names and services from anonymous search', async () => {
    await db.exec('BEGIN');
    try {
      await db.query('INSERT INTO public.business_responsibles (tenant_id, business_id, name) VALUES ($1, $2, $3), ($4, $5, $6)',
        [TENANT_ID, BIZ_COMANDOS_ID, 'Nome Adicional Reservado', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', BIZ_AMO_ID, 'Refer\u00eancia de Outro Tenant']);
      await db.query('INSERT INTO public.business_services (tenant_id, business_id, name, is_active) VALUES ($1, $2, $3, true)',
        ['aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', BIZ_AMO_ID, 'Oficina de Outro Tenant']);
      await db.exec('SET LOCAL ROLE anon');
      for (const q of ['Nome Adicional Reservado', 'Refer\u00eancia de Outro Tenant', 'Oficina de Outro Tenant']) {
        expect((await runSearch({ q })).items).toEqual([]);
      }
      const publicItem = (await runSearch({ q: 'AMO' })).items[0];
      expect(publicItem).not.toHaveProperty('relevance_score');
      expect(publicItem).not.toHaveProperty('matched_by_sql');
      expect(publicItem).not.toHaveProperty('sql_rank');
    } finally {
      await db.exec('ROLLBACK');
    }
  });

  const up = () => readMigration('259_smart_search_stage2a.sql');
  const down = () => readMigration('../rollbacks/directory/259_rollback.sql');
  const rpc = async () => (await db.query<{ body: string; meta: string; definition: string }>(
    "SELECT prosrc AS body, (to_jsonb(p) - 'prosrc')::text AS meta, pg_get_functiondef(p.oid) AS definition FROM pg_proc p WHERE p.proname = 'public_businesses_search'",
  )).rows[0]!;

  it('rolls back only its own RPC and leaves an incompatible homonymous index intact', async () => {
    const applied = await rpc();
    await db.exec('CREATE INDEX idx_business_services_active_biz ON public.business_services (name)');
    const index = "SELECT indexdef FROM pg_indexes WHERE indexname = 'idx_business_services_active_biz'";
    const before = (await db.query(index)).rows;
    await db.exec(down());
    await db.exec(down());
    await db.exec(up());
    await db.exec(up());
    expect(await rpc()).toEqual(applied);
    expect((await db.query(index)).rows).toEqual(before);
  });

  it('rejects partial SQL and preserves later changes during rollback', async () => {
    const applied = await rpc();
    try {
      const partial = applied.definition.replace(
        "CASE WHEN v_search IS NOT NULL AND v_sort = 'relevance' THEN relevance_score END ASC,",
        '',
      );
      expect(partial).not.toBe(applied.definition);
      await db.exec(partial);
      const before = await rpc();
      await expect(db.exec(up())).rejects.toThrow(/incompat\u00edvel/);
      await expect(db.exec(down())).rejects.toThrow(/incompat\u00edvel/);
      expect(await rpc()).toEqual(before);
    } finally {
      await db.exec(applied.definition);
    }
  });

  it('aborts atomically if the replacement cannot be installed', async () => {
    const before = await rpc();
    const corrupted = down().replace('v_page INTEGER', 'v_page INCOMPATIBLE_TYPE');
    expect(corrupted).not.toBe(down());
    await expect(db.exec(corrupted)).rejects.toThrow();
    expect(await rpc()).toEqual(before);
  });

  it('preserves the view-count response from 258, including after rollback and reaplication', async () => {
    const applied = await rpc();
    await db.exec('BEGIN');
    try {
      await db.exec(down());
      await db.exec(readMigration('152_align_public_business_search_with_publication_status.sql'));
      const base = await rpc();
      await db.exec("CREATE FUNCTION public.get_single_business_canonical_views_count(uuid) RETURNS bigint LANGUAGE sql AS 'SELECT 7::bigint'");
      await db.exec(base.definition
        .replaceAll('b.publication_status,', 'b.publication_status, public.get_single_business_canonical_views_count(b.id) AS views_count,')
        .replaceAll("'is_verified', is_verified,", "'is_verified', is_verified, 'views_count', COALESCE(views_count, 0),"));
      const current = await rpc();
      await db.exec(up());
      expect((await runSearch({ q: 'AMO' })).items[0].views_count).toBe(7);
      expect((await rpc()).meta).toBe(current.meta);
      await db.exec(down());
      expect(await rpc()).toEqual(current);
      await db.exec(up());
      expect((await runSearch({ q: 'AMO' })).items[0].views_count).toBe(7);
    } finally {
      await db.exec('ROLLBACK');
    }
    expect(await rpc()).toEqual(applied);
  });

  it('upgrades the observed legacy 2A RPC and restores its exact body on rollback', async () => {
    const applied = await rpc();
    const observed = down().split('$legacy_stage2a$')[1]!.replace(/\r\n/g, '\n');
    await db.exec('BEGIN');
    try {
      await db.exec("CREATE FUNCTION public.get_single_business_canonical_views_count(uuid) RETURNS bigint LANGUAGE sql AS 'SELECT 7::bigint'");
      const baseline = await db.query<{ checksum: string }>('SELECT md5($1::text) AS checksum', [observed]);
      expect(baseline.rows[0]?.checksum).toBe('c3ac43f9f67aa99af37629e889480994');
      await db.exec(applied.definition.replace(applied.body, observed));
      const legacy = await rpc();
      await db.exec(up());
      await db.exec(up());
      expect((await rpc()).meta).toBe(legacy.meta);
      const results = await runSearch({ q: 'Ir. Douglas', pageSize: 1 });
      expect(results.items[0].id).toBe(BIZ_COMANDOS_ID);
      expect(results.items[0].views_count).toBe(7);
      await db.exec(down());
      await db.exec(down());
      expect(await rpc()).toEqual(legacy);
      await db.exec(up());
      expect((await runSearch({ q: 'Ir. Douglas' })).items[0].id).toBe(BIZ_COMANDOS_ID);
    } finally {
      await db.exec('ROLLBACK');
    }
    expect(await rpc()).toEqual(applied);
  });

});
