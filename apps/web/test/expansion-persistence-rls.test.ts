import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearExpansionRateLimitStore,
  hashClientIp,
  submitExpansionLead,
  validateExpansionLeadInput,
} from '../src/lib/expansion/expansion-leads-service';

const MIGRATION_PATH = path.resolve(
  __dirname,
  '../../../supabase/migrations/268_expansion_regional_module.sql',
);

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';

describe('EXP-3 — Persistência, validação, idempotência, rate-limit e isolamento RLS (PGlite)', () => {
  beforeEach(() => {
    clearExpansionRateLimitStore();
  });

  it('valida campos obrigatórios por modalidade e bloqueia honeypot anti-bot', () => {
    const bot = validateExpansionLeadInput({ websiteHp: 'https://spam.example' });
    expect(bot.ok).toBe(false);
    expect(bot.errors._bot).toBeTruthy();

    const invalidManager = validateExpansionLeadInput({
      interestType: 'manager',
      fullName: 'Irmão João',
      whatsapp: '75999990000',
      email: 'joao@exemplo.com.br',
      state: 'BA',
      city: 'Feira de Santana',
      consentAccepted: true,
    });
    expect(invalidManager.ok).toBe(false);
    expect(invalidManager.errors.targetRegion).toBeTruthy();
    expect(invalidManager.errors.motivation).toBeTruthy();

    const valid = validateExpansionLeadInput({
      interestType: 'presentation',
      fullName: 'Venerável Mestre Teste',
      whatsapp: '(71) 99999-1234',
      email: 'vm@loja.org.br',
      state: 'ba',
      city: 'Salvador',
      lodgeName: 'ARLS Luz e Fraternidade',
      presentationFormat: 'online',
      consentAccepted: true,
    });
    expect(valid.ok).toBe(true);
    expect(valid.sanitized?.state).toBe('BA');
    expect(valid.sanitized?.whatsapp).toBe('71999991234');
  });

  it('aplica rate limit por hash de IP sem armazenar IP puro', async () => {
    const ipHash = hashClientIp('187.10.20.30');
    expect(ipHash).not.toContain('187.10.20.30');
    expect(ipHash).toHaveLength(64);

    const payload = {
      interestType: 'info',
      fullName: 'Irmão Teste',
      whatsapp: '75999990000',
      email: 'irmao@exemplo.com.br',
      state: 'BA',
      city: 'Feira de Santana',
      consentAccepted: true,
    };

    for (let i = 0; i < 5; i += 1) {
      const res = await submitExpansionLead({
        rawInput: payload,
        resolvedTenantId: TENANT_A,
        clientIp: '187.10.20.30',
        serviceClient: null,
        persistenceEnabled: false,
      });
      expect(res.ok).toBe(true);
    }

    const blocked = await submitExpansionLead({
      rawInput: payload,
      resolvedTenantId: TENANT_A,
      clientIp: '187.10.20.30',
      serviceClient: null,
      persistenceEnabled: false,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.statusCode).toBe(429);
  });

  it('executa migration 268 no PostgreSQL (PGlite) e valida isolamento estrito entre tenants, anon bloqueado, consentimento e idempotência', async () => {
    const db = new PGlite();
    await db.exec(`
      CREATE SCHEMA IF NOT EXISTS auth;
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
      END $$;
      CREATE TABLE public.tenants (id uuid PRIMARY KEY, slug text NOT NULL);
      INSERT INTO public.tenants (id, slug) VALUES
        ('${TENANT_A}', 'conexaomaconica'),
        ('${TENANT_B}', 'outro-tenant');
    `);

    const migrationSql = fs.readFileSync(MIGRATION_PATH, 'utf8');
    await db.exec(migrationSql);

    // Inserção válida no Tenant A (como serviço privilegiado)
    await db.exec(`
      INSERT INTO public.expansion_leads (
        tenant_id, interest_type, full_name, whatsapp, email, state, city,
        consent_accepted, idempotency_key
      ) VALUES (
        '${TENANT_A}', 'info', 'Irmão Tenant A', '75999990001', 'a@exemplo.com', 'BA', 'Feira de Santana',
        true, 'idem-1'
      );
    `);

    // Consentimento falso deve ser rejeitado pela CHECK constraint
    await expect(
      db.exec(`
        INSERT INTO public.expansion_leads (
          tenant_id, interest_type, full_name, whatsapp, email, state, city,
          consent_accepted, idempotency_key
        ) VALUES (
          '${TENANT_A}', 'info', 'Sem Consentimento', '75999990002', 'b@exemplo.com', 'BA', 'Salvador',
          false, 'idem-2'
        );
      `),
    ).rejects.toThrow();

    // Idempotency key duplicada no mesmo tenant deve falhar pela UNIQUE constraint
    await expect(
      db.exec(`
        INSERT INTO public.expansion_leads (
          tenant_id, interest_type, full_name, whatsapp, email, state, city,
          consent_accepted, idempotency_key
        ) VALUES (
          '${TENANT_A}', 'info', 'Duplicado', '75999990001', 'a@exemplo.com', 'BA', 'Feira de Santana',
          true, 'idem-1'
        );
      `),
    ).rejects.toThrow();

    // Role anon não tem acesso de leitura (permission denied dentro da transação)
    await db.exec(`BEGIN; SET LOCAL ROLE anon;`);
    await expect(db.query(`SELECT id FROM public.expansion_leads;`)).rejects.toThrow();
    await db.exec(`ROLLBACK;`);

    // Conceder SELECT ao authenticated para testar RLS estrita por tenant
    await db.exec(`GRANT SELECT, INSERT, UPDATE ON public.expansion_leads TO authenticated;`);

    // Admin do Tenant B vê 0 leads do Tenant A
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE authenticated;
      SET LOCAL app.current_tenant_id = '${TENANT_B}';
    `);
    const tenantBView = await db.query(`SELECT id FROM public.expansion_leads;`);
    expect(tenantBView.rows).toHaveLength(0);
    await db.exec(`COMMIT;`);

    // Admin do Tenant A vê apenas o lead do Tenant A
    await db.exec(`
      BEGIN;
      SET LOCAL ROLE authenticated;
      SET LOCAL app.current_tenant_id = '${TENANT_A}';
    `);
    const tenantAView = await db.query(`SELECT full_name FROM public.expansion_leads;`);
    expect(tenantAView.rows).toHaveLength(1);
    await db.exec(`COMMIT;`);

    await db.close();
  });
});
