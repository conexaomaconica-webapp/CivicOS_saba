import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { computeCommercialDashboardMetrics } from '../agenda-dashboard-domain';
import { evaluateActivityForProtection } from '../protection-domain';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const MIG_286 = path.join(REPO_ROOT, 'supabase/migrations/286_com_commercial_protection.sql');
const MIG_287 = path.join(REPO_ROOT, 'supabase/migrations/287_com_agenda_alerts_jobs.sql');
const MIG_288 = path.join(REPO_ROOT, 'supabase/migrations/288_com_mvp_01_rls_grants_hardening.sql');
const ROLLBACK_288 = path.join(REPO_ROOT, 'supabase/migrations/rollbacks/288_com_mvp_01_rls_grants_hardening.rollback.sql');

async function bootstrapIntegratedBase(db: PGlite) {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);
    CREATE OR REPLACE FUNCTION auth.uid() RETURNS UUID LANGUAGE SQL AS $$ SELECT NULL::uuid $$;
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role; END IF;
    END $$;
    CREATE TABLE IF NOT EXISTS public.commercial_territories (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_representatives (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_leads (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL,
      representative_id UUID,
      status TEXT NOT NULL DEFAULT 'new',
      company_name TEXT,
      UNIQUE (tenant_id, id)
    );
    CREATE TABLE IF NOT EXISTS public.commercial_lead_activities (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      lead_id UUID NOT NULL,
      activity_type TEXT NOT NULL,
      actor_user_id UUID,
      responsible_user_id UUID,
      outcome TEXT,
      is_qualified_contact BOOLEAN NOT NULL DEFAULT false,
      source_origin TEXT NOT NULL DEFAULT 'manual',
      note TEXT
    );
  `);
}

describe('COM-MVP-01 · Homologação Integrada Ponta a Ponta (3 Sócios + Hardening 288)', () => {
  it('executa fluxo ponta a ponta (reserva -> visita -> proteção -> renovação -> expiração -> retomada -> dashboard/alertas) e valida RLS 288', async () => {
    const db = new PGlite();
    await bootstrapIntegratedBase(db);

    await db.exec(fs.readFileSync(MIG_286, 'utf8'));
    await db.exec(fs.readFileSync(MIG_287, 'utf8'));
    await db.exec(fs.readFileSync(MIG_288, 'utf8'));

    // Validar que todas as 6 tabelas de 286/287 têm RLS habilitado
    const rlsCheck = await db.query<{ relname: string; relrowsecurity: boolean }>(
      `SELECT relname, relrowsecurity FROM pg_class
        WHERE relname IN (
          'commercial_protection_policies','commercial_protection_events','commercial_protection_extensions',
          'commercial_agenda_items','commercial_alert_events','commercial_job_runs'
        )
        ORDER BY relname`
    );
    expect(rlsCheck.rows.length).toBe(6);
    expect(rlsCheck.rows.every((r) => r.relrowsecurity === true)).toBe(true);

    const tenantId = '11111111-1111-1111-1111-111111111111';
    const partner1 = '10000000-0000-0000-0000-000000000001';
    const partner2 = '10000000-0000-0000-0000-000000000002';
    const partner3 = '10000000-0000-0000-0000-000000000003';
    const rep1 = '20000000-0000-0000-0000-000000000001';
    const rep3 = '20000000-0000-0000-0000-000000000003';
    const leadId = '30000000-0000-0000-0000-000000000001';
    const actQual = '40000000-0000-0000-0000-000000000001';
    const actRenew = '40000000-0000-0000-0000-000000000002';

    await db.exec(`
      INSERT INTO auth.users (id) VALUES ('${partner1}'), ('${partner2}'), ('${partner3}');
      INSERT INTO public.commercial_representatives (id) VALUES ('${rep1}'), ('${rep3}');
      INSERT INTO public.commercial_leads (id, tenant_id, company_name) VALUES ('${leadId}', '${tenantId}', 'Ótica Modelo');
    `);

    // 1. Reserva de 7 dias pelo Sócio 1
    const res1 = await db.query<{ new_state: string }>(
      `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'Reserva visita','e2e-res-1','2026-12-26T12:00:00Z')`,
      [tenantId, leadId, partner1, rep1]
    );
    expect(res1.rows[0]?.new_state).toBe('reserved_visit');

    // 2. Atividade sem evolução não elegível para proteção
    expect(
      evaluateActivityForProtection({
        activityType: 'phone_call',
        outcome: 'no_answer',
        isQualifiedContact: false,
        isEffectiveProspecting: false,
        note: 'Ligação não atendida',
        occurredAt: '2026-12-27T12:00:00Z',
        now: new Date('2026-12-27T13:00:00Z'),
      }).eligible
    ).toBe(false);

    // 3. Visita qualificada registrada pelo Sócio 2 em nome do Sócio 1 (D05) -> proteção 30d
    await db.exec(`
      INSERT INTO public.commercial_lead_activities (
        id, tenant_id, lead_id, activity_type, actor_user_id, responsible_user_id,
        outcome, is_qualified_contact, source_origin, note
      ) VALUES (
        '${actQual}', '${tenantId}', '${leadId}', 'in_person_visit', '${partner2}', '${partner1}',
        'qualified_interest', true, 'partner_on_behalf', 'Visita presencial qualificada com sócio-proprietário.'
      );
    `);

    const prot = await db.query<{ new_state: string }>(
      `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'protect_qualified',$4,NULL,$5,30,NULL,'Proteção 30d','e2e-prot-1','2026-12-27T14:00:00Z')`,
      [tenantId, leadId, partner2, rep1, actQual]
    );
    expect(prot.rows[0]?.new_state).toBe('protected_qualified');

    // 4. Renovação por evolução válida (+30d a partir da evolução)
    await db.exec(`
      INSERT INTO public.commercial_lead_activities (
        id, tenant_id, lead_id, activity_type, actor_user_id, responsible_user_id,
        outcome, is_qualified_contact, source_origin, note
      ) VALUES (
        '${actRenew}', '${tenantId}', '${leadId}', 'proposal_sent', '${partner1}', '${partner1}',
        'proposal_requested', true, 'manual', 'Proposta comercial entregue e em análise pela diretoria.'
      );
    `);
    const ren = await db.query<{ new_state: string }>(
      `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'renew_evolution',$4,NULL,$5,30,NULL,'Renovação proposta','e2e-ren-1','2027-01-10T14:00:00Z')`,
      [tenantId, leadId, partner1, rep1, actRenew]
    );
    expect(ren.rows[0]?.new_state).toBe('protected_qualified');

    // 5. Expiração automática após vencimento + retomada pelo Sócio 3 preservando histórico
    const exp = await db.query<{ expire_commercial_lead_protections: number }>(
      `SELECT public.expire_commercial_lead_protections($1, '2027-02-20T14:00:00Z')`,
      [tenantId]
    );
    expect(exp.rows[0]?.expire_commercial_lead_protections).toBe(1);

    const retake = await db.query<{ new_state: string }>(
      `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,NULL,'Sócio 3 assumiu após liberação','e2e-retake-1','2027-02-21T14:00:00Z')`,
      [tenantId, leadId, partner3, rep3]
    );
    expect(retake.rows[0]?.new_state).toBe('reserved_visit');

    // Histórico preservado (2 atividades intactas)
    const actsCount = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM public.commercial_lead_activities WHERE lead_id = $1`,
      [leadId]
    );
    expect(Number(actsCount.rows[0]?.count)).toBe(2);

    // Dashboard reflete produtividade no Sócio 1 (responsible_user_id) e não no Sócio 2 (actor)
    const metrics = computeCommercialDashboardMetrics({
      now: new Date('2027-02-21T15:00:00Z'),
      leads: [
        {
          id: leadId,
          status: 'negotiation',
          representative_id: rep3,
          protection_state: 'reserved_visit',
          protection_expires_at: '2027-02-28T14:00:00Z',
          company_name: 'Ótica Modelo',
        },
      ],
      activities: [
        {
          id: actQual,
          lead_id: leadId,
          activity_type: 'in_person_visit',
          responsible_user_id: partner1,
          is_qualified_contact: true,
          source_origin: 'partner_on_behalf',
        },
        {
          id: actRenew,
          lead_id: leadId,
          activity_type: 'proposal_sent',
          responsible_user_id: partner1,
          is_qualified_contact: true,
          source_origin: 'manual',
        },
      ],
      agendaItems: [],
    });
    expect(metrics.productivityByResponsible[partner1]).toBe(2);
    expect(metrics.productivityByResponsible[partner2]).toBeUndefined();

    // Rollback + Reapply da 288
    await db.exec(fs.readFileSync(ROLLBACK_288, 'utf8'));
    await db.exec(fs.readFileSync(MIG_288, 'utf8'));

    await db.close();
  }, 30000);
});

