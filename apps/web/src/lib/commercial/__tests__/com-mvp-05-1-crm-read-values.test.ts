import { describe, expect, it } from 'vitest';
import {
  crmBoolean,
  crmInteger,
  crmNullableText,
  crmProtectionState,
  crmRecord,
  crmRequiredText,
  crmRows,
  crmRpcRow,
  crmText,
} from '../crm-read-values';

describe('COM-MVP-05.1 — limites de dados do CRM', () => {
  it('preserva textos e zeros iniciais sem serializar objetos', () => {
    expect(crmText('00123')).toBe('00123');
    expect(crmText(12)).toBe('12');
    expect(crmText({ company: 'A' }, '—')).toBe('—');
    expect(crmText(null, '—')).toBe('—');
    expect(crmNullableText('00123')).toBe('00123');
    expect(crmNullableText(null)).toBeNull();
  });
  it('não aceita IDs ou números inválidos como sucesso', () => {
    expect(crmRequiredText('abc', 'id')).toBe('abc');
    expect(() => crmRequiredText({}, 'id')).toThrow();
    expect(() => crmRequiredText(' ', 'id')).toThrow();
    expect(crmInteger(0, 'count')).toBe(0);
    expect(crmInteger(30, 'days')).toBe(30);
    expect(() => crmInteger('30', 'days')).toThrow();
    expect(() => crmInteger(-1, 'days')).toThrow();
    expect(() => crmInteger(Number.NaN, 'days')).toThrow();
    expect(crmBoolean(false, 'replay')).toBe(false);
    expect(() => crmBoolean('false', 'replay')).toThrow();
  });
  it('valida listas e respostas RPC de linha única', () => {
    const row = { new_version: 2, idempotent_replay: false, expires_at: null };
    expect(crmRpcRow(row)).toEqual(row);
    expect(crmRpcRow([row])).toEqual(row);
    expect(crmRows([row])).toEqual([row]);
    expect(crmRows(null)).toEqual([]);
    expect(() => crmRecord([])).toThrow();
    expect(() => crmRows([null])).toThrow();
    expect(() => crmRows(row)).toThrow();
    expect(() => crmRpcRow([])).toThrow();
    expect(() => crmRpcRow([row, row])).toThrow();
    expect(() => crmRpcRow(null)).toThrow();
  });
  it('não trata status de proteção desconhecido como disponível', () => {
    expect(crmProtectionState('reserved_visit')).toBe('reserved_visit');
    expect(crmProtectionState('protected_qualified')).toBe('protected_qualified');
    expect(crmProtectionState('available')).toBe('available');
    expect(crmProtectionState({})).toBe('blocked_under_review');
    expect(crmProtectionState(null)).toBe('blocked_under_review');
  });
});
