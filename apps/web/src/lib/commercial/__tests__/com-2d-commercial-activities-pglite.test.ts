import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const MIG_285 = path.join(REPO_ROOT, 'supabase/migrations/285_com_commercial_activities.sql');
const ROLLBACK_285 = path.join(REPO_ROOT, 'supabase/migrations/rollbacks/285_com_commercial_activities.rollback.sql');

async function bootstrapMinimalBase(db: PGlite) {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_territories (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_representatives (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_leads (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL,
      UNIQUE (tenant_id, id)
    );
    CREATE TABLE IF NOT EXISTS public.commercial_lead_activities (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      lead_id UUID NOT NULL,
      activity_type TEXT NOT NULL CHECK (activity_type IN (
        'contact', 'meeting', 'proposal_sent', 'follow_up', 'qualification', 'status_change', 'note'
      )),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      FOREIGN KEY (tenant_id, lead_id) REFERENCES public.commercial_leads (tenant_id, id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS public.commercial_import_rows (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      historical_visit_status TEXT NOT NULL DEFAULT 'none'
        CHECK (historical_visit_status IN ('none', 'pending_validation'))
    );
  `);
}

describe('COM-2D · PostgreSQL (PGlite) Migration 285, Rollback, Idempotência e Integridade', () => {
  it('aplica migration 285, executa rollback limpo e reaplica com sucesso', async () => {
    const db = new PGlite();
    await bootstrapMinimalBase(db);

    const upSql = fs.readFileSync(MIG_285, 'utf8');
    const downSql = fs.readFileSync(ROLLBACK_285, 'utf8');

    await db.exec(upSql);

    // Inserir atividade COM-2D + validar idempotência
    const tenantId = '11111111-1111-1111-1111-111111111111';
    const leadId = '22222222-2222-2222-2222-222222222222';
    const actorId = '33333333-3333-3333-3333-333333333333';
    const partnerId = '44444444-4444-4444-4444-444444444444';

    await db.exec(`
      INSERT INTO auth.users (id) VALUES ('${actorId}'), ('${partnerId}');
      INSERT INTO public.commercial_leads (id, tenant_id) VALUES ('${leadId}', '${tenantId}');
      INSERT INTO public.commercial_lead_activities (
        tenant_id, lead_id, activity_type, actor_user_id, responsible_user_id,
        outcome, is_qualified_contact, source_origin, idempotency_key, note
      ) VALUES (
        '${tenantId}', '${leadId}', 'in_person_visit', '${actorId}', '${partnerId}',
        'qualified_interest', true, 'partner_on_behalf', 'idem-visit-1', 'Visita D05'
      );
    `);

    // Duplicidade de idempotency_key deve ser bloqueada no banco
    await expect(
      db.exec(`
        INSERT INTO public.commercial_lead_activities (
          tenant_id, lead_id, activity_type, actor_user_id, idempotency_key
        ) VALUES (
          '${tenantId}', '${leadId}', 'in_person_visit', '${actorId}', 'idem-visit-1'
        );
      `)
    ).rejects.toThrow();

    // Exclusão silenciosa deve ser bloqueada pelo trigger trg_commercial_lead_activities_no_delete
    await expect(
      db.exec(`DELETE FROM public.commercial_lead_activities WHERE tenant_id = '${tenantId}';`)
    ).rejects.toThrow(/ACTIVITY_DELETE_FORBIDDEN/);

    // Validação de visita histórica em commercial_import_rows
    await db.exec(`
      INSERT INTO public.commercial_import_rows (tenant_id, historical_visit_status)
      VALUES ('${tenantId}', 'validated'), ('${tenantId}', 'rejected');
    `);

    // Rollback + reaplicação
    await db.exec(downSql);
    await db.exec(upSql);

    await db.close();
  }, 30000);
});

