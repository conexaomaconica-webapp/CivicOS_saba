import { describe, expect, it } from 'vitest';
import {
  canExecuteHistoricalTransition,
  computeEffectiveProtectionStatus,
  evaluateActivityForProtection,
} from '../protection-domain';

describe('COM-2E · Domínio de Reserva, Proteção e Liberação Automática', () => {
  it('calcula estado derivado expiring_soon (5d e 1d) e expired em tempo real', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');

    const ok = computeEffectiveProtectionStatus({
      state: 'protected_qualified',
      expiresAt: '2027-01-15T12:00:00.000Z',
      now,
    });
    expect(ok.displayState).toBe('protected_qualified');
    expect(ok.remainingDays).toBe(20);

    const warn5d = computeEffectiveProtectionStatus({
      state: 'protected_qualified',
      expiresAt: '2026-12-30T12:00:00.000Z',
      now,
    });
    expect(warn5d.displayState).toBe('expiring_soon');
    expect(warn5d.alertLevelDays).toBe(5);

    const expired = computeEffectiveProtectionStatus({
      state: 'reserved_visit',
      expiresAt: '2026-12-25T12:00:00.000Z',
      now,
    });
    expect(expired.displayState).toBe('expired');
    expect(expired.isExpired).toBe(true);
  });

  it('valida critérios de qualificação e rejeita observações genéricas, sem resposta e retrodatadas', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');

    expect(
      evaluateActivityForProtection({
        activityType: 'in_person_visit',
        outcome: 'qualified_interest',
        isQualifiedContact: true,
        isEffectiveProspecting: true,
        note: 'Reunião presencial com sócio-diretor interessado no plano anual.',
        occurredAt: '2026-12-25T15:00:00.000Z',
        now,
      }).eligible
    ).toBe(true);

    // Observação administrativa não gera proteção
    expect(
      evaluateActivityForProtection({
        activityType: 'admin_note',
        outcome: 'qualified_interest',
        isQualifiedContact: true,
        isEffectiveProspecting: false,
        note: 'Observação interna qualquer',
        occurredAt: '2026-12-25T15:00:00.000Z',
        now,
      }).eligible
    ).toBe(false);

    // Tentativa sem resposta não gera proteção
    expect(
      evaluateActivityForProtection({
        activityType: 'in_person_visit',
        outcome: 'no_answer',
        isQualifiedContact: true,
        isEffectiveProspecting: false,
        note: 'Empresário não estava no local na hora da visita.',
        occurredAt: '2026-12-25T15:00:00.000Z',
        now,
      }).eligible
    ).toBe(false);

    // Atividade retrodatada há 30 dias não renova automaticamente
    expect(
      evaluateActivityForProtection({
        activityType: 'in_person_visit',
        outcome: 'qualified_interest',
        isQualifiedContact: true,
        isEffectiveProspecting: true,
        note: 'Visita antiga de 30 dias atrás registrada hoje.',
        occurredAt: '2026-11-20T15:00:00.000Z',
        now,
      }).eligible
    ).toBe(false);
  });

  it('bloqueia transição histórica D06 enquanto não houver data formal de aprovação da política', () => {
    expect(canExecuteHistoricalTransition(null).allowed).toBe(false);
    expect(canExecuteHistoricalTransition('2026-12-26T12:00:00.000Z').allowed).toBe(true);
  });
});

