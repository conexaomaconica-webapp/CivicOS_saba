import * as XLSX from 'xlsx';

export const MAX_EXCEL_FILE_BYTES = 1 * 1024 * 1024; // 1 MB
export const MAX_EXCEL_ROWS = 50;

export type AllowedBusinessImportField =
  | 'name'
  | 'legal_name'
  | 'cnpj_cpf'
  | 'short_description'
  | 'description'
  | 'search_keywords'
  | 'phone'
  | 'whatsapp'
  | 'email'
  | 'website'
  | 'instagram'
  | 'facebook'
  | 'linkedin'
  | 'youtube'
  | 'street'
  | 'number'
  | 'complement'
  | 'neighborhood'
  | 'postal_code'
  | 'city'
  | 'state'
  | 'responsible_name'
  | 'responsible_role'
  | 'responsible_whatsapp'
  | 'responsible_organization'
  | 'seo_title'
  | 'seo_description';

export interface ExcelFieldSpec {
  field: AllowedBusinessImportField;
  label: string;
  aliases: string[];
  example: string;
}

export const ALLOWED_EXCEL_FIELD_SPECS: ExcelFieldSpec[] = [
  { field: 'name', label: 'Nome Fantasia', aliases: ['name', 'nome', 'nome fantasia', 'empresa'], example: 'Confeitaria Acácia' },
  { field: 'legal_name', label: 'Razão Social', aliases: ['legal_name', 'razao social', 'razão social'], example: 'Acácia Alimentos Ltda' },
  { field: 'cnpj_cpf', label: 'CNPJ / CPF', aliases: ['cnpj_cpf', 'cnpj', 'cpf', 'documento'], example: '12.345.678/0001-90' },
  { field: 'short_description', label: 'Descrição Curta', aliases: ['short_description', 'descricao curta', 'descrição curta', 'resumo'], example: 'Atendimento especializado para toda a região.' },
  { field: 'description', label: 'Descrição Completa', aliases: ['description', 'descricao', 'descrição', 'descricao completa', 'descrição completa', 'sobre'], example: 'Empresa com 15 anos de experiência no mercado.' },
  { field: 'search_keywords', label: 'Palavras-chave', aliases: ['search_keywords', 'palavras-chave', 'palavras chave', 'keywords', 'tags'], example: 'consultoria, atendimento, qualidade' },
  { field: 'phone', label: 'Telefone', aliases: ['phone', 'telefone', 'fone'], example: '(75) 3221-0000' },
  { field: 'whatsapp', label: 'WhatsApp', aliases: ['whatsapp', 'zap', 'celular'], example: '(75) 99999-0000' },
  { field: 'email', label: 'E-mail', aliases: ['email', 'e-mail', 'correio'], example: 'contato@empresa.com.br' },
  { field: 'website', label: 'Website', aliases: ['website', 'site', 'url'], example: 'https://www.empresa.com.br' },
  { field: 'instagram', label: 'Instagram', aliases: ['instagram', 'insta'], example: '@empresaoficial' },
  { field: 'facebook', label: 'Facebook', aliases: ['facebook', 'fb'], example: 'https://facebook.com/empresa' },
  { field: 'linkedin', label: 'LinkedIn', aliases: ['linkedin'], example: 'https://linkedin.com/company/empresa' },
  { field: 'youtube', label: 'YouTube', aliases: ['youtube'], example: 'https://youtube.com/@empresa' },
  { field: 'street', label: 'Logradouro / Rua', aliases: ['street', 'rua', 'logradouro', 'endereco', 'endereço'], example: 'Av. Getúlio Vargas' },
  { field: 'number', label: 'Número', aliases: ['number', 'numero', 'número', 'nº'], example: '1200' },
  { field: 'complement', label: 'Complemento', aliases: ['complement', 'complemento'], example: 'Sala 304' },
  { field: 'neighborhood', label: 'Bairro', aliases: ['neighborhood', 'bairro'], example: 'Centro' },
  { field: 'postal_code', label: 'CEP', aliases: ['postal_code', 'cep'], example: '44001-000' },
  { field: 'city', label: 'Cidade', aliases: ['city', 'cidade', 'municipio', 'município'], example: 'Feira de Santana' },
  { field: 'state', label: 'Estado (UF)', aliases: ['state', 'estado', 'uf'], example: 'BA' },
  { field: 'responsible_name', label: 'Responsável', aliases: ['responsible_name', 'responsavel', 'responsável', 'contato principal'], example: 'João Silva' },
  { field: 'responsible_role', label: 'Cargo do Responsável', aliases: ['responsible_role', 'cargo'], example: 'Diretor Comercial' },
  { field: 'responsible_whatsapp', label: 'WhatsApp do Responsável', aliases: ['responsible_whatsapp', 'whatsapp responsavel', 'whatsapp do responsável'], example: '(75) 99999-1111' },
  { field: 'responsible_organization', label: 'Loja / Organização', aliases: ['responsible_organization', 'loja', 'organizacao', 'organização'], example: 'ARLSP Exemplo nº 1' },
  { field: 'seo_title', label: 'Título SEO', aliases: ['seo_title', 'titulo seo', 'título seo', 'meta title'], example: 'Confeitaria Acácia em Feira de Santana' },
  { field: 'seo_description', label: 'Descrição SEO', aliases: ['seo_description', 'descricao seo', 'descrição seo', 'meta description'], example: 'Bolos artesanais e encomendas em Feira de Santana.' },
];

export const PROTECTED_EXCEL_KEYS = new Set<string>([
  'id',
  'tenant_id',
  'business_id',
  'user_id',
  'plan_tier',
  'plan_code',
  'publication_status',
  'is_active',
  'subscriptions',
  'subscription_id',
  'slug',
  '__proto__',
  'constructor',
  'prototype',
]);

function cellToString(cell: unknown): string {
  if (typeof cell === 'string') return cell;
  if (typeof cell === 'number' || typeof cell === 'boolean') return String(cell);
  return '';
}

function normalizeKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ALIAS_TO_FIELD = new Map<string, { field: AllowedBusinessImportField; label: string }>();
for (const spec of ALLOWED_EXCEL_FIELD_SPECS) {
  ALIAS_TO_FIELD.set(normalizeKey(spec.field), { field: spec.field, label: spec.label });
  ALIAS_TO_FIELD.set(normalizeKey(spec.label), { field: spec.field, label: spec.label });
  for (const alias of spec.aliases) {
    ALIAS_TO_FIELD.set(normalizeKey(alias), { field: spec.field, label: spec.label });
  }
}

export interface ParsedExcelFieldEntry {
  field: AllowedBusinessImportField;
  label: string;
  value: string;
  selected: boolean;
}

export interface ParsedExcelWorkbookResult {
  success: boolean;
  error?: string;
  sheetName?: string;
  fields: ParsedExcelFieldEntry[];
  ignoredProtectedColumns: string[];
  unrecognizedColumns: string[];
}

export function sanitizeBusinessDetailsPayload(
  raw: Record<string, unknown>,
): Partial<Record<AllowedBusinessImportField, string>> {
  const clean: Partial<Record<AllowedBusinessImportField, string>> = {};
  const allowedSet = new Set(ALLOWED_EXCEL_FIELD_SPECS.map((s) => s.field));

  for (const [key, value] of Object.entries(raw)) {
    if (PROTECTED_EXCEL_KEYS.has(key)) continue;
    if (!allowedSet.has(key as AllowedBusinessImportField)) continue;
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (!trimmed) continue; // Nunca sobrescrever campo existente com vazio
    if (key === 'state') {
      clean[key as AllowedBusinessImportField] = trimmed.toUpperCase().slice(0, 2);
    } else {
      clean[key as AllowedBusinessImportField] = trimmed.slice(0, 4000);
    }
  }
  return clean;
}

export function parseAdvertiserSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileSizeBytes?: number,
): ParsedExcelWorkbookResult {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const actualSize = fileSizeBytes ?? bytes.byteLength;
  if (actualSize > MAX_EXCEL_FILE_BYTES) {
    return {
      success: false,
      error: `Planilha excede o limite de ${(MAX_EXCEL_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB.`,
      fields: [],
      ignoredProtectedColumns: [],
      unrecognizedColumns: [],
    };
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, {
      type: 'array',
      cellFormula: false,
      cellHTML: false,
      sheetRows: MAX_EXCEL_ROWS,
    });
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? `Falha ao ler planilha: ${err.message}` : 'Planilha inválida.',
      fields: [],
      ignoredProtectedColumns: [],
      unrecognizedColumns: [],
    };
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      success: false,
      error: 'A planilha não possui abas.',
      fields: [],
      ignoredProtectedColumns: [],
      unrecognizedColumns: [],
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    return {
      success: false,
      error: 'Aba principal vazia.',
      fields: [],
      ignoredProtectedColumns: [],
      unrecognizedColumns: [],
    };
  }

  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
  });

  if (rows.length === 0) {
    return {
      success: false,
      error: 'Nenhuma linha encontrada na planilha.',
      fields: [],
      ignoredProtectedColumns: [],
      unrecognizedColumns: [],
    };
  }

  const extracted = new Map<AllowedBusinessImportField, ParsedExcelFieldEntry>();
  const ignoredProtectedColumns: string[] = [];
  const unrecognizedColumns: string[] = [];

  const registerPair = (rawHeader: string, rawValue: unknown) => {
    const headerStr = String(rawHeader ?? '').trim();
    if (!headerStr) return;
    const norm = normalizeKey(headerStr);
    const snake = norm.replace(/\s+/g, '_');

    if (PROTECTED_EXCEL_KEYS.has(norm) || PROTECTED_EXCEL_KEYS.has(snake)) {
      ignoredProtectedColumns.push(headerStr);
      return;
    }

    const match = ALIAS_TO_FIELD.get(norm);
    if (!match) {
      unrecognizedColumns.push(headerStr);
      return;
    }

    const val = cellToString(rawValue).trim();
    if (!val) return; // Nunca sobrescrever com célula vazia

    extracted.set(match.field, {
      field: match.field,
      label: match.label,
      value: match.field === 'state' ? val.toUpperCase().slice(0, 2) : val,
      selected: true,
    });
  };

  // Detecta formato vertical (Campo | Valor) vs formato horizontal (Cabeçalho na linha 1, dados na linha 2)
  const firstRow = rows[0] || [];
  const firstColNorm = normalizeKey(cellToString(firstRow[0]));
  const secondColNorm = normalizeKey(cellToString(firstRow[1]));
  const isVerticalKeyValue =
    firstColNorm === 'campo' ||
    firstColNorm === 'atributo' ||
    secondColNorm === 'valor' ||
    secondColNorm === 'conteudo';

  if (isVerticalKeyValue) {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i] || [];
      registerPair(cellToString(row[0]), row[1]);
    }
  } else {
    const dataRow = rows[1] || [];
    for (let c = 0; c < firstRow.length; c++) {
      registerPair(cellToString(firstRow[c]), dataRow[c]);
    }
  }

  return {
    success: true,
    sheetName: firstSheetName,
    fields: Array.from(extracted.values()),
    ignoredProtectedColumns,
    unrecognizedColumns,
  };
}

export function buildAdvertiserExcelTemplateBytes(): Uint8Array {
  const rows: string[][] = [
    ['Campo', 'Valor', 'Exemplo / Orientação'],
    ...ALLOWED_EXCEL_FIELD_SPECS.map((spec) => [spec.label, '', spec.example]),
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet['!cols'] = [{ wch: 28 }, { wch: 42 }, { wch: 44 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Dados Anunciante');
  const out = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

