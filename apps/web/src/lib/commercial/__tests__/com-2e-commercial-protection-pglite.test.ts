import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../../../..');
const MIG_286 = path.join(REPO_ROOT, 'supabase/migrations/286_com_commercial_protection.sql');
const ROLLBACK_286 = path.join(REPO_ROOT, 'supabase/migrations/rollbacks/286_com_commercial_protection.rollback.sql');

async function bootstrapBase(db: PGlite) {
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE TABLE IF NOT EXISTS auth.users (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_territories (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_representatives (id UUID PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS public.commercial_leads (
      id UUID PRIMARY KEY,
      tenant_id UUID NOT NULL,
      representative_id UUID,
      UNIQUE (tenant_id, id)
    );
    CREATE TABLE IF NOT EXISTS public.commercial_lead_activities (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id UUID NOT NULL,
      lead_id UUID NOT NULL
    );
  `);
}

describe('COM-2E · PostgreSQL (PGlite): Reserva 7d, Concorrência, Proteção 30d, Expiração e Rollback', () => {
  it('executa ciclo completo com lock transacional, expiração idempotente, bloqueio de autoaprovação e rollback', async () => {
    const db = new PGlite();
    await bootstrapBase(db);

    const upSql = fs.readFileSync(MIG_286, 'utf8');
    const downSql = fs.readFileSync(ROLLBACK_286, 'utf8');
    await db.exec(upSql);

    const tenantId = '11111111-1111-1111-1111-111111111111';
    const leadId = '22222222-2222-2222-2222-222222222222';
    const contractLeadId = '22222222-2222-2222-2222-222222222223';
    const userA = '33333333-3333-3333-3333-333333333333';
    const userB = '44444444-4444-4444-4444-444444444444';
    const repA = '55555555-5555-5555-5555-555555555555';
    const repB = '66666666-6666-6666-6666-666666666666';
    const act1 = '77777777-7777-7777-7777-777777777771';

    await db.exec(`
      INSERT INTO auth.users (id) VALUES ('${userA}'), ('${userB}');
      INSERT INTO public.commercial_representatives (id) VALUES ('${repA}'), ('${repB}');
      INSERT INTO public.commercial_leads (id, tenant_id, protection_state)
      VALUES
        ('${leadId}', '${tenantId}', 'available'),
        ('${contractLeadId}', '${tenantId}', 'unavailable_active_contract');
      INSERT INTO public.commercial_lead_activities (id, tenant_id, lead_id)
      VALUES ('${act1}', '${tenantId}', '${leadId}');
    `);

    // 1. Reserva concorrente: apenas 1 vence
    const [r1, r2] = await Promise.allSettled([
      db.query(
        `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'Reserva A','idem-r1','2026-12-26T12:00:00Z')`,
        [tenantId, leadId, userA, repA]
      ),
      db.query(
        `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,1,'Reserva B','idem-r2','2026-12-26T12:00:00Z')`,
        [tenantId, leadId, userB, repB]
      ),
    ]);
    const wins = [r1, r2].filter((r) => r.status === 'fulfilled');
    expect(wins.length).toBe(1);

    // 2. Proteção 30d com atividade qualificada
    const prot = await db.query<{ new_state: string }>(
      `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'protect_qualified',$4,NULL,$5,30,NULL,'Contato qualificado','idem-p1','2026-12-27T12:00:00Z')`,
      [tenantId, leadId, userA, repA, act1]
    );
    expect(prot.rows[0]?.new_state).toBe('protected_qualified');

    // 3. Reutilizar a mesma atividade para renovar deve falhar (unique index source_activity_id)
    await expect(
      db.query(
        `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'renew_evolution',$4,NULL,$5,30,NULL,'Tentativa duplicada','idem-p2','2026-12-28T12:00:00Z')`,
        [tenantId, leadId, userA, repA, act1]
      )
    ).rejects.toThrow();

    // 4. Lead com contrato ativo não pode ser reservado nem liberado
    await expect(
      db.query(
        `SELECT * FROM public.execute_commercial_lead_protection($1,$2,$3,'reserve_visit',$4,NULL,NULL,7,NULL,'Tentativa indevida','idem-c1','2026-12-28T12:00:00Z')`,
        [tenantId, contractLeadId, userA, repA]
      )
    ).rejects.toThrow(/LEAD_CONTRACT_PROTECTED/);

    // 5. Autoaprovação de prorrogação deve ser bloqueada pela constraint
    await expect(
      db.exec(`
        INSERT INTO public.commercial_protection_extensions (
          tenant_id, lead_id, requested_by, requested_days, justification, status, reviewed_by
        ) VALUES (
          '${tenantId}', '${leadId}', '${userA}', 15, 'Preciso de mais prazo', 'approved', '${userA}'
        );
      `)
    ).rejects.toThrow();

    // 6. Expiração automática após 31 dias libera o lead e é idempotente na segunda chamada
    const exp1 = await db.query<{ expire_commercial_lead_protections: number }>(
      `SELECT public.expire_commercial_lead_protections($1, '2027-02-01T12:00:00Z')`,
      [tenantId]
    );
    expect(exp1.rows[0]?.expire_commercial_lead_protections).toBe(1);

    const exp2 = await db.query<{ expire_commercial_lead_protections: number }>(
      `SELECT public.expire_commercial_lead_protections($1, '2027-02-01T12:00:00Z')`,
      [tenantId]
    );
    expect(exp2.rows[0]?.expire_commercial_lead_protections).toBe(0);

    // 7. Rollback e reaplicação limpos
    await db.exec(downSql);
    await db.exec(upSql);

    await db.close();
  }, 30000);
});

