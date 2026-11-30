import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';
import {
  getCommercialCampaignByCode,
  isCampaignWindowOpen,
  PEDRA_FUNDAMENTAL_CAMPAIGN_CODE,
  validateCampaignEnrollment,
} from '../campaign-availability-service';
import { getCheckoutMaxInstallments, PEDRA_FUNDAMENTAL_PRICING } from '@/lib/payment/payment-rules-types';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../../../../../supabase/migrations');

function readMigration(filename: string): string {
  return fs.readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
}

function createPgSupabaseAdapter(db: PGlite) {
  return {
    rpc: async (fn: string, params: Record<string, any>) => {
      if (fn === 'consume_commercial_campaign_slot') {
        const res = await db.query(
          `SELECT * FROM public.consume_commercial_campaign_slot(
            p_tenant_id => $1::uuid,
            p_campaign_code => $2::text,
            p_business_id => $3::uuid,
            p_target_document => $4::text,
            p_target_email => $5::text,
            p_exception_id => $6::uuid
          )`,
          [
            params.p_tenant_id,
            params.p_campaign_code,
            params.p_business_id ?? null,
            params.p_target_document ?? null,
            params.p_target_email ?? null,
            params.p_exception_id ?? null,
          ]
        );
        return { data: res.rows, error: null };
      }
      return { data: null, error: { message: 'unknown rpc' } };
    },
    from: (table: string) => {
      const filters: Array<{ col: string; val: any }> = [];
      let orderCol: string | null = null;
      let orderAsc = true;
      let limitVal: number | null = null;
      const builder: any = {
        select: () => builder,
        eq: (col: string, val: any) => {
          filters.push({ col, val });
          return builder;
        },
        order: (col: string, opts?: { ascending?: boolean }) => {
          orderCol = col;
          orderAsc = opts?.ascending !== false;
          return builder;
        },
        limit: (n: number) => {
          limitVal = n;
          return builder;
        },
        maybeSingle: async () => {
          const where = filters.map((f, i) => `${f.col} = $${i + 1}`).join(' AND ');
          const sql = `SELECT * FROM public.${table}${where ? ` WHERE ${where}` : ''} LIMIT 1`;
          const res = await db.query(sql, filters.map((f) => f.val));
          return { data: res.rows[0] ?? null, error: null };
        },
        then: async (resolve: any) => {
          const where = filters.map((f, i) => `${f.col} = $${i + 1}`).join(' AND ');
          const orderSql = orderCol ? ` ORDER BY ${orderCol} ${orderAsc ? 'ASC' : 'DESC'}` : '';
          const limitSql = limitVal ? ` LIMIT ${limitVal}` : '';
          const sql = `SELECT * FROM public.${table}${where ? ` WHERE ${where}` : ''}${orderSql}${limitSql}`;
          const res = await db.query(sql, filters.map((f) => f.val));
          return resolve({ data: res.rows, error: null });
        },
      };
      return builder;
    },
  };
}

describe('Gate 1B — PostgreSQL real (PGlite): Encerramento seguro da Pedra Fundamental', () => {
  let db: PGlite;
  let adapter: ReturnType<typeof createPgSupabaseAdapter>;

  const TENANT_A = '11111111-1111-1111-1111-111111111111';
  const TENANT_B = '22222222-2222-2222-2222-222222222222';
  const ADMIN_ID = '99999999-9999-9999-9999-999999999999';
  const BIZ_PENDING_ID = '33333333-3333-3333-3333-333333333331';

  beforeAll(async () => {
    db = new PGlite();
    adapter = createPgSupabaseAdapter(db);

    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
      INSERT INTO auth.users (id) VALUES ('${ADMIN_ID}');

      CREATE TABLE public.tenants (id uuid PRIMARY KEY);
      INSERT INTO public.tenants (id) VALUES ('${TENANT_A}'), ('${TENANT_B}');

      CREATE TABLE public.businesses (
        id uuid PRIMARY KEY,
        tenant_id uuid NOT NULL REFERENCES public.tenants(id),
        owner_id uuid, cnpj text, publication_status text DEFAULT 'draft',
        commercial_status text DEFAULT 'pre_cadastro', plan_tier text DEFAULT 'acacia'
      );
      INSERT INTO public.businesses (id, tenant_id) VALUES ('${BIZ_PENDING_ID}', '${TENANT_A}');

      CREATE TABLE public.commercial_leads (id uuid PRIMARY KEY, tenant_id uuid);
      CREATE TABLE public.admin_audit_logs (
        tenant_id uuid, actor_id uuid, entity_type text, entity_id uuid, action text,
        after_value jsonb, before_value jsonb, reason text
      );

      CREATE TABLE public.business_recognitions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL,
        recognition_key text NOT NULL,
        is_active boolean NOT NULL DEFAULT true,
        granted_at timestamptz, granted_by uuid, justification text,
        UNIQUE (tenant_id,business_id,recognition_key)
      );
      INSERT INTO public.business_recognitions (tenant_id, business_id, recognition_key, is_active)
      VALUES ('${TENANT_A}', '${BIZ_PENDING_ID}', 'pedra_fundamental', true);

      CREATE TABLE public.business_commercial_terms (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid NOT NULL,
        business_id uuid NOT NULL UNIQUE,
        plan_code text NOT NULL,
        plan_name text NOT NULL,
        billing_cycle text NOT NULL,
        payment_method text NOT NULL,
        amount_cents integer NOT NULL,
        installments_count integer NOT NULL,
        installment_amount_cents integer NOT NULL,
        is_pedra_fundamental boolean NOT NULL DEFAULT false,
        notes text, status text, conferred_at timestamptz, conferred_by uuid
      );
      INSERT INTO public.business_commercial_terms (
        tenant_id, business_id, plan_code, plan_name, billing_cycle,
        payment_method, amount_cents, installments_count, installment_amount_cents, is_pedra_fundamental
      ) VALUES (
        '${TENANT_A}', '${BIZ_PENDING_ID}', 'ouro', 'Plano Acácia (Pedra Fundamental)', 'biennial',
        'parcelado', 130000, 4, 32500, true
      );

      CREATE OR REPLACE FUNCTION public.has_platform_admin_access()
      RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true; $$;
    `);

    await db.exec(readMigration('257_commercial_campaigns_pedra_closure.sql'));
  });

  afterAll(async () => {
    await db.close();
  });

  it('seeds PEDRA_FUNDAMENTAL per tenant with 120000/130000 pricing and 24 months duration', async () => {
    const campA = await getCommercialCampaignByCode(adapter, TENANT_A, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE);
    expect(campA.source).toBe('database');
    expect(campA.status).toBe('active');
    expect(campA.payInFullCents).toBe(PEDRA_FUNDAMENTAL_PRICING.payInFullCents);
    expect(campA.installmentTotalCents).toBe(PEDRA_FUNDAMENTAL_PRICING.installmentTotalCents);
    expect(campA.contractDurationMonths).toBe(24);
    expect(campA.redeemedCount).toBe(1);
    expect(isCampaignWindowOpen(campA)).toBe(true);

    const maxInst = getCheckoutMaxInstallments({
      planCode: 'ouro',
      planName: 'Plano Acácia (Pedra Fundamental)',
      isPedraFundamental: true,
    });
    expect(maxInst).toBe(4);
  });

  it('blocks new enrollments when ended, preserves pending completions, and isolates tenants', async () => {
    await db.query(
      `UPDATE public.commercial_campaigns SET status = 'ended', ended_at = now() WHERE tenant_id = $1 AND code = $2`,
      [TENANT_A, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE]
    );

    // Nova adesão convencional no Tenant A deve ser bloqueada no backend
    const blocked = await validateCampaignEnrollment(adapter, {
      tenantId: TENANT_A,
      targetDocument: '12345678000199',
      targetEmail: 'novo@empresa.com.br',
      consumeSlot: true,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.mode).toBe('blocked');

    // Tenant B permanece isolado (ativo)
    const tenantBCheck = await validateCampaignEnrollment(adapter, {
      tenantId: TENANT_B,
      targetDocument: '98765432000111',
      consumeSlot: false,
    });
    expect(tenantBCheck.allowed).toBe(true);
    expect(tenantBCheck.mode).toBe('active_campaign');

    // Contratação pendente legítima no Tenant A continua permitida
    const pendingAllowed = await validateCampaignEnrollment(adapter, {
      tenantId: TENANT_A,
      businessId: BIZ_PENDING_ID,
      consumeSlot: true,
    });
    expect(pendingAllowed.allowed).toBe(true);
    expect(pendingAllowed.mode).toBe('pending_completion');
  });

  it('rejects invalid exceptions and enforces single-use tenant-isolated exceptions', async () => {
    const campA = await getCommercialCampaignByCode(adapter, TENANT_A, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE);

    // Justificativa curta ou sem alvo viola constraints do banco
    await expect(
      db.query(
        `INSERT INTO public.commercial_campaign_exceptions (tenant_id, campaign_id, justification, authorized_by)
         VALUES ($1, $2, 'curta', $3)`,
        [TENANT_A, campA.id, ADMIN_ID]
      )
    ).rejects.toThrow();

    // Insere exceção válida para documento específico no Tenant A
    const excRes = await db.query<{ id: string }>(
      `INSERT INTO public.commercial_campaign_exceptions (
        tenant_id, campaign_id, target_document, target_email, justification, authorized_by
      ) VALUES ($1, $2, '11222333000144', 'negociacao@cliente.com.br', 'Negociação anterior ao encerramento aprovada pela diretoria.', $3)
      RETURNING id`,
      [TENANT_A, campA.id, ADMIN_ID]
    );
    const excId = excRes.rows[0]!.id;

    // Outro documento não consegue usar a exceção
    const wrongDoc = await validateCampaignEnrollment(adapter, {
      tenantId: TENANT_A,
      targetDocument: '99999999000199',
      consumeSlot: true,
    });
    expect(wrongDoc.allowed).toBe(false);

    // Documento autorizado consegue consumir exatamente 1 vez
    const firstUse = await validateCampaignEnrollment(adapter, {
      tenantId: TENANT_A,
      targetDocument: '11.222.333/0001-44',
      consumeSlot: true,
    });
    expect(firstUse.allowed).toBe(true);
    expect(firstUse.mode).toBe('authorized_exception');
    expect(firstUse.exceptionId).toBe(excId);

    // Segunda tentativa com o mesmo documento já consumido é bloqueada
    const secondUse = await validateCampaignEnrollment(adapter, {
      tenantId: TENANT_A,
      targetDocument: '11222333000144',
      consumeSlot: true,
    });
    expect(secondUse.allowed).toBe(false);
  });

  it('supports rollback and idempotent reapplication without touching business_commercial_terms or recognitions', async () => {
    await expect(db.exec(readMigration('../rollbacks/commercial/257_rollback.sql'))).rejects.toThrow(/Rollback 257 destrutivo bloqueado/);

    const termsAfterRollback = await db.query(`SELECT amount_cents, billing_cycle FROM public.business_commercial_terms WHERE business_id = $1`, [BIZ_PENDING_ID]);
    expect(termsAfterRollback.rows[0]).toEqual({ amount_cents: 130000, billing_cycle: 'biennial' });

    const recAfterRollback = await db.query<{ is_active: boolean }>(
      `SELECT is_active FROM public.business_recognitions WHERE business_id = $1`,
      [BIZ_PENDING_ID]
    );
    expect(recAfterRollback.rows[0]?.is_active).toBe(true);

    // Reaplica 257 duas vezes (idempotência)
    await db.exec(readMigration('257_commercial_campaigns_pedra_closure.sql'));
    await db.exec(readMigration('257_commercial_campaigns_pedra_closure.sql'));
    const campReapplied = await getCommercialCampaignByCode(adapter, TENANT_A, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE);
    expect(campReapplied.source).toBe('database');
    expect(campReapplied.contractDurationMonths).toBe(24);
  });
  describe('Gate 1C — confirmação transacional', () => {
    const BIZ_ONE = '33333333-3333-3333-3333-333333333340';
    const BIZ_TWO = '33333333-3333-3333-3333-333333333341';
    const BIZ_OTHER = '33333333-3333-3333-3333-333333333342';
    const finalize = (id: string, tenant = TENANT_A, method = 'avista_1200') =>
      db.query('SELECT public.finalize_pedra_campaign_signup($1,$2,$3,$4)', [tenant,id,ADMIN_ID,method]);

    beforeAll(async () => {
      await db.exec(readMigration('260_pedra_campaign_transactional_signup.sql'));
      await db.query("UPDATE auth.users SET email='owner@example.test' WHERE id=$1", [ADMIN_ID]);
      await db.query(
        'INSERT INTO public.businesses (id,tenant_id,owner_id,cnpj) VALUES ($1,$4,$6,$7),($2,$4,$6,$8),($3,$5,$6,$9)',
        [BIZ_ONE,BIZ_TWO,BIZ_OTHER,TENANT_A,TENANT_B,ADMIN_ID,'12345678000111','12345678000122','12345678000133'],
      );
      const readiness = () => db.query<{ ready: boolean }>('SELECT public.pedra_campaign_cutover_ready() AS ready');
      const before = await readiness();
      expect(before.rows[0]?.ready).toBe(false);
      await expect(finalize(BIZ_ONE)).rejects.toThrow(/CAMPAIGN_CUTOVER_REQUIRED/);
      await db.exec('SET ROLE service_role');
      try {
        const legacy = await db.query<{ allowed: boolean }>(
          `SELECT allowed FROM public.consume_commercial_campaign_slot($1, $2, NULL, NULL, NULL, NULL)`,
          [TENANT_A, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE],
        );
        expect(typeof legacy.rows[0]?.allowed).toBe('boolean');
      } finally {
        await db.exec('RESET ROLE');
      }
      await db.exec(readMigration('261_pedra_campaign_contract_legacy_access.sql'));
      expect((await readiness()).rows[0]?.ready).toBe(true);
      await db.exec('SET ROLE service_role');
      try {
        await expect(db.query(
          `SELECT public.consume_commercial_campaign_slot($1, $2, NULL, NULL, NULL, NULL)`,
          [TENANT_A, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE],
        )).rejects.toThrow(/permission denied/i);
      } finally {
        await db.exec('RESET ROLE');
      }
    });

    it('exposes the readiness marker after contraction', async () => {
      const result = await db.query<{ ready: boolean }>('SELECT public.pedra_campaign_cutover_ready() AS ready');
      expect(result.rows[0]?.ready).toBe(true);
    });

    it('reconciles a pre-pause payment and callback retries without changing the promotion', async () => {
      await db.exec('BEGIN');
      try {
        await db.exec(`
          ALTER TABLE public.businesses ADD COLUMN updated_at timestamptz;
          CREATE TABLE public.profiles (id uuid,tenant_id uuid);
          CREATE TABLE public.payment_provider_events (
            provider_code text,event_id text,event_type text,payload jsonb,processed boolean,
            created_at timestamptz,processed_at timestamptz,error_log text,PRIMARY KEY (provider_code,event_id)
          );
          CREATE TABLE public.invoices (
            id uuid PRIMARY KEY,tenant_id uuid,business_id uuid,idempotency_key text,
            status text,amount_due numeric,amount_paid numeric,paid_at timestamptz,
            created_at timestamptz DEFAULT now(),updated_at timestamptz
          );
          CREATE TABLE public.payment_attempts (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),invoice_id uuid,business_id uuid,tenant_id uuid,
            provider_code text,provider_charge_id text,amount numeric,status text,payload_received jsonb,
            response_received jsonb,created_at timestamptz DEFAULT now()
          );
        `);
        await db.exec(readMigration('213_fix_reconcile_commercial_payment_webhook_external_reference.sql'));
        await db.query("UPDATE public.commercial_campaigns SET status='active' WHERE tenant_id=$1", [TENANT_A]);
        await finalize(BIZ_ONE, TENANT_A, 'parcelado_4x325');
        const terms = () => db.query('SELECT * FROM public.business_commercial_terms WHERE business_id=$1', [BIZ_ONE]);
        const frozen = (await terms()).rows;
        expect(frozen).toHaveLength(1);
        await db.query("UPDATE public.businesses SET commercial_status='aguardando_pagamento' WHERE id=$1", [BIZ_ONE]);
        await db.query(`INSERT INTO public.invoices (id,tenant_id,business_id,idempotency_key,status,amount_due)
          VALUES ('77777777-7777-7777-7777-777777777777',$1,$2,'onb_fixture','pending',1300)`, [TENANT_A, BIZ_ONE]);
        await db.query("UPDATE public.commercial_campaigns SET status='paused' WHERE tenant_id=$1", [TENANT_A]);
        const before = await getCommercialCampaignByCode(adapter, TENANT_A);
        const callback = async (eventId: string, paymentId: string, reference?: string) => {
          const result = await db.query<{ result: Record<string, unknown> }>(
            'SELECT public.reconcile_commercial_payment_webhook($1,$2,$3,$4,$5) AS result',
            [eventId, 'PAYMENT_RECEIVED', paymentId, 130000, JSON.stringify({ payment: { externalReference: reference } })],
          );
          return result.rows[0]?.result;
        };
        expect(await callback('evt_unknown', 'pay_unknown')).toMatchObject({ success: false });
        const { reconcileCommercialPaymentWebhook } = await import('@/lib/payment/commercial-onboarding-webhook-service');
        const paymentEvent = (id: string) => ({
          id, event: 'PAYMENT_RECEIVED', payment: { id: 'pay_fixture', value: 1300, externalReference: 'onb_fixture' },
        });
        const sqlTransport = {
          async rpc(name: string, params: Record<string, unknown>) {
            expect(name).toBe('reconcile_commercial_payment_webhook');
            const result = await db.query<{ result: Record<string, unknown> }>(
              'SELECT public.reconcile_commercial_payment_webhook($1,$2,$3,$4,$5) AS result',
              [params.p_provider_event_id, params.p_event_type, params.p_asaas_payment_id,
                params.p_amount_cents, JSON.stringify(params.p_raw_payload)],
            );
            return { data: result.rows[0]?.result, error: null };
          },
        };
        const receive = (id: string) => reconcileCommercialPaymentWebhook(paymentEvent(id), id, sqlTransport);
        expect(await receive('evt_fixture')).toMatchObject({
          success: true, reconciled: true, data: { new_status: 'pagamento_confirmado' },
        });
        expect(await receive('evt_fixture')).toMatchObject({ already_processed: true });
        expect(await receive('evt_fixture_retry')).toMatchObject({ success: true, data: { already_confirmed: true } });
        expect((await terms()).rows).toEqual(frozen);
        expect((await db.query('SELECT status,amount_paid FROM public.invoices')).rows)
          .toEqual([{ status: 'paid', amount_paid: '1300' }]);
        expect((await db.query('SELECT provider_charge_id,status FROM public.payment_attempts')).rows)
          .toEqual([{ provider_charge_id: 'pay_fixture', status: 'success' }]);
        expect((await db.query("SELECT entity_id FROM public.admin_audit_logs WHERE action='RECONCILE_COMMERCIAL_PAYMENT_WEBHOOK'")).rows)
          .toHaveLength(1);
        expect((await db.query('SELECT commercial_status,publication_status FROM public.businesses WHERE id=$1', [BIZ_ONE])).rows)
          .toEqual([{ commercial_status: 'pagamento_confirmado', publication_status: 'draft' }]);
        expect(await getCommercialCampaignByCode(adapter, TENANT_A)).toEqual(before);
      } finally {
        await db.exec('ROLLBACK');
      }
    }, 30000);

    it('rejects an active campaign with an undefined start before creating promotional terms', async () => {
      await db.exec('BEGIN');
      try {
        await db.exec('ALTER TABLE public.commercial_campaigns ALTER COLUMN starts_at DROP NOT NULL');
        await db.query(
          "UPDATE public.commercial_campaigns SET status='active', starts_at=NULL WHERE tenant_id=$1",
          [TENANT_A],
        );
        await expect(finalize(BIZ_ONE)).rejects.toThrow(/CAMPAIGN_EXCEPTION_REQUIRED/);
      } finally {
        await db.exec('ROLLBACK');
      }
      expect((await db.query('SELECT id FROM public.business_commercial_terms WHERE business_id=$1', [BIZ_ONE])).rows)
        .toHaveLength(0);
    });

    it('protects exception visibility, RPCs and tenant references', async () => {
      const a = await getCommercialCampaignByCode(adapter,TENANT_A,PEDRA_FUNDAMENTAL_CAMPAIGN_CODE);
      await expect(finalize(BIZ_OTHER)).rejects.toThrow();
      await expect(db.query(
        "INSERT INTO public.commercial_campaign_exceptions (tenant_id,campaign_id,business_id,justification,authorized_by) VALUES ($1,$2,$3,'justificativa valida',$4)",
        [TENANT_A,a.id,BIZ_OTHER,ADMIN_ID],
      )).rejects.toThrow(/INVALID_CAMPAIGN_EXCEPTION_TENANT/);
      for (const role of ['anon','authenticated']) {
        await db.exec('SET ROLE ' + role);
        try {
          await expect(finalize(BIZ_ONE)).rejects.toThrow(/permission denied/i);
          await expect(db.query('SELECT * FROM public.commercial_campaign_exceptions')).rejects.toThrow(/permission denied/i);
        } finally {
          await db.exec('RESET ROLE');
        }
      }
    });

    it('leaves an exception valid after a forced failure after writes and blocks reuse', async () => {
      const a = await getCommercialCampaignByCode(adapter,TENANT_A,PEDRA_FUNDAMENTAL_CAMPAIGN_CODE);
      await db.query("UPDATE public.commercial_campaigns SET status='ended' WHERE id=$1", [a.id]);
      const issue = () => db.query<{id: string}>(
        "INSERT INTO public.commercial_campaign_exceptions (tenant_id,campaign_id,target_document,target_email,justification,authorized_by) VALUES ($1,$2,'12345678000111','owner@example.test','justificativa valida',$3) RETURNING id",
        [TENANT_A,a.id,ADMIN_ID],
      );
      const revoked = (await issue()).rows[0]!.id;
      await db.query("UPDATE public.commercial_campaign_exceptions SET status='revoked',revoked_by=$2 WHERE id=$1",[revoked,ADMIN_ID]);
      await expect(finalize(BIZ_ONE)).rejects.toThrow(/CAMPAIGN_EXCEPTION_REQUIRED/);
      const exception = (await issue()).rows[0]!.id;
      await expect(finalize(BIZ_TWO)).rejects.toThrow(/CAMPAIGN_EXCEPTION_REQUIRED/);
      await expect(finalize(BIZ_ONE,TENANT_A,'1')).rejects.toThrow(/INVALID_CAMPAIGN_CONDITION/);
      await db.exec("ALTER TABLE public.admin_audit_logs ADD CONSTRAINT force_test_failure CHECK (action <> 'FINALIZE_PEDRA_CAMPAIGN_SIGNUP')");
      try {
        await expect(finalize(BIZ_ONE)).rejects.toThrow(/force_test_failure/);
        expect((await db.query('SELECT status FROM public.commercial_campaign_exceptions WHERE id=$1',[exception])).rows).toEqual([{status:'authorized'}]);
        expect((await db.query('SELECT id FROM public.business_commercial_terms WHERE business_id=$1',[BIZ_ONE])).rows).toHaveLength(0);
        expect((await db.query('SELECT id FROM public.business_recognitions WHERE business_id=$1',[BIZ_ONE])).rows).toHaveLength(0);
        expect((await getCommercialCampaignByCode(adapter,TENANT_A,PEDRA_FUNDAMENTAL_CAMPAIGN_CODE)).redeemedCount).toBe(a.redeemedCount);
      } finally {
        await db.exec('ALTER TABLE public.admin_audit_logs DROP CONSTRAINT force_test_failure');
      }
      await finalize(BIZ_ONE,TENANT_A,'parcelado_4x325');
      await finalize(BIZ_ONE); // retries do not change frozen terms or consume twice
      await expect(finalize(BIZ_TWO)).rejects.toThrow(/CAMPAIGN_EXCEPTION_REQUIRED/);
      expect((await db.query('SELECT amount_cents, installments_count FROM public.business_commercial_terms WHERE business_id=$1',[BIZ_ONE])).rows).toEqual([{amount_cents:130000,installments_count:4}]);
      expect((await getCommercialCampaignByCode(adapter,TENANT_A,PEDRA_FUNDAMENTAL_CAMPAIGN_CODE)).redeemedCount).toBe(a.redeemedCount+1);
    });

    it('requires confirmation and audited justification, and preserves pending terms', async () => {
      const a = await getCommercialCampaignByCode(adapter,TENANT_A,PEDRA_FUNDAMENTAL_CAMPAIGN_CODE);
      const change = (expected: string,status: string,confirm: boolean,reason: string) =>
        db.query('SELECT public.set_pedra_campaign_status($1,$2,$3,$4,$5,$6,$7)', [TENANT_A,a.id,ADMIN_ID,expected,status,confirm,reason]);
      const original = (await db.query('SELECT * FROM public.business_commercial_terms WHERE business_id=$1',[BIZ_PENDING_ID])).rows;
      await expect(change('ended','active',false,'motivo de teste')).rejects.toThrow(/CAMPAIGN_CONFIRMATION_REQUIRED/);
      await expect(change('ended','active',true,'curto')).rejects.toThrow(/CAMPAIGN_REOPEN_JUSTIFICATION_REQUIRED/);
      await change('ended','active',true,'motivo de teste');
      await expect(change('active','ended',false,'')).rejects.toThrow(/CAMPAIGN_CONFIRMATION_REQUIRED/);
      await change('active','ended',true,'encerramento de teste');
      expect((await db.query('SELECT * FROM public.business_commercial_terms WHERE business_id=$1',[BIZ_PENDING_ID])).rows).toEqual(original);
      expect((await db.query("SELECT reason FROM public.admin_audit_logs WHERE action='UPDATE_COMMERCIAL_CAMPAIGN_STATUS'")).rows).toHaveLength(2);
    });

    it('enforces the last slot and retains real rows across rollback and reapplication', async () => {
      const a = await getCommercialCampaignByCode(adapter,TENANT_A,PEDRA_FUNDAMENTAL_CAMPAIGN_CODE);
      await db.query("UPDATE public.commercial_campaigns SET status='active',max_redemptions=redeemed_count+1 WHERE id=$1", [a.id]);
      const BIZ_THREE='33333333-3333-3333-3333-333333333343';
      await db.query('INSERT INTO public.businesses (id,tenant_id,owner_id,cnpj) VALUES ($1,$2,$3,$4)',[BIZ_THREE,TENANT_A,ADMIN_ID,'12345678000144']);
      const results = await Promise.allSettled([finalize(BIZ_TWO),finalize(BIZ_THREE)]);
      expect(results.filter((result)=>result.status==='fulfilled')).toHaveLength(1);
      expect((await getCommercialCampaignByCode(adapter,TENANT_A,PEDRA_FUNDAMENTAL_CAMPAIGN_CODE)).redeemedCount).toBe(a.redeemedCount+1);
      const snapshot = () => db.query("SELECT (SELECT jsonb_agg(row_to_json(t) ORDER BY id) FROM public.business_commercial_terms t) terms, (SELECT jsonb_agg(row_to_json(e) ORDER BY id) FROM public.commercial_campaign_exceptions e) exceptions");
      const before = (await snapshot()).rows;
      await db.exec(readMigration('../rollbacks/commercial/260_rollback.sql'));
      await db.exec(readMigration('260_pedra_campaign_transactional_signup.sql'));
      expect((await snapshot()).rows).toEqual(before);
    });
  });

});

