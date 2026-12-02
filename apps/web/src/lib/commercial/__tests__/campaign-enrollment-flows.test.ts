import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import {
  isCampaignWindowOpen,
  listActiveGeneralCampaigns,
  validateGeneralCampaignForChannel,
} from '../campaign-availability-service';
import { formatPrazoVigenciaExtenso, formatVigencia } from '@/lib/contracts/contract-template-renderer';
import {
  buildOnboardingEntryUrl,
  decodeScopedCampaignCookie,
  encodeScopedCampaignCookie,
} from '@/lib/billing/advertise-landing';

function readMigration(name: string) {
  return fs.readFileSync(path.resolve(process.cwd(), '../../supabase/migrations', name), 'utf8')
    .replace(/NOTIFY pgrst,\s*'reload schema';/gi, '');
}

const TENANT_A = '00000000-0000-0000-0000-0000000000a1';
const TENANT_B = '00000000-0000-0000-0000-0000000000b2';
const ADMIN_ID = '00000000-0000-0000-0000-000000000099';
const OWNER_1 = '00000000-0000-0000-0000-000000000011';
const OWNER_2 = '00000000-0000-0000-0000-000000000012';
const BIZ_PUBLIC = '00000000-0000-0000-0000-000000000101';
const BIZ_INVITE = '00000000-0000-0000-0000-000000000102';
const BIZ_ADMIN = '00000000-0000-0000-0000-000000000103';
const BIZ_EXTRA = '00000000-0000-0000-0000-000000000104';

function makePgliteSupabaseAdapter(db: PGlite) {
  return {
    from(table: string) {
      const filters: Array<{ col: string; op: string; val: any }> = [];
      let orderCol: string | null = null;
      let orderAsc = true;
      let lim: number | null = null;

      const execSelect = async () => {
        const params: any[] = [];
        const clauses: string[] = [];
        for (const f of filters) {
          if (f.op === 'eq') {
            params.push(f.val);
            clauses.push(`${f.col} = $${params.length}`);
          } else if (f.op === 'neq') {
            params.push(f.val);
            clauses.push(`${f.col} <> $${params.length}`);
          } else if (f.op === 'in') {
            params.push(f.val);
            clauses.push(`${f.col} = ANY($${params.length})`);
          }
        }
        const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const order = orderCol ? `ORDER BY ${orderCol} ${orderAsc ? 'ASC' : 'DESC'}` : '';
        const limitSql = lim ? `LIMIT ${lim}` : '';
        const res = await db.query(`SELECT * FROM public.${table} ${where} ${order} ${limitSql}`, params);
        return res.rows;
      };

      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => { filters.push({ col, op: 'eq', val }); return chain; },
        neq: (col: string, val: any) => { filters.push({ col, op: 'neq', val }); return chain; },
        in: (col: string, val: any[]) => { filters.push({ col, op: 'in', val }); return chain; },
        order: (col: string, opts?: { ascending?: boolean }) => { orderCol = col; orderAsc = opts?.ascending !== false; return chain; },
        limit: (n: number) => { lim = n; return chain; },
        maybeSingle: async () => {
          const rows = await execSelect();
          return { data: rows[0] ?? null, error: null };
        },
        then: (resolve: any, reject: any) =>
          execSelect().then((rows) => resolve({ data: rows, error: null }), reject),
      };
      return chain;
    },
    async rpc(fn: string, params: Record<string, any>) {
      try {
        if (fn === 'finalize_general_campaign_signup') {
          const res = await db.query<any>(
            `SELECT public.finalize_general_campaign_signup($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::text,$6::text,$7::text) AS id`,
            [
              params.p_tenant_id,
              params.p_business_id,
              params.p_campaign_id,
              params.p_actor_id,
              params.p_condition,
              params.p_expected_visibility ?? null,
              params.p_notes ?? null,
            ],
          );
          return { data: res.rows[0]?.id ?? null, error: null };
        }
        return { data: null, error: { message: `Unknown RPC ${fn}` } };
      } catch (err: any) {
        return { data: null, error: { message: err?.message || 'RPC_ERROR' } };
      }
    },
  };
}

async function setupDatabase() {
  const db = new PGlite();
  await db.exec(`
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE auth.users (id UUID PRIMARY KEY, email TEXT);
    INSERT INTO auth.users (id, email) VALUES
      ('${ADMIN_ID}', 'admin@test.com'),
      ('${OWNER_1}', 'owner1@test.com'),
      ('${OWNER_2}', 'owner2@test.com');

    CREATE TABLE public.tenants (id UUID PRIMARY KEY, slug TEXT NOT NULL);
    INSERT INTO public.tenants (id, slug) VALUES ('${TENANT_A}', 'principal'), ('${TENANT_B}', 'outro');

    CREATE TABLE public.commercial_leads (id UUID PRIMARY KEY DEFAULT gen_random_uuid());
    CREATE TABLE public.businesses (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL REFERENCES public.tenants(id),
      owner_id UUID REFERENCES auth.users(id),
      name TEXT NOT NULL,
      cnpj TEXT,
      plan_tier TEXT NOT NULL DEFAULT 'bronze_draft',
      publication_status TEXT NOT NULL DEFAULT 'draft',
      commercial_status TEXT NOT NULL DEFAULT 'pre_cadastro',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE public.business_recognitions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL,
      recognition_key TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      granted_by UUID,
      justification TEXT
    );
    CREATE TABLE public.business_commercial_terms (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      business_id UUID NOT NULL UNIQUE,
      plan_code TEXT NOT NULL,
      plan_name TEXT NOT NULL,
      billing_cycle TEXT NOT NULL DEFAULT 'annual',
      payment_method TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      installments_count INTEGER NOT NULL DEFAULT 1,
      installment_amount_cents INTEGER NOT NULL,
      is_pedra_fundamental BOOLEAN NOT NULL DEFAULT false,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'conferido',
      conferred_at TIMESTAMPTZ,
      conferred_by UUID
    );
    CREATE TABLE public.business_signup_invites (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      token_hash TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'sent',
      expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '7 days'
    );
    CREATE TABLE public.admin_audit_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      actor_id UUID,
      entity_type TEXT NOT NULL,
      entity_id UUID NOT NULL,
      action TEXT NOT NULL,
      after_value JSONB,
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE OR REPLACE FUNCTION public.has_platform_admin_access() RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT true; $$;
  `);

  await db.exec(readMigration('257_commercial_campaigns_pedra_closure.sql'));
  await db.exec(readMigration('260_pedra_campaign_transactional_signup.sql'));
  await db.exec(readMigration('263_general_campaigns_enrollment.sql'));

  await db.query(
    `INSERT INTO public.businesses (id, tenant_id, owner_id, name, cnpj, plan_tier) VALUES
      ($1, $2, $3, 'Empresa Pública', '11111111000111', 'bronze_draft'),
      ($4, $2, $5, 'Empresa Convite', '22222222000122', 'bronze_draft'),
      ($6, $2, $3, 'Empresa Admin', '33333333000133', 'bronze_draft'),
      ($7, $2, $5, 'Empresa Extra', '44444444000144', 'bronze_draft')`,
    [BIZ_PUBLIC, TENANT_A, OWNER_1, BIZ_INVITE, OWNER_2, BIZ_ADMIN, BIZ_EXTRA],
  );

  return db;
}

describe('Adesão completa a campanhas comerciais nos 3 canais (público, convite, admin)', () => {
  it('homologa exibição por canal, validação de tenant/canal, controle de vagas (idempotência e concorrência) e vigência contratual', async () => {
    const db = await setupDatabase();
    const adapter = makePgliteSupabaseAdapter(db);

    // Criar 3 campanhas: Pública (Compasso, 18 meses, 2 vagas), Privada (Esquadro, 6 meses, 1 vaga), Pausada (Acácia)
    const { rows: [pubCamp] } = await db.query<any>(
      `INSERT INTO public.commercial_campaigns (
        tenant_id, code, name, description, plan_code, status, visibility,
        pay_in_full_cents, installment_total_cents, installments_max, contract_duration_months,
        max_redemptions, redeemed_count, starts_at, ends_at
      ) VALUES (
        $1, 'CAMP_PUBLICA', 'Campanha Pública Compasso', 'Condição especial 18 meses', 'compasso', 'active', 'public',
        65000, 72000, 6, 18, 2, 0, now() - interval '1 day', now() + interval '10 days'
      ) RETURNING id`,
      [TENANT_A],
    );

    const { rows: [privCamp] } = await db.query<any>(
      `INSERT INTO public.commercial_campaigns (
        tenant_id, code, name, description, plan_code, status, visibility,
        pay_in_full_cents, installment_total_cents, installments_max, contract_duration_months,
        max_redemptions, redeemed_count, starts_at, ends_at
      ) VALUES (
        $1, 'CAMP_PRIVADA', 'Campanha Convite VIP', 'Somente por convite', 'esquadro', 'active', 'private_link',
        45000, 48000, 4, 6, 1, 0, now() - interval '1 day', now() + interval '10 days'
      ) RETURNING id`,
      [TENANT_A],
    );

    const { rows: [pausedCamp] } = await db.query<any>(
      `INSERT INTO public.commercial_campaigns (
        tenant_id, code, name, plan_code, status, visibility,
        pay_in_full_cents, installment_total_cents, installments_max, contract_duration_months,
        max_redemptions, redeemed_count, starts_at, ends_at
      ) VALUES (
        $1, 'CAMP_PAUSADA', 'Campanha Pausada', 'acacia', 'paused', 'public',
        80000, 90000, 5, 12, 5, 0, now() - interval '1 day', now() + interval '10 days'
      ) RETURNING id`,
      [TENANT_A],
    );

    // 1. Canal /anunciar mostra apenas públicas vigentes e com vagas (nunca privada, nunca pausada)
    const publicList = await listActiveGeneralCampaigns(adapter, TENANT_A, { visibility: 'public' });
    expect(publicList.map((c) => c.id)).toEqual([pubCamp.id]);

    // Canal admin mostra todas vigentes e com vagas (pública e privada, nunca pausada)
    const adminList = await listActiveGeneralCampaigns(adapter, TENANT_A);
    expect(adminList.map((c) => c.id).sort()).toEqual([pubCamp.id, privCamp.id].sort());

    // Isolamento multi-tenant
    const wrongTenantCheck = await validateGeneralCampaignForChannel(adapter, {
      tenantId: TENANT_B,
      campaignId: pubCamp.id,
      expectedVisibility: 'public',
    });
    expect(wrongTenantCheck.allowed).toBe(false);

    // Campanha privada não passa como pública
    const wrongChannelCheck = await validateGeneralCampaignForChannel(adapter, {
      tenantId: TENANT_A,
      campaignId: privCamp.id,
      expectedVisibility: 'public',
    });
    expect(wrongChannelCheck.allowed).toBe(false);

    // 2. Fluxo Público (/anunciar): URL, cookie escopado por tenant e adesão transacional
    const entryUrl = buildOnboardingEntryUrl('prata', { utm_source: 'instagram' }, pubCamp.id);
    expect(entryUrl).toContain(`plan=compasso`);
    expect(entryUrl).toContain(`campaign=${pubCamp.id}`);
    const cookieVal = encodeScopedCampaignCookie(TENANT_A, pubCamp.id);
    expect(decodeScopedCampaignCookie(cookieVal, TENANT_A)).toBe(pubCamp.id);
    expect(decodeScopedCampaignCookie(cookieVal, TENANT_B)).toBeNull();

    // Adesão pública parcelada (6x, R$ 720,00, 18 meses) + tentativa repetida idempotente
    const [firstPublic, repeatPublic] = await Promise.all([
      adapter.rpc('finalize_general_campaign_signup', {
        p_tenant_id: TENANT_A,
        p_business_id: BIZ_PUBLIC,
        p_campaign_id: pubCamp.id,
        p_actor_id: OWNER_1,
        p_condition: 'parcelado',
        p_expected_visibility: 'public',
      }),
      adapter.rpc('finalize_general_campaign_signup', {
        p_tenant_id: TENANT_A,
        p_business_id: BIZ_PUBLIC,
        p_campaign_id: pubCamp.id,
        p_actor_id: OWNER_1,
        p_condition: 'parcelado',
        p_expected_visibility: 'public',
      }),
    ]);
    expect(firstPublic.error).toBeNull();
    expect(repeatPublic.error).toBeNull();

    const { rows: [pubAfter] } = await db.query<any>(`SELECT redeemed_count FROM public.commercial_campaigns WHERE id = $1`, [pubCamp.id]);
    expect(pubAfter.redeemed_count).toBe(1); // Contou uma única vez!

    const { rows: [pubTerms] } = await db.query<any>(`SELECT * FROM public.business_commercial_terms WHERE business_id = $1`, [BIZ_PUBLIC]);
    expect(pubTerms.amount_cents).toBe(72000);
    expect(pubTerms.installments_count).toBe(6);
    expect(pubTerms.contract_duration_months).toBe(18);
    expect(pubTerms.campaign_id).toBe(pubCamp.id);
    expect(pubTerms.is_pedra_fundamental).toBe(false);
    expect(formatVigencia(pubTerms.contract_duration_months)).toBe('18 meses');
    expect(formatPrazoVigenciaExtenso(pubTerms.contract_duration_months)).toContain('18');

    // 3. Fluxo Convite Privado: 1 vaga, 2 empresas concorrentes -> só 1 consegue, a segunda é bloqueada por capacidade!
    const [invRes1, invRes2] = await Promise.all([
      adapter.rpc('finalize_general_campaign_signup', {
        p_tenant_id: TENANT_A,
        p_business_id: BIZ_INVITE,
        p_campaign_id: privCamp.id,
        p_actor_id: ADMIN_ID,
        p_condition: 'avista',
        p_expected_visibility: 'private_link',
      }),
      adapter.rpc('finalize_general_campaign_signup', {
        p_tenant_id: TENANT_A,
        p_business_id: BIZ_EXTRA,
        p_campaign_id: privCamp.id,
        p_actor_id: ADMIN_ID,
        p_condition: 'avista',
        p_expected_visibility: 'private_link',
      }),
    ]);
    const successes = [invRes1, invRes2].filter((r) => !r.error);
    const failures = [invRes1, invRes2].filter((r) => r.error);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0]?.error?.message).toContain('CAMPAIGN_CAPACITY_REACHED');

    const { rows: [privAfter] } = await db.query<any>(`SELECT redeemed_count, max_redemptions FROM public.commercial_campaigns WHERE id = $1`, [privCamp.id]);
    expect(privAfter.redeemed_count).toBe(1);
    expect(isCampaignWindowOpen({
      status: 'active',
      startsAt: new Date(Date.now() - 1000).toISOString(),
      endsAt: new Date(Date.now() + 10000).toISOString(),
      maxRedemptions: privAfter.max_redemptions,
      redeemedCount: privAfter.redeemed_count,
    })).toBe(false);

    // 4. Fluxo Admin (/admin/empresas/nova): adere à segunda vaga da campanha pública à vista (R$ 650,00, 1x, 18 meses)
    const adminEnroll = await adapter.rpc('finalize_general_campaign_signup', {
      p_tenant_id: TENANT_A,
      p_business_id: BIZ_ADMIN,
      p_campaign_id: pubCamp.id,
      p_actor_id: ADMIN_ID,
      p_condition: 'avista',
      p_notes: 'Fechamento administrativo',
    });
    expect(adminEnroll.error).toBeNull();
    const { rows: [adminTerms] } = await db.query<any>(`SELECT * FROM public.business_commercial_terms WHERE business_id = $1`, [BIZ_ADMIN]);
    expect(adminTerms.amount_cents).toBe(65000);
    expect(adminTerms.installments_count).toBe(1);
    expect(adminTerms.contract_duration_months).toBe(18);
    expect(adminTerms.is_pedra_fundamental).toBe(false);

    // Nenhuma campanha geral concedeu reconhecimento Pedra Fundamental
    const { rows: recs } = await db.query(`SELECT * FROM public.business_recognitions`);
    expect(recs).toHaveLength(0);

    // 5. Campanha pausada impede novas adesões
    const pausedAttempt = await adapter.rpc('finalize_general_campaign_signup', {
      p_tenant_id: TENANT_A,
      p_business_id: BIZ_EXTRA,
      p_campaign_id: pausedCamp.id,
      p_actor_id: ADMIN_ID,
      p_condition: 'avista',
    });
    expect(pausedAttempt.error?.message).toContain('CAMPAIGN_PAUSED');
  });
});
