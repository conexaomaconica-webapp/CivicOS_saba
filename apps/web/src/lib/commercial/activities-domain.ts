export type ComActivityType =
  | 'in_person_visit'
  | 'phone_call'
  | 'whatsapp'
  | 'online_meeting'
  | 'commercial_presentation'
  | 'proposal_sent'
  | 'commercial_return'
  | 'admin_note';

export type ComActivityOutcome =
  | 'qualified_interest'
  | 'follow_up_scheduled'
  | 'proposal_requested'
  | 'no_answer'
  | 'not_interested'
  | 'wrong_contact'
  | 'info_only';

export const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  in_person_visit: 'Visita presencial',
  phone_call: 'Ligação telefônica',
  whatsapp: 'Contato pelo WhatsApp',
  online_meeting: 'Reunião online',
  commercial_presentation: 'Apresentação comercial',
  proposal_sent: 'Envio de proposta',
  commercial_return: 'Retorno comercial',
  admin_note: 'Observação administrativa',
  // Legados Gate 1B (229)
  contact: 'Contato (legado)',
  meeting: 'Reunião (legado)',
  follow_up: 'Retorno (legado)',
  qualification: 'Qualificação (legado)',
  status_change: 'Mudança de status',
  note: 'Nota (legado)',
};

export const ACTIVITY_OUTCOME_LABELS: Record<ComActivityOutcome, string> = {
  qualified_interest: 'Contato qualificado com interesse',
  follow_up_scheduled: 'Retorno agendado',
  proposal_requested: 'Proposta solicitada',
  no_answer: 'Tentativa sem resposta',
  not_interested: 'Sem interesse no momento',
  wrong_contact: 'Contato incorreto / desatualizado',
  info_only: 'Registro informativo / administrativo',
};

export const VALID_COM_ACTIVITY_TYPES: readonly ComActivityType[] = [
  'in_person_visit',
  'phone_call',
  'whatsapp',
  'online_meeting',
  'commercial_presentation',
  'proposal_sent',
  'commercial_return',
  'admin_note',
] as const;

export function isEffectiveProspectingActivity(
  activityType: ComActivityType,
  outcome?: ComActivityOutcome | null
): boolean {
  if (activityType === 'admin_note') return false;
  if (outcome === 'no_answer' || outcome === 'wrong_contact' || outcome === 'info_only') {
    return false;
  }
  return true;
}

export function canRegisterActivityOnBehalf(input: {
  actorUserId: string;
  responsibleUserId: string;
  isCentralAdmin: boolean;
  hasCanLogForOtherPartnerFlag: boolean;
}): { allowed: boolean; isOnBehalf: boolean; reason?: string } {
  if (input.actorUserId === input.responsibleUserId) {
    return { allowed: true, isOnBehalf: false };
  }
  if (input.isCentralAdmin || input.hasCanLogForOtherPartnerFlag) {
    return { allowed: true, isOnBehalf: true };
  }
  return {
    allowed: false,
    isOnBehalf: true,
    reason:
      'FORBIDDEN_ON_BEHALF: Usuário não possui permissão can_log_for_other_partner para registrar atividades em nome de outro sócio.',
  };
}

export interface ActivityValidationInput {
  leadId: string;
  activityType: string;
  occurredAt?: string | null;
  note?: string | null;
  nextFollowUpAt?: string | null;
}

export function validateActivityInput(input: ActivityValidationInput): { valid: boolean; error?: string } {
  if (!input.leadId || input.leadId.trim().length < 10) {
    return { valid: false, error: 'Identificador da oportunidade inválido.' };
  }
  if (!VALID_COM_ACTIVITY_TYPES.includes(input.activityType as ComActivityType)) {
    return { valid: false, error: 'Tipo de atividade comercial inválido.' };
  }
  if (input.occurredAt) {
    const parsed = new Date(input.occurredAt);
    if (Number.isNaN(parsed.getTime())) {
      return { valid: false, error: 'Data/horário da atividade inválido.' };
    }
    // Não permitir data futura absurda (> 24h) para evitar manipulação
    if (parsed.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
      return { valid: false, error: 'A data da atividade não pode ser futura.' };
    }
  }
  if (input.nextFollowUpAt) {
    const parsedFollowUp = new Date(input.nextFollowUpAt);
    if (Number.isNaN(parsedFollowUp.getTime())) {
      return { valid: false, error: 'Data de retorno inválida.' };
    }
  }
  return { valid: true };
}

