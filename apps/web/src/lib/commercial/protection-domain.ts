export type CommercialProtectionState =
  | 'available'
  | 'assigned_unprotected'
  | 'reserved_visit'
  | 'protected_qualified'
  | 'extension_pending'
  | 'expired'
  | 'released'
  | 'blocked_contract_in_progress'
  | 'unavailable_active_contract'
  | 'blocked_under_review';

export type DerivedProtectionDisplayState =
  | CommercialProtectionState
  | 'expiring_soon';

export const PROTECTION_STATE_LABELS: Record<DerivedProtectionDisplayState, string> = {
  available: 'Disponível',
  assigned_unprotected: 'Atribuída sem proteção',
  reserved_visit: 'Reservada para visita',
  protected_qualified: 'Protegida por contato qualificado',
  expiring_soon: 'Proteção próxima do vencimento',
  extension_pending: 'Prorrogação em análise',
  expired: 'Proteção vencida',
  released: 'Liberada para prospecção',
  blocked_contract_in_progress: 'Impedida por contratação em andamento',
  unavailable_active_contract: 'Indisponível por vínculo contratual ativo',
  blocked_under_review: 'Impedimento comercial em análise',
};

export interface EffectiveProtectionStatus {
  rawState: CommercialProtectionState;
  displayState: DerivedProtectionDisplayState;
  remainingDays: number | null;
  alertLevelDays: number | null;
  isExpired: boolean;
}

export function computeEffectiveProtectionStatus(input: {
  state: CommercialProtectionState;
  expiresAt: string | null;
  alertBeforeDays?: number[];
  now?: Date;
}): EffectiveProtectionStatus {
  const now = input.now ?? new Date();
  const alertThresholds = (input.alertBeforeDays && input.alertBeforeDays.length > 0
    ? input.alertBeforeDays
    : [5, 1]
  ).sort((a, b) => b - a);

  if (
    (input.state === 'reserved_visit' || input.state === 'protected_qualified') &&
    input.expiresAt
  ) {
    const exp = new Date(input.expiresAt);
    const diffMs = exp.getTime() - now.getTime();
    if (diffMs <= 0) {
      return {
        rawState: input.state,
        displayState: 'expired',
        remainingDays: 0,
        alertLevelDays: null,
        isExpired: true,
      };
    }

    const remainingDays = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
    const maxThreshold = alertThresholds[0] ?? 5;
    const triggeredThreshold = alertThresholds.find((t) => remainingDays <= t) ?? null;

    if (remainingDays <= maxThreshold) {
      return {
        rawState: input.state,
        displayState: 'expiring_soon',
        remainingDays,
        alertLevelDays: triggeredThreshold,
        isExpired: false,
      };
    }

    return {
      rawState: input.state,
      displayState: input.state,
      remainingDays,
      alertLevelDays: null,
      isExpired: false,
    };
  }

  return {
    rawState: input.state,
    displayState: input.state,
    remainingDays: null,
    alertLevelDays: null,
    isExpired: input.state === 'expired',
  };
}

const QUALIFIED_ELIGIBLE_TYPES = new Set([
  'in_person_visit',
  'online_meeting',
  'commercial_presentation',
  'proposal_sent',
  'commercial_return',
]);

const QUALIFIED_ELIGIBLE_OUTCOMES = new Set([
  'qualified_interest',
  'proposal_requested',
  'follow_up_scheduled',
]);

export function evaluateActivityForProtection(input: {
  activityType: string;
  outcome: string | null;
  isQualifiedContact: boolean;
  isEffectiveProspecting: boolean;
  note: string | null;
  occurredAt: string;
  now?: Date;
  maxBackdateDays?: number;
}): { eligible: boolean; reason?: string } {
  if (!input.isEffectiveProspecting || input.activityType === 'admin_note') {
    return { eligible: false, reason: 'Observações administrativas ou tentativas sem resposta não geram proteção.' };
  }
  if (!QUALIFIED_ELIGIBLE_TYPES.has(input.activityType)) {
    return { eligible: false, reason: 'Tipo de atividade não elegível para iniciar ou renovar proteção comercial.' };
  }
  if (!input.outcome || !QUALIFIED_ELIGIBLE_OUTCOMES.has(input.outcome)) {
    return { eligible: false, reason: 'Resultado do contato não comprova qualificação ou evolução comercial.' };
  }
  if (!input.isQualifiedContact) {
    return { eligible: false, reason: 'Atividade não marcada como contato qualificado.' };
  }
  if (!input.note || input.note.trim().length < 10) {
    return { eligible: false, reason: 'Registro comercial insuficiente (mínimo de 10 caracteres de contexto real).' };
  }

  const now = input.now ?? new Date();
  const occurred = new Date(input.occurredAt);
  if (Number.isNaN(occurred.getTime())) {
    return { eligible: false, reason: 'Data da atividade inválida.' };
  }
  const maxBackdate = input.maxBackdateDays ?? 14;
  const ageDays = (now.getTime() - occurred.getTime()) / (24 * 60 * 60 * 1000);
  if (ageDays > maxBackdate) {
    return {
      eligible: false,
      reason: `Atividade retrodatada há ${Math.floor(ageDays)} dias excede o limite de ${maxBackdate} dias para gerar proteção automática.`,
    };
  }

  return { eligible: true };
}

export function canExecuteHistoricalTransition(policyApprovedAt: string | null): {
  allowed: boolean;
  reason?: string;
} {
  if (!policyApprovedAt || Number.isNaN(new Date(policyApprovedAt).getTime())) {
    return {
      allowed: false,
      reason:
        'D06_POLICY_APPROVAL_REQUIRED: Data formal de aprovação da política comercial ainda não configurada. Contatos históricos permanecem em transição sem proteção automática.',
    };
  }
  return { allowed: true };
}

