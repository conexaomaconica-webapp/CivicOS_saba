import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { importSingleMediaItem } from '@/lib/import/smart-import-media-service';
import { importSingleBenefitItem } from '@/lib/import/smart-import-catalog-service';
import * as serverValidation from '@/lib/import/smart-import-server-validation';
import * as adminService from '@/lib/admin/admin-businesses-service';

describe('IMP-9 — PostgreSQL Real (PGlite): Concorrência, Idempotência, RLS e Integridade', () => {
  let db: PGlite;
  const tenantA = '11111111-1111-1111-1111-111111111111';
  const tenantB = '22222222-2222-2222-2222-222222222222';
  const bizA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const bizB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const superAdminId = '99999999-9999-9999-9999-999999999991';
  const tenantAdminAId = '99999999-9999-9999-9999-999999999992';
  const memberUserId = '99999999-9999-9999-9999-999999999993';

  beforeAll(async () => {
    db = new PGlite();

    // Schema mínimo compatível com as tabelas canônicas + auth.uid() simulado via GUC
    await db.exec(`
      create schema if not exists auth;
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;

      do $$ begin
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then
          create role authenticated;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'anon') then
          create role anon;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then
          create role service_role;
        end if;
      end $$;

      create table public.tenants (id uuid primary key);
      create table public.profiles (id uuid primary key, tenant_id uuid, role text);
      create table public.businesses (id uuid primary key, tenant_id uuid not null, plan_tier text);
      create table public.plans (id uuid primary key default gen_random_uuid(), code text not null);
      create table public.plan_versions (id uuid primary key default gen_random_uuid(), plan_id uuid references public.plans(id));
      create table public.subscriptions (
        id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null,
        business_id uuid not null,
        plan_version_id uuid references public.plan_versions(id),
        status text not null,
        created_at timestamptz not null default now()
      );
      create table public.plan_entitlements (
        id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null,
        plan_code text not null,
        feature_code text not null,
        max_limit integer not null
      );
      create table public.business_media (
        id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null,
        business_id uuid not null,
        media_type text,
        display_order integer,
        url text
      );
      create table public.business_services (
        id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null,
        business_id uuid not null,
        name text not null
      );
      create table public.business_benefits (
        id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null,
        business_id uuid not null,
        title text not null,
        is_active boolean not null default true
      );
      create table public.business_certifications (
        id uuid primary key default gen_random_uuid(),
        tenant_id uuid not null,
        business_id uuid not null,
        url text not null
      );

      create or replace function public.has_platform_admin_access()
      returns boolean language sql stable as $$
        select exists (
          select 1 from public.profiles
          where id = auth.uid()
            and lower(coalesce(role, '')) in ('admin', 'superadmin', 'platform_admin', 'master', 'socio_admin')
        );
      $$;

      insert into public.tenants (id) values ('${tenantA}'), ('${tenantB}');
      insert into public.profiles (id, tenant_id, role) values
        ('${superAdminId}', null, 'superadmin'),
        ('${tenantAdminAId}', '${tenantA}', 'admin'),
        ('${memberUserId}', '${tenantA}', 'member');

      insert into public.businesses (id, tenant_id, plan_tier) values
        ('${bizA}', '${tenantA}', 'ouro'),
        ('${bizB}', '${tenantB}', 'bronze');

      insert into public.plan_entitlements (tenant_id, plan_code, feature_code, max_limit) values
        ('${tenantA}', 'ouro', 'gallery_photos_limit', 2),
        ('${tenantA}', 'ouro', 'services_limit', 1),
        ('${tenantA}', 'ouro', 'benefits_limit', 1),
        ('${tenantA}', 'ouro', 'certifications_limit', 1),
        ('${tenantB}', 'bronze', 'gallery_photos_limit', 1),
        ('${tenantB}', 'bronze', 'benefits_limit', 0);
    `);

    const repoRoot = path.resolve(process.cwd(), '..', '..');
    const sql271 = fs.readFileSync(
      path.join(repoRoot, 'supabase', 'migrations', '271_business_import_jobs.sql'),
      'utf8',
    );
    const sql272 = fs.readFileSync(
      path.join(repoRoot, 'supabase', 'migrations', '272_smart_import_concurrency_idempotency.sql'),
      'utf8',
    );
    const sql273 = fs.readFileSync(
      path.join(repoRoot, 'supabase', 'migrations', '273_fix_smart_import_quota_alignment.sql'),
      'utf8',
    );
    await db.exec(sql271);
    await db.exec(sql272);
    await db.exec(sql273);

    await db.exec(`
      grant usage on schema public to authenticated;
      grant select, insert, update, delete on public.business_import_jobs to authenticated;
      grant select, insert, update, delete on public.business_import_items to authenticated;
      grant select, insert, update, delete on public.business_import_operations to authenticated;
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it('impede ultrapassagem de cota em sessões concorrentes (galeria, serviços, benefícios e certificações)', async () => {
    // 1 item já existente na galeria (limite = 2 -> só resta 1 vaga!)
    await db.query(
      `insert into public.business_media (tenant_id, business_id, media_type, display_order, url) values ($1, $2, 'image', 1, 'https://cdn/g1.jpg')`,
      [tenantA, bizA],
    );

    // Duas sessões disputam simultaneamente a última vaga da galeria
    const galleryRace = await Promise.allSettled([
      db.query(
        `insert into public.business_media (tenant_id, business_id, media_type, display_order, url) values ($1, $2, 'image', 2, 'https://cdn/g2.jpg')`,
        [tenantA, bizA],
      ),
      db.query(
        `insert into public.business_media (tenant_id, business_id, media_type, display_order, url) values ($1, $2, 'image', 3, 'https://cdn/g3.jpg')`,
        [tenantA, bizA],
      ),
    ]);
    expect(galleryRace.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(galleryRace.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // Duas sessões disputam a única vaga de serviço (limite = 1)
    const svcRace = await Promise.allSettled([
      db.query(`insert into public.business_services (tenant_id, business_id, name) values ($1, $2, 'Srv A')`, [tenantA, bizA]),
      db.query(`insert into public.business_services (tenant_id, business_id, name) values ($1, $2, 'Srv B')`, [tenantA, bizA]),
    ]);
    expect(svcRace.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(svcRace.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // Duas sessões disputam a única vaga de benefício (limite = 1)
    const benRace = await Promise.allSettled([
      db.query(`insert into public.business_benefits (tenant_id, business_id, title) values ($1, $2, 'Ben A')`, [tenantA, bizA]),
      db.query(`insert into public.business_benefits (tenant_id, business_id, title) values ($1, $2, 'Ben B')`, [tenantA, bizA]),
    ]);
    expect(benRace.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(benRace.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // Duas sessões disputam a única vaga de certificação (limite = 1)
    const certRace = await Promise.allSettled([
      db.query(`insert into public.business_certifications (tenant_id, business_id, url) values ($1, $2, 'https://cdn/c1.png')`, [tenantA, bizA]),
      db.query(`insert into public.business_certifications (tenant_id, business_id, url) values ($1, $2, 'https://cdn/c2.png')`, [tenantA, bizA]),
    ]);
    expect(certRace.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(certRace.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // Empresa bronze (bizB) é barrada por inelegibilidade ao tentar inserir certificação
    await expect(
      db.query(`insert into public.business_certifications (tenant_id, business_id, url) values ($1, $2, 'https://cdn/c3.png')`, [tenantB, bizB]),
    ).rejects.toThrow(/PLAN_INELIGIBLE/);

    // IMP-9B §4: Benefício em rascunho (is_active = false) é preservado mesmo no Bronze (benefits_limit = 0)
    await expect(
      db.query(`insert into public.business_benefits (tenant_id, business_id, title, is_active) values ($1, $2, 'Rascunho Bronze', false)`, [tenantB, bizB]),
    ).resolves.toBeDefined();

    // IMP-9B §4: Capa (display_order = 0) não consome cota de galeria
    await expect(
      db.query(`insert into public.business_media (tenant_id, business_id, media_type, display_order, url) values ($1, $2, 'image', 0, 'https://cdn/cover.jpg')`, [tenantA, bizA]),
    ).resolves.toBeDefined();

    // IMP-9B §4: UPDATE e DELETE manuais funcionam normalmente mesmo com cota cheia
    await expect(
      db.query(`update public.business_services set name = 'Srv Atualizado' where business_id = $1`, [bizA]),
    ).resolves.toBeDefined();
    await expect(
      db.query(`delete from public.business_media where business_id = $1 and display_order = 0`, [bizA]),
    ).resolves.toBeDefined();
  });

  it('garante unicidade idempotente por (tenant, empresa, chave) e permite reuso do mesmo arquivo em outra categoria', async () => {
    const keyLogo = 'logo:create:sha-abc';
    const keyGallery = 'gallery:create:sha-abc';

    await db.query(
      `insert into public.business_import_operations (tenant_id, business_id, idempotency_key, category, operation_type, content_sha256, status)
       values ($1, $2, $3, 'logo', 'create', 'sha-abc', 'imported')`,
      [tenantA, bizA, keyLogo],
    );

    // Reenvio duplicado da mesma operação -> violação da constraint uq_business_import_ops_key
    await expect(
      db.query(
        `insert into public.business_import_operations (tenant_id, business_id, idempotency_key, category, operation_type, content_sha256, status)
         values ($1, $2, $3, 'logo', 'create', 'sha-abc', 'pending')`,
        [tenantA, bizA, keyLogo],
      ),
    ).rejects.toThrow(/uq_business_import_ops_key|duplicate key/);

    // Mesmo SHA-256 em categoria diferente (galeria) -> permitido!
    await expect(
      db.query(
        `insert into public.business_import_operations (tenant_id, business_id, idempotency_key, category, operation_type, content_sha256, status)
         values ($1, $2, $3, 'gallery', 'create', 'sha-abc', 'imported')`,
        [tenantA, bizA, keyGallery],
      ),
    ).resolves.toBeDefined();
  });

  it('aplica RLS com escopo de tenant: bloqueia admin do Tenant A no Tenant B e bloqueia member', async () => {
    await db.query(
      `insert into public.business_import_jobs (tenant_id, business_id, status) values ($1, $2, 'completed'), ($3, $4, 'completed')`,
      [tenantA, bizA, tenantB, bizB],
    );

    // Admin do Tenant A só vê registros do Tenant A
    await db.exec('begin');
    await db.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${tenantAdminAId}', true);`);
    const adminARows = await db.query<{ tenant_id: string }>(`select tenant_id from public.business_import_jobs`);
    expect(adminARows.rows.every((r) => r.tenant_id === tenantA)).toBe(true);
    await expect(
      db.query(`insert into public.business_import_jobs (tenant_id, business_id, status) values ($1, $2, 'completed')`, [tenantB, bizB]),
    ).rejects.toThrow();
    await db.exec('rollback');

    // Member não vê nenhum registro
    await db.exec('begin');
    await db.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${memberUserId}', true);`);
    const memberRows = await db.query(`select id from public.business_import_jobs`);
    expect(memberRows.rows).toHaveLength(0);
    await db.exec('rollback');

    // Superadmin vê ambos os tenants
    await db.exec('begin');
    await db.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${superAdminId}', true);`);
    const superRows = await db.query(`select tenant_id from public.business_import_jobs`);
    expect(superRows.rows.length).toBeGreaterThanOrEqual(2);
    await db.exec('rollback');
  });

  it('executa rollback não-destrutivo da 272 preservando o histórico em business_import_jobs', async () => {
    const repoRoot = path.resolve(process.cwd(), '..', '..');
    const rollback272 = fs.readFileSync(
      path.join(repoRoot, 'supabase', 'migrations', 'rollbacks', '272_smart_import_concurrency_idempotency.rollback.sql'),
      'utf8',
    );
    await db.exec(rollback272);
    const jobsCount = await db.query<{ count: string }>(`select count(*)::text as count from public.business_import_jobs`);
    expect(Number(jobsCount.rows[0]?.count ?? 0)).toBeGreaterThanOrEqual(2);
  });

  it('executa limpeza compensatória exclusiva do novo objeto Storage em falha de persistência da logo', async () => {
    vi.spyOn(serverValidation, 'verifySmartImportBusinessContext').mockResolvedValueOnce({
      userId: 'u-1',
      businessId: bizA,
      tenantId: tenantA,
      planCode: 'diamante',
      hasLogo: true,
      hasCover: false,
      galleryCount: 0,
      galleryLimit: 10,
      servicesCount: 0,
      servicesLimit: 10,
      benefitsCount: 0,
      benefitsLimit: 5,
      certificationsCount: 0,
      certificationsLimit: 3,
      certificationsAllowed: true,
    });
    vi.spyOn(serverValidation, 'validateUploadedImageOnServer').mockResolvedValueOnce({
      sha256: 'sha-logo-new',
      mimeType: 'image/png',
      sizeBytes: 100,
    });
    const removeSpy = vi.fn(async () => ({ error: null }));
    vi.spyOn(serverValidation, 'getSmartImportAdminClient').mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: { message: 'business_import_operations does not exist' } }),
              }),
            }),
          }),
        }),
      }),
      storage: { from: () => ({ remove: removeSpy }) },
    } as never);

    vi.spyOn(adminService, 'uploadAdminBusinessAssetAction').mockResolvedValueOnce({
      success: true,
      url: 'https://proj.supabase.co/storage/v1/object/public/business-assets/biz/new-logo-temp.png',
    });
    vi.spyOn(adminService, 'manageAdminMediaAction').mockResolvedValueOnce({
      success: false,
      error: 'Erro simulado no banco',
    });

    const fd = new FormData();
    fd.append('businessId', bizA);
    fd.append('category', 'logo');
    fd.append('confirmReplace', 'true');
    fd.append('file', new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' }));

    const res = await importSingleMediaItem(fd);
    expect(res.success).toBe(false);
    expect(res.message).toContain('Objeto temporário removido do Storage');
    expect(removeSpy).toHaveBeenCalledWith(['biz/new-logo-temp.png']);
  });

  it('mantém benefício incompleto em rascunho mesmo quando isActive=true', async () => {
    vi.spyOn(serverValidation, 'verifySmartImportBusinessContext').mockResolvedValueOnce({
      userId: 'u-1',
      businessId: bizA,
      tenantId: tenantA,
      planCode: 'diamante',
      hasLogo: false,
      hasCover: false,
      galleryCount: 0,
      galleryLimit: 10,
      servicesCount: 0,
      servicesLimit: 10,
      benefitsCount: 0,
      benefitsLimit: 5,
      certificationsCount: 0,
      certificationsLimit: 3,
      certificationsAllowed: true,
    });
    vi.spyOn(serverValidation, 'getSmartImportAdminClient').mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: null, error: { message: 'business_import_operations does not exist' } }),
              }),
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              then: (resolve: (v: any) => void) => resolve({ data: [] }),
            }),
          }),
        }),
      }),
    } as never);

    const createSpy = vi.spyOn(adminService, 'manageAdminBenefitAction').mockResolvedValueOnce({
      success: true,
    } as never);

    const fd = new FormData();
    fd.append('businessId', bizA);
    fd.append('title', 'Benefício Curto');
    fd.append('description', 'Curta'); // < 10 chars -> sem regras completas!
    fd.append('discountPercentage', '15');
    fd.append('isActive', 'true');

    const res = await importSingleBenefitItem(fd);
    expect(res.success).toBe(true);
    expect(res.message).toContain('rascunho');
    expect(createSpy).toHaveBeenCalledWith(
      bizA,
      'create',
      expect.objectContaining({ is_active: false }),
    );
  });
});

