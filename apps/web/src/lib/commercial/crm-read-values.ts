import type { CommercialProtectionState } from './protection-domain';

// Boundary helpers for CRM database results and UI display. No unchecked object coercion.
export function isCrmRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function crmRecord(value: unknown): Record<string, unknown> {
  if (!isCrmRecord(value)) throw new Error('Resposta comercial inválida; confira o estado antes de repetir a operação.');
  return value;
}

export function crmRows(value: unknown): Record<string, unknown>[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error('Lista comercial inválida.');
  return value.map((row: unknown) => crmRecord(row));
}

export function crmText(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value || fallback;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

export function crmRequiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`Campo comercial inválido: ${field}. Confira o estado antes de repetir a operação.`);
  return value;
}

export function crmNullableText(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function crmInteger(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Campo comercial inválido: ${field}. Confira o estado antes de repetir a operação.`);
  }
  return value;
}

export function crmBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`Campo comercial inválido: ${field}.`);
  return value;
}

export function crmRpcRow(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) {
    if (value.length !== 1) throw new Error('Resposta comercial inesperada; confira o estado antes de repetir a operação.');
    return crmRecord(value[0]);
  }
  return crmRecord(value);
}

// Unrecognized states must not be shown as free to prospect.
export function crmProtectionState(value: unknown): CommercialProtectionState {
  switch (value) {
    case 'available':
    case 'assigned_unprotected':
    case 'reserved_visit':
    case 'protected_qualified':
    case 'extension_pending':
    case 'expired':
    case 'released':
    case 'blocked_contract_in_progress':
    case 'unavailable_active_contract':
    case 'blocked_under_review':
      return value;
    default:
      return 'blocked_under_review';
  }
}
