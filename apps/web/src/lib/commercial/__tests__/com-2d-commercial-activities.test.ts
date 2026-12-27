import { describe, expect, it } from 'vitest';
import {
  canRegisterActivityOnBehalf,
  isEffectiveProspectingActivity,
  validateActivityInput,
} from '../activities-domain';

describe('COM-2D · Domínio de Registro de Visitas e Atividades Comerciais', () => {
  it('permite registro próprio sem exigir permissão especial D05', () => {
    const res = canRegisterActivityOnBehalf({
      actorUserId: 'user-a',
      responsibleUserId: 'user-a',
      isCentralAdmin: false,
      hasCanLogForOtherPartnerFlag: false,
    });
    expect(res.allowed).toBe(true);
    expect(res.isOnBehalf).toBe(false);
  });

  it('permite registro em nome de outro sócio (D05) quando possui can_log_for_other_partner', () => {
    const res = canRegisterActivityOnBehalf({
      actorUserId: 'user-a',
      responsibleUserId: 'user-b',
      isCentralAdmin: false,
      hasCanLogForOtherPartnerFlag: true,
    });
    expect(res.allowed).toBe(true);
    expect(res.isOnBehalf).toBe(true);
  });

  it('bloqueia tentativa não autorizada de registrar em nome de terceiros (D05)', () => {
    const res = canRegisterActivityOnBehalf({
      actorUserId: 'rep-a',
      responsibleUserId: 'rep-b',
      isCentralAdmin: false,
      hasCanLogForOtherPartnerFlag: false,
    });
    expect(res.allowed).toBe(false);
    expect(res.reason).toContain('FORBIDDEN_ON_BEHALF');
  });

  it('distingue prospecção efetiva de observação administrativa e tentativa sem resposta', () => {
    expect(isEffectiveProspectingActivity('in_person_visit', 'qualified_interest')).toBe(true);
    expect(isEffectiveProspectingActivity('admin_note', 'qualified_interest')).toBe(false);
    expect(isEffectiveProspectingActivity('phone_call', 'no_answer')).toBe(false);
    expect(isEffectiveProspectingActivity('whatsapp', 'wrong_contact')).toBe(false);
  });

  it('rejeita tipo de atividade inválido e data futura', () => {
    expect(
      validateActivityInput({
        leadId: '11111111-1111-1111-1111-111111111111',
        activityType: 'invalid_type',
      }).valid
    ).toBe(false);

    const farFuture = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    expect(
      validateActivityInput({
        leadId: '11111111-1111-1111-1111-111111111111',
        activityType: 'in_person_visit',
        occurredAt: farFuture,
      }).valid
    ).toBe(false);

    const pastDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    expect(
      validateActivityInput({
        leadId: '11111111-1111-1111-1111-111111111111',
        activityType: 'in_person_visit',
        occurredAt: pastDate,
      }).valid
    ).toBe(true);
  });
});

