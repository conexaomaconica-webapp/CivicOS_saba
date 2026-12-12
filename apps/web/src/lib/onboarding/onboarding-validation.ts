import { validateName, validateEmail } from '@/lib/auth/validation';

// ---------------------------------------------------------------------------
// ADV-001 (CRIT-VSC-003) — responsible-account step validation (CRIT-TRN-023)
// ---------------------------------------------------------------------------

export type ResponsibleRelationship = 'owner' | 'representative';

export const RESPONSIBLE_RELATIONSHIP_LABELS: Record<ResponsibleRelationship, string> = {
  owner: 'Proprietário / Sócio Diretor',
  representative: 'Representante / Procurador',
};

export interface ResponsibleStepFields {
  name: string;
  email: string;
  relationship: ResponsibleRelationship | '';
  /** WhatsApp/telefone do responsável (opcional na validação antiga; obrigatório quando informado no formulário). */
  phone?: string;
}

export interface ResponsibleStepErrors {
  name?: string;
  email?: string;
  relationship?: string;
  phone?: string;
}

export function validateResponsibleRelationship(value: ResponsibleStepFields['relationship']): string | null {
  if (!value) {
    return 'Declare sua relação com a empresa.';
  }
  if (value !== 'owner' && value !== 'representative') {
    return 'Relação inválida.';
  }
  return null;
}

export function validateResponsibleStep(fields: ResponsibleStepFields): ResponsibleStepErrors {
  const errors: ResponsibleStepErrors = {};

  const name = validateName(fields.name);
  if (name) errors.name = name;
  // O nome vai para o contrato e para a assinatura: precisa ser o nome completo (nome e sobrenome).
  else if (fields.name.trim().split(/\s+/).filter(Boolean).length < 2) {
    errors.name = 'Informe o nome completo (nome e sobrenome).';
  }

  const email = validateEmail(fields.email);
  if (email) errors.email = email;

  const relationship = validateResponsibleRelationship(fields.relationship);
  if (relationship) errors.relationship = relationship;

  if (fields.phone !== undefined) {
    const phone = validatePhone(fields.phone);
    if (phone) errors.phone = phone;
  }

  return errors;
}

export function hasResponsibleStepErrors(errors: ResponsibleStepErrors): boolean {
  return Boolean(errors.name || errors.email || errors.relationship || errors.phone);
}

// ---------------------------------------------------------------------------
// ADV-002 (CRIT-VSC-003) — business-data step validation
// ---------------------------------------------------------------------------

export interface BusinessStepFields {
  cnpj: string;
  legalName: string;
  tradingName: string;
  phone: string;
  categoryId: string;
  categoryOther?: string;
}

export interface BusinessStepErrors {
  cnpj?: string;
  legalName?: string;
  tradingName?: string;
  phone?: string;
  categoryId?: string;
}

const CNPJ_WEIGHTS_FIRST = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const CNPJ_WEIGHTS_SECOND = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

export function sanitizeCnpj(cnpj: string): string {
  return cnpj.replace(/\D/g, '');
}

export function formatCnpj(cnpj: string): string {
  const digits = sanitizeCnpj(cnpj).padEnd(14, '0').slice(0, 14);
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

function computeCnpjCheckDigit(digits: string, weights: number[]): number {
  let sum = 0;
  for (let i = 0; i < weights.length; i += 1) {
    sum += Number(digits[i]) * weights[i]!;
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

/**
 * CRIT-VSC-003 — algorithmic CNPJ validation (format + check digits).
 */
export function validateCnpj(cnpj: string): string | null {
  const digits = sanitizeCnpj(cnpj);
  if (!digits) {
    return 'Informe o CNPJ.';
  }
  if (digits.length !== 14) {
    return 'CNPJ deve ter 14 dígitos.';
  }
  if (/^(\d)\1{13}$/.test(digits)) {
    return 'CNPJ inválido.';
  }
  const firstCheck = computeCnpjCheckDigit(digits, CNPJ_WEIGHTS_FIRST);
  if (firstCheck !== Number(digits[12])) {
    return 'CNPJ inválido. Verifique os dígitos.';
  }
  const secondCheck = computeCnpjCheckDigit(digits, CNPJ_WEIGHTS_SECOND);
  if (secondCheck !== Number(digits[13])) {
    return 'CNPJ inválido. Verifique os dígitos.';
  }
  return null;
}

export function validateCpf(cpf: string): string | null {
  const digits = cpf.replace(/\D/g, '');
  if (!digits) return 'Informe o CPF.';
  if (digits.length !== 11) return 'CPF deve ter 11 dígitos.';
  if (/^(\d)\1{10}$/.test(digits)) return 'CPF inválido.';

  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(digits[i]) * (10 - i);
  let rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  if (rem !== Number(digits[9])) return 'CPF inválido. Verifique os dígitos.';

  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(digits[i]) * (11 - i);
  rem = (sum * 10) % 11;
  if (rem === 10 || rem === 11) rem = 0;
  if (rem !== Number(digits[10])) return 'CPF inválido. Verifique os dígitos.';

  return null;
}

export function validateCpfCnpj(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length === 11) return validateCpf(digits);
  if (digits.length === 14) return validateCnpj(digits);
  return 'Documento deve ter 11 dígitos (CPF) ou 14 dígitos (CNPJ).';
}

export function formatCpfCnpj(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 14);
  if (!digits) return '';
  if (digits.length <= 11) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length <= 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function tollFreeNationalDigits(value: string): string | null {
  const digits = value.replace(/\D/g, '');
  const match = /^(?:0|550?)800(\d{7})$/.exec(digits);
  return match ? '0800' + match[1] : null;
}

export function formatPhone(value: string): string {
  let digits = tollFreeNationalDigits(value) ?? value.replace(/\D/g, '');
  if (digits.startsWith('0800')) {
    return [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7)].filter(Boolean).join(' ');
  }
  if (digits.startsWith('55') && digits.length > 11) {
    digits = digits.slice(2);
  }
  digits = digits.slice(0, 11);
  if (digits.length <= 2) return digits ? `(${digits}` : '';
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

/**
 * Brazilian phone (WhatsApp): optional +55, DDD + 8/9 digits → 10 or 11 digits.
 */
export function validatePhone(phone: string): string | null {
  if (tollFreeNationalDigits(phone)) return null;
  const raw = phone.replace(/\D/g, '');
  if (raw.startsWith('0800') || (raw.length > 11 && /^550?800/.test(raw))) return 'Informe os 11 dígitos do 0800.';
  const digits = raw.length > 11 ? raw.replace(/^55/, '') : raw;
  if (!digits) {
    return 'Informe o telefone de contato.';
  }
  if (digits.length < 10 || digits.length > 11) {
    return 'Telefone inválido. Informe DDD + número (10 ou 11 dígitos).';
  }
  return null;
}

export function validateBusinessStep(fields: BusinessStepFields): BusinessStepErrors {
  const errors: BusinessStepErrors = {};

  const docDigits = sanitizeCnpj(fields.cnpj);
  const cnpj = !docDigits ? 'Informe o CPF ou CNPJ.' : validateCpfCnpj(docDigits);
  if (cnpj) errors.cnpj = cnpj;

  const legalName = validateName(fields.legalName);
  if (legalName) errors.legalName = legalName;

  const tradingName = validateName(fields.tradingName);
  if (tradingName) errors.tradingName = tradingName;

  const phone = validatePhone(fields.phone);
  if (phone) errors.phone = phone;

  if (!fields.categoryId && !fields.categoryOther?.trim()) {
    errors.categoryId = 'Selecione uma categoria ou informe outra.';
  }

  return errors;
}

export function hasBusinessStepErrors(errors: BusinessStepErrors): boolean {
  return Boolean(errors.cnpj || errors.legalName || errors.tradingName || errors.phone || errors.categoryId);
}