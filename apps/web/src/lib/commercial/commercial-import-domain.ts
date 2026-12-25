// ============================================================================
// COM-2A — Domínio de Importação Comercial Inteligente (Regras Puras)
// ============================================================================

export const COMMERCIAL_IMPORT_LIMITS = {
  maxFileSizeBytes: 10 * 1024 * 1024, // 10 MB
  maxRowsPerBatch: 2000,
  maxFilesPerUpload: 5,
} as const;

export type CommercialImportFieldKey =
  | 'company_name'
  | 'legal_name'
  | 'trade_name'
  | 'contact_name'
  | 'tax_id'
  | 'tax_id_type'
  | 'country_code'
  | 'admin_division'
  | 'city'
  | 'neighborhood'
  | 'address'
  | 'postal_code'
  | 'phone'
  | 'whatsapp'
  | 'email'
  | 'segment'
  | 'website'
  | 'social_links'
  | 'prospector_name'
  | 'visitor_name'
  | 'visit_date'
  | 'contact_outcome'
  | 'commercial_status'
  | 'notes'
  | 'source_origin';

export const COMMERCIAL_IMPORT_FIELDS: Array<{
  key: CommercialImportFieldKey;
  label: string;
  required?: boolean;
  aliases: string[];
}> = [
  { key: 'company_name', label: 'Nome da empresa', required: true, aliases: ['empresa', 'nome da empresa', 'company', 'nome'] },
  { key: 'legal_name', label: 'Razão social', aliases: ['razao social', 'razão social', 'legal name'] },
  { key: 'trade_name', label: 'Nome fantasia', aliases: ['fantasia', 'nome fantasia', 'trade name'] },
  { key: 'contact_name', label: 'Empresário / Responsável', aliases: ['empresario', 'responsavel', 'contato', 'proprietario', 'socio'] },
  { key: 'tax_id', label: 'Identificação fiscal (CNPJ/CPF/NIF)', aliases: ['cnpj', 'cpf', 'documento', 'tax id', 'identificacao fiscal', 'cnpj cpf', 'cpf cnpj'] },
  { key: 'tax_id_type', label: 'Tipo de identificação fiscal', aliases: ['tipo documento', 'tipo fiscal', 'tax_id_type'] },
  { key: 'country_code', label: 'País', aliases: ['pais', 'país', 'country'] },
  { key: 'admin_division', label: 'Estado / Divisão administrativa', aliases: ['uf', 'estado', 'state', 'provincia'] },
  { key: 'city', label: 'Cidade', aliases: ['cidade', 'municipio', 'city'] },
  { key: 'neighborhood', label: 'Bairro', aliases: ['bairro', 'neighborhood'] },
  { key: 'address', label: 'Endereço', aliases: ['endereco', 'endereço', 'logradouro', 'rua', 'address'] },
  { key: 'postal_code', label: 'CEP / Código postal', aliases: ['cep', 'codigo postal', 'zip', 'postal'] },
  { key: 'phone', label: 'Telefone', aliases: ['telefone', 'fone', 'tel', 'phone'] },
  { key: 'whatsapp', label: 'WhatsApp', aliases: ['whatsapp', 'zap', 'celular', 'wpp'] },
  { key: 'email', label: 'E-mail', aliases: ['email', 'e-mail', 'correio'] },
  { key: 'segment', label: 'Segmento comercial', aliases: ['segmento', 'categoria', 'ramo', 'setor'] },
  { key: 'website', label: 'Website', aliases: ['site', 'website', 'url'] },
  { key: 'social_links', label: 'Redes sociais', aliases: ['instagram', 'redes sociais', 'rede social', 'social'] },
  { key: 'prospector_name', label: 'Responsável pela prospecção', aliases: ['prospector', 'responsavel prospeccao', 'vendedor', 'representante'] },
  { key: 'visitor_name', label: 'Responsável pela visita', aliases: ['visitante', 'responsavel visita', 'quem visitou'] },
  { key: 'visit_date', label: 'Data da visita', aliases: ['data visita', 'data da visita', 'visit date'] },
  { key: 'contact_outcome', label: 'Resultado do contato', aliases: ['resultado', 'resultado contato', 'retorno'] },
  { key: 'commercial_status', label: 'Situação comercial informada', aliases: ['situacao', 'status', 'etapa'] },
  { key: 'notes', label: 'Observações', aliases: ['observacoes', 'observações', 'obs', 'notas'] },
  { key: 'source_origin', label: 'Origem da relação', aliases: ['origem', 'fonte', 'lista', 'campanha'] },
];

export type ImportRowDecision =
  | 'new'
  | 'associated_existing'
  | 'duplicate_strong'
  | 'pending_review'
  | 'ignored'
  | 'error';

export interface NormalizedImportRow {
  rowNumber: number;
  companyName: string;
  legalName: string | null;
  tradeName: string | null;
  contactName: string | null;
  taxIdRaw: string | null;
  taxIdType: string | null;
  taxIdNormalized: string | null;
  countryCode: string;
  adminDivision: string | null;
  city: string | null;
  neighborhood: string | null;
  address: string | null;
  postalCode: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  segment: string | null;
  website: string | null;
  socialLinks: string | null;
  prospectorName: string | null;
  visitorName: string | null;
  visitDate: string | null;
  contactOutcome: string | null;
  commercialStatus: string | null;
  notes: string | null;
  sourceOrigin: string | null;
  hasHistoricalVisit: boolean;
}

export interface ExistingEntityFingerprint {
  id: string;
  kind: 'lead' | 'business';
  companyName: string;
  countryCode: string;
  taxIdType: string | null;
  taxIdNormalized: string | null;
  city: string | null;
  phoneDigits: string | null;
}

export interface DeduplicationResult {
  decision: ImportRowDecision;
  matchedLeadId: string | null;
  matchedBusinessId: string | null;
  reason: string | null;
}

export function normalizeTextKey(value: string | null | undefined): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Preserva zeros iniciais de documentos, telefones e CEPs mantendo sempre como string.
 */
export function cleanPreservingLeadingZeros(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  return str.length > 0 ? str : null;
}

/**
 * Proteção contra CSV Injection (fórmulas =, +, -, @, tab, CR) em exportações.
 */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const escaped = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n;]/.test(escaped)) {
    return `"${escaped.replace(/"/g, '""')}"`;
  }
  return escaped;
}

export function detectColumnMapping(headers: string[]): Partial<Record<CommercialImportFieldKey, string>> {
  const mapping: Partial<Record<CommercialImportFieldKey, string>> = {};
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeTextKey(h) }));

  for (const field of COMMERCIAL_IMPORT_FIELDS) {
    const match = normalizedHeaders.find(
      (h) => field.aliases.includes(h.norm) || h.norm === normalizeTextKey(field.label),
    );
    if (match) {
      mapping[field.key] = match.raw;
    }
  }
  return mapping;
}

export function normalizeTaxId(raw: string | null, explicitType: string | null, countryCode: string): {
  type: string | null;
  normalized: string | null;
} {
  if (!raw) return { type: explicitType, normalized: null };
  const trimmed = raw.trim();
  if (countryCode.toUpperCase() === 'BR') {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length === 14) return { type: explicitType || 'cnpj', normalized: digits };
    if (digits.length === 11) return { type: explicitType || 'cpf', normalized: digits };
    return { type: explicitType || null, normalized: digits || null };
  }
  const alnum = trimmed.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return { type: explicitType || 'foreign_tax_id', normalized: alnum || null };
}

/**
 * Deduplicação conservadora:
 * - Sinal forte: (country_code + tax_id_normalized) igual (preserva filiais distintas pois CNPJ tem 14 dígitos completos!).
 * - Sinal fraco/duvidoso: mesmo nome normalizado + mesma cidade OU mesmo telefone sem documento fiscal forte -> pending_review (NUNCA mescla automaticamente).
 */
export function classifyImportRowDuplication(
  row: NormalizedImportRow,
  existingEntities: ExistingEntityFingerprint[],
  seenInBatch: ExistingEntityFingerprint[],
): DeduplicationResult {
  const all = [...existingEntities, ...seenInBatch];
  const rowNameNorm = normalizeTextKey(row.companyName);
  const rowCityNorm = normalizeTextKey(row.city);
  const rowPhoneDigits = (row.whatsapp || row.phone || '').replace(/\D/g, '');

  // 1. Sinal forte por identificação fiscal completa (preserva filiais distintas com sufixo diferente)
  if (row.taxIdNormalized && row.taxIdNormalized.length >= 8) {
    const strong = all.find(
      (e) =>
        e.countryCode.toUpperCase() === row.countryCode.toUpperCase() &&
        e.taxIdNormalized === row.taxIdNormalized,
    );
    if (strong) {
      if (strong.kind === 'business') {
        return {
          decision: 'associated_existing',
          matchedLeadId: null,
          matchedBusinessId: strong.id,
          reason: 'Identificação fiscal corresponde a empresa já cadastrada na plataforma.',
        };
      }
      return {
        decision: 'duplicate_strong',
        matchedLeadId: strong.id.startsWith('batch:') ? null : strong.id,
        matchedBusinessId: null,
        reason: strong.id.startsWith('batch:')
          ? 'Identificação fiscal duplicada dentro do mesmo lote.'
          : 'Identificação fiscal já existente em commercial_leads.',
      };
    }
  }

  // 2. Sinal fraco / duvidoso -> encaminhar para revisão manual sem fusão automática
  const weak = all.find((e) => {
    const sameNameAndCity =
      rowNameNorm.length >= 3 &&
      normalizeTextKey(e.companyName) === rowNameNorm &&
      (!rowCityNorm || !e.city || normalizeTextKey(e.city) === rowCityNorm);
    const samePhone = rowPhoneDigits.length >= 10 && e.phoneDigits === rowPhoneDigits;
    return sameNameAndCity || samePhone;
  });

  if (weak) {
    return {
      decision: 'pending_review',
      matchedLeadId: weak.kind === 'lead' && !weak.id.startsWith('batch:') ? weak.id : null,
      matchedBusinessId: weak.kind === 'business' ? weak.id : null,
      reason: 'Possível correspondência por nome/cidade ou telefone; encaminhado para revisão manual.',
    };
  }

  return {
    decision: 'new',
    matchedLeadId: null,
    matchedBusinessId: null,
    reason: null,
  };
}

export function generateImportTemplateCsv(): string {
  const headers = COMMERCIAL_IMPORT_FIELDS.map((f) => sanitizeCsvCell(f.label)).join(';');
  const example = [
    'Exemplo Comercio Ltda',
    'Exemplo Comercio e Servicos Ltda',
    'Exemplo Comercio',
    'Maria Souza',
    '01.234.567/0001-89',
    'cnpj',
    'BR',
    'BA',
    'Feira de Santana',
    'Centro',
    'Av. Getulio Vargas, 100',
    '44001-000',
    '(75) 3221-0000',
    '(75) 99999-0000',
    'contato@exemplo.com.br',
    'Comercio',
    'https://exemplo.com.br',
    '@exemplocomercio',
    'Eduardo',
    '',
    '',
    '',
    'identificada',
    'Lista sintetica de exemplo',
    'planilha_modelo',
  ]
    .map(sanitizeCsvCell)
    .join(';');
  return `${headers}\n${example}\n`;
}

