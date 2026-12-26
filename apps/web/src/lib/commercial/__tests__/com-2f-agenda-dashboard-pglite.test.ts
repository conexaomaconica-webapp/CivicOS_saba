import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const MIG_287 = path.join(REPO_ROOT, 'supabase/migrations/287_com_agenda_alerts_jobs.sql');
const ROLLBACK_287 = path.join(REPO_ROOT, 'supabase/migrations/rollbacks/287_com_agenda_alerts_jobs.rollback.sql');

async function bootstrapBase(db: PGlite) {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_territories (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_protection_policies (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_leads (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL,
      UNIQUE (tenant_id, id)
    );
    CREATE TABLE IF NOT EXISTS public.commercial_lead_activities (id UUID PRIMARY KEY);
  `);
}

describe('COM-2F · PostgreSQL (PGlite): Migration 287, Agenda, Alertas Idempotentes, Jobs e Rollback', () => {
  it('aplica migration 287, garante idempotência de alertas, registra job run e executa rollback/reapply', async () => {
    const db = new PGlite();
    await bootstrapBase(db);

    const upSql = fs.readFileSync(MIG_287, 'utf8');
    const downSql = fs.readFileSync(ROLLBACK_287, 'utf8');
    await db.exec(upSql);

    const tenantId = '11111111-1111-1111-1111-111111111111';
    const leadId = '22222222-2222-2222-2222-222222222222';
    const userA = '33333333-3333-3333-3333-333333333333';

    await db.exec(`
      INSERT INTO auth.users (id) VALUES ('${userA}');
      INSERT INTO public.commercial_leads (id, tenant_id) VALUES ('${leadId}', '${tenantId}');
      INSERT INTO public.commercial_agenda_items (
        tenant_id, lead_id, assigned_user_id, created_by, item_type, title, scheduled_at
      ) VALUES (
        '${tenantId}', '${leadId}', '${userA}', '${userA}', 'planned_visit', 'Visita comercial', '2026-12-27T14:00:00Z'
      );
      INSERT INTO public.commercial_alert_events (
        tenant_id, recipient_user_id, lead_id, alert_type, title, message, idempotency_key
      ) VALUES (
        '${tenantId}', '${userA}', '${leadId}', 'protection_expiring_5d', 'Proteção vence em 5 dias', 'Atenção ao prazo', 'protection_expiring_5d:${leadId}:2026-12-26'
      );
      INSERT INTO public.commercial_job_runs (
        tenant_id, job_name, status, processed_count
      ) VALUES (
        '${tenantId}', 'expire_commercial_lead_protections', 'succeeded', 2
      );
    `);

    // Alerta duplicado deve ser bloqueado pelo índice único
    await expect(
      db.exec(`
        INSERT INTO public.commercial_alert_events (
          tenant_id, recipient_user_id, lead_id, alert_type, title, message, idempotency_key
        ) VALUES (
          '${tenantId}', '${userA}', '${leadId}', 'protection_expiring_5d', 'Duplicado', 'Msg', 'protection_expiring_5d:${leadId}:2026-12-26'
        );
      `)
    ).rejects.toThrow();

    await db.exec(downSql);
    await db.exec(upSql);

    await db.close();
  }, 30000);
});

