import { buildZipArchive, type ZipEntryInput } from './zip-archive';

export const MAX_EXCEL_FILE_BYTES = 1 * 1024 * 1024; // 1 MB
export const MAX_ZIP_ENTRIES = 64;
export const MAX_ENTRY_UNCOMPRESSED_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_TOTAL_UNCOMPRESSED_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_COMPRESSION_RATIO = 50;
export const MAX_EXCEL_ROWS = 50;
export const MAX_EXCEL_COLS = 40;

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
  { field: 'cnpj_cpf', label: 'CNPJ / CPF', aliases: ['cnpj_cpf', 'cnpj', 'cpf', 'documento'], example: '01.234.567/0001-89' },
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
  { field: 'postal_code', label: 'CEP', aliases: ['postal_code', 'cep'], example: '01310-100' },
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
  'financial_status',
  'slug',
  '__proto__',
  'constructor',
  'prototype',
]);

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
  ignoredFormulaColumns?: string[];
}

export function sanitizeBusinessDetailsPayload(
  raw: Record<string, unknown>,
): Partial<Record<AllowedBusinessImportField, string>> {
  const clean: Partial<Record<AllowedBusinessImportField, string>> = Object.create(null) as Partial<
    Record<AllowedBusinessImportField, string>
  >;
  const allowedSet = new Set(ALLOWED_EXCEL_FIELD_SPECS.map((s) => s.field));

  for (const key of Object.keys(raw)) {
    if (PROTECTED_EXCEL_KEYS.has(key)) continue;
    if (!allowedSet.has(key as AllowedBusinessImportField)) continue;
    const value = raw[key];
    if (typeof value !== 'string') continue;
    const trimmed = value.trim();
    if (!trimmed) continue; // Nunca sobrescrever campo existente com vazio
    if (isDangerousFormulaText(trimmed)) continue;
    if (key === 'state') {
      clean[key] = trimmed.toUpperCase().slice(0, 2);
    } else {
      clean[key as AllowedBusinessImportField] = trimmed.slice(0, 4000);
    }
  }
  return { ...clean };
}

function isDangerousFormulaText(val: string): boolean {
  if (!val) return false;
  const first = val[0];
  if (first === '=') return true;
  if (first === '@' && /^@[A-Z_]+\(/i.test(val)) return true;
  if ((first === '+' || first === '-') && /^[+-][A-Z_]+\(/i.test(val)) return true;
  return false;
}

// ============================================================================
// Leitor ZIP endurecido (anti-ZIP-bomb, sem dependências com CVEs)
// ============================================================================

interface ZipCentralEntry {
  name: string;
  method: number;
  flags: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

function readZipCentralDirectory(bytes: Uint8Array): {
  entries?: ZipCentralEntry[];
  error?: string;
} {
  if (bytes.byteLength < 22) {
    return { error: 'Arquivo ZIP/XLSX truncado ou inválido.' };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    return { error: 'Assinatura ZIP inválida (EOCD ausente).' };
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  if (totalEntries > MAX_ZIP_ENTRIES) {
    return {
      error: `Arquivo XLSX excede o limite de segurança de ${MAX_ZIP_ENTRIES} entradas internas.`,
    };
  }

  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset >= bytes.byteLength) {
    return { error: 'Diretório central ZIP inválido.' };
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const entries: ZipCentralEntry[] = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) {
      return { error: 'Cabeçalho ZIP corrompido.' };
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    if (cursor + 46 + nameLen > bytes.byteLength) {
      return { error: 'Entrada ZIP fora dos limites.' };
    }
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLen));

    if ((flags & 1) !== 0) {
      return { error: 'Arquivos protegidos por senha ou criptografados não são aceitos.' };
    }
    if (method !== 0 && method !== 8) {
      return { error: `Método de compressão não suportado (${method}) em ${name}.` };
    }
    if (uncompressedSize > MAX_ENTRY_UNCOMPRESSED_BYTES) {
      return { error: `Entrada interna "${name}" excede o limite descompactado de 2 MB.` };
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO) {
      return { error: `Razão de compressão suspeita detectada em "${name}" (proteção anti-ZIP-bomb).` };
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      return { error: 'Tamanho total descompactado excede o limite de segurança de 4 MB.' };
    }

    entries.push({
      name,
      method,
      flags,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return { entries };
}

async function inflateRawBounded(
  compressed: Uint8Array,
  maxBytes: number,
): Promise<Uint8Array> {
  if (typeof DecompressionStream !== 'undefined') {
    const stream = new DecompressionStream('deflate-raw');
    const writer = stream.writable.getWriter();
    const reader = stream.readable.getReader();

    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const writePromise = writer.write(copy).then(() => writer.close());

    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => undefined);
            throw new Error('Conteúdo descompactado excedeu o limite de memória (anti-ZIP-bomb).');
          }
          chunks.push(value);
        }
      }
      await writePromise;
    } catch (err) {
      await reader.cancel().catch(() => undefined);
      throw err;
    }

    const out = new Uint8Array(total);
    let pos = 0;
    for (const chunk of chunks) {
      out.set(chunk, pos);
      pos += chunk.byteLength;
    }
    return out;
  }

  throw new Error('Ambiente sem suporte a descompressão deflate-raw segura.');
}

async function extractZipEntryBytes(
  bytes: Uint8Array,
  entry: ZipCentralEntry,
): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;
  if (offset + 30 > bytes.byteLength || view.getUint32(offset, true) !== 0x04034b50) {
    throw new Error(`Local header inválido para ${entry.name}.`);
  }
  const nameLen = view.getUint16(offset + 26, true);
  const extraLen = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.byteLength) {
    throw new Error(`Dados truncados para ${entry.name}.`);
  }

  const slice = bytes.subarray(dataStart, dataEnd);
  if (entry.method === 0) {
    if (slice.byteLength > MAX_ENTRY_UNCOMPRESSED_BYTES) {
      throw new Error(`Entrada ${entry.name} excede 2 MB.`);
    }
    return slice;
  }
  return inflateRawBounded(slice, MAX_ENTRY_UNCOMPRESSED_BYTES);
}

// ============================================================================
// Parser linear XML (sem ReDoS, sem XXE, sem execução de fórmulas)
// ============================================================================

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function assertSafeXml(xml: string, entryName: string): void {
  const head = xml.slice(0, 2048).toUpperCase();
  if (head.includes('<!DOCTYPE') || head.includes('<!ENTITY')) {
    throw new Error(`Declaração XML insegura (DOCTYPE/ENTITY) rejeitada em ${entryName}.`);
  }
}

function readAttr(tagAttrs: string, attrName: string): string | null {
  const needle = `${attrName}="`;
  const idx = tagAttrs.indexOf(needle);
  if (idx !== -1) {
    const start = idx + needle.length;
    const end = tagAttrs.indexOf('"', start);
    if (end !== -1) return tagAttrs.slice(start, end);
  }
  const singleNeedle = `${attrName}='`;
  const sIdx = tagAttrs.indexOf(singleNeedle);
  if (sIdx !== -1) {
    const start = sIdx + singleNeedle.length;
    const end = tagAttrs.indexOf("'", start);
    if (end !== -1) return tagAttrs.slice(start, end);
  }
  return null;
}

function colRefToIndex(ref: string): number {
  let col = 0;
  for (let i = 0; i < ref.length; i++) {
    const ch = ref.charCodeAt(i);
    if (ch >= 65 && ch <= 90) {
      col = col * 26 + (ch - 64);
    } else if (ch >= 97 && ch <= 122) {
      col = col * 26 + (ch - 96);
    } else {
      break;
    }
  }
  return Math.max(0, col - 1);
}

function extractTagTextLinear(xmlChunk: string, tagName: string): string {
  const openPrefix = `<${tagName}`;
  const closeTag = `</${tagName}>`;
  let out = '';
  let pos = 0;
  while (pos < xmlChunk.length) {
    const start = xmlChunk.indexOf(openPrefix, pos);
    if (start === -1) break;
    const nextChar = xmlChunk[start + openPrefix.length];
    if (nextChar !== '>' && nextChar !== ' ' && nextChar !== '\t' && nextChar !== '\n') {
      pos = start + openPrefix.length;
      continue;
    }
    const gt = xmlChunk.indexOf('>', start);
    if (gt === -1) break;
    if (xmlChunk[gt - 1] === '/') {
      pos = gt + 1;
      continue;
    }
    const end = xmlChunk.indexOf(closeTag, gt + 1);
    if (end === -1) break;
    out += decodeXmlEntities(xmlChunk.slice(gt + 1, end));
    pos = end + closeTag.length;
  }
  return out;
}

function parseSharedStringsXml(xml: string): string[] {
  assertSafeXml(xml, 'xl/sharedStrings.xml');
  const items: string[] = [];
  let pos = 0;
  while (pos < xml.length) {
    const start = xml.indexOf('<si', pos);
    if (start === -1) break;
    const nextChar = xml[start + 3];
    if (nextChar !== '>' && nextChar !== ' ') {
      pos = start + 3;
      continue;
    }
    const gt = xml.indexOf('>', start);
    if (gt === -1) break;
    const end = xml.indexOf('</si>', gt + 1);
    if (end === -1) break;
    items.push(extractTagTextLinear(xml.slice(gt + 1, end), 't'));
    pos = end + 5;
  }
  return items;
}

function parseWorksheetXml(
  xml: string,
  sharedStrings: string[],
): { rows: string[][]; hasFormulas: boolean } {
  assertSafeXml(xml, 'sheet.xml');
  const rows: string[][] = [];
  let hasFormulas = false;
  let pos = 0;

  while (pos < xml.length && rows.length < MAX_EXCEL_ROWS) {
    const rStart = xml.indexOf('<row', pos);
    if (rStart === -1) break;
    const nextChar = xml[rStart + 4];
    if (nextChar !== '>' && nextChar !== ' ') {
      pos = rStart + 4;
      continue;
    }
    const rGt = xml.indexOf('>', rStart);
    if (rGt === -1) break;
    if (xml[rGt - 1] === '/') {
      pos = rGt + 1;
      continue;
    }
    const rEnd = xml.indexOf('</row>', rGt + 1);
    if (rEnd === -1) break;

    const rowXml = xml.slice(rGt + 1, rEnd);
    const rowCells: string[] = [];
    let cPos = 0;
    let fallbackCol = 0;

    while (cPos < rowXml.length && rowCells.length < MAX_EXCEL_COLS) {
      const cStart = rowXml.indexOf('<c', cPos);
      if (cStart === -1) break;
      const cNext = rowXml[cStart + 2];
      if (cNext !== '>' && cNext !== ' ') {
        cPos = cStart + 2;
        continue;
      }
      const cGt = rowXml.indexOf('>', cStart);
      if (cGt === -1) break;
      const attrs = rowXml.slice(cStart + 2, cGt);
      const cellRef = readAttr(attrs, 'r');
      const colIdx = cellRef ? colRefToIndex(cellRef) : fallbackCol;
      fallbackCol = colIdx + 1;

      if (rowXml[cGt - 1] === '/') {
        cPos = cGt + 1;
        continue;
      }
      const cEnd = rowXml.indexOf('</c>', cGt + 1);
      if (cEnd === -1) break;

      const cellInner = rowXml.slice(cGt + 1, cEnd);
      const cellType = readAttr(attrs, 't');

      if (cellInner.includes('<f') && (cellInner.includes('<f>') || cellInner.includes('<f '))) {
        hasFormulas = true;
        // Nunca executa fórmulas; ignora células com fórmula
        cPos = cEnd + 4;
        continue;
      }

      let cellValue: string;
      if (cellType === 'inlineStr') {
        cellValue = extractTagTextLinear(cellInner, 't');
      } else {
        const rawVal = extractTagTextLinear(cellInner, 'v');
        if (cellType === 's') {
          const strIdx = Number(rawVal);
          cellValue = Number.isInteger(strIdx) && strIdx >= 0 ? sharedStrings[strIdx] ?? '' : '';
        } else {
          cellValue = rawVal;
        }
      }

      if (colIdx < MAX_EXCEL_COLS) {
        rowCells[colIdx] = cellValue;
      }
      cPos = cEnd + 4;
    }

    rows.push(rowCells);
    pos = rEnd + 6;
  }

  return { rows, hasFormulas };
}

function parseFirstSheetName(workbookXml: string): string {
  assertSafeXml(workbookXml, 'xl/workbook.xml');
  const sIdx = workbookXml.indexOf('<sheet ');
  if (sIdx === -1) return 'Dados Anunciante';
  const gt = workbookXml.indexOf('>', sIdx);
  if (gt === -1) return 'Dados Anunciante';
  return decodeXmlEntities(readAttr(workbookXml.slice(sIdx, gt), 'name') || 'Dados Anunciante');
}

function parseCsvText(text: string): string[][] {
  const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delim = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      if (row.length < MAX_EXCEL_COLS) row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      if (row.length < MAX_EXCEL_COLS) row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (rows.length >= MAX_EXCEL_ROWS) break;
    } else {
      field += ch;
    }
  }

  if ((field.length > 0 || row.length > 0) && rows.length < MAX_EXCEL_ROWS) {
    if (row.length < MAX_EXCEL_COLS) row.push(field);
    rows.push(row);
  }

  return rows;
}

export async function parseAdvertiserSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileSizeBytes?: number,
): Promise<ParsedExcelWorkbookResult> {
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

  // Rejeita formato legado binário OLE (.xls antigo)
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0
  ) {
    return {
      success: false,
      error: 'Formato legado .xls não é suportado por segurança. Utilize o modelo .xlsx ou .csv UTF-8.',
      fields: [],
      ignoredProtectedColumns: [],
      unrecognizedColumns: [],
    };
  }

  let rows: string[][];
  let sheetName = 'Planilha';
  let hasSheetFormulas = false;

  const isZip =
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04;

  if (isZip) {
    const cd = readZipCentralDirectory(bytes);
    if (cd.error || !cd.entries) {
      return {
        success: false,
        error: cd.error || 'Falha ao validar estrutura interna do XLSX.',
        fields: [],
        ignoredProtectedColumns: [],
        unrecognizedColumns: [],
      };
    }

    const dangerousEntry = cd.entries.find((e) =>
      /(vbaProject|activeX|embeddings|externalLinks|\.bin$|\.exe$)/i.test(e.name),
    );
    if (dangerousEntry) {
      return {
        success: false,
        error: `Conteúdo ativo, macro ou vínculo externo bloqueado (${dangerousEntry.name}).`,
        fields: [],
        ignoredProtectedColumns: [],
        unrecognizedColumns: [],
      };
    }

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const entryMap = new Map<string, ZipCentralEntry>();
    for (const e of cd.entries) {
      entryMap.set(e.name.replace(/\\/g, '/'), e);
    }

    const sheetEntry =
      entryMap.get('xl/worksheets/sheet1.xml') ||
      cd.entries.find((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name));
    if (!sheetEntry) {
      return {
        success: false,
        error: 'Nenhuma aba de planilha encontrada no arquivo XLSX.',
        fields: [],
        ignoredProtectedColumns: [],
        unrecognizedColumns: [],
      };
    }

    try {
      const workbookEntry = entryMap.get('xl/workbook.xml');
      if (workbookEntry) {
        const wbXml = decoder.decode(await extractZipEntryBytes(bytes, workbookEntry));
        sheetName = parseFirstSheetName(wbXml);
      }

      let sharedStrings: string[] = [];
      const ssEntry = entryMap.get('xl/sharedStrings.xml');
      if (ssEntry) {
        const ssXml = decoder.decode(await extractZipEntryBytes(bytes, ssEntry));
        sharedStrings = parseSharedStringsXml(ssXml);
      }

      const sheetXml = decoder.decode(await extractZipEntryBytes(bytes, sheetEntry));
      const parsedSheet = parseWorksheetXml(sheetXml, sharedStrings);
      rows = parsedSheet.rows;
      hasSheetFormulas = parsedSheet.hasFormulas;
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Falha segura ao ler XML do arquivo XLSX.',
        fields: [],
        ignoredProtectedColumns: [],
        unrecognizedColumns: [],
      };
    }
  } else {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (!text.trim()) {
      return {
        success: false,
        error: 'Arquivo de planilha vazio.',
        fields: [],
        ignoredProtectedColumns: [],
        unrecognizedColumns: [],
      };
    }
    sheetName = 'CSV';
    rows = parseCsvText(text);
  }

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
  const ignoredFormulaColumns: string[] = [];

  const registerPair = (rawHeader: string, rawValue: unknown) => {
    const headerStr = typeof rawHeader === 'string' ? rawHeader.trim() : '';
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

    const val = typeof rawValue === 'string' ? rawValue.trim() : '';
    if (!val) return;
    if (isDangerousFormulaText(val)) {
      ignoredFormulaColumns.push(headerStr);
      return;
    }

    extracted.set(match.field, {
      field: match.field,
      label: match.label,
      value: match.field === 'state' ? val.toUpperCase().slice(0, 2) : val,
      selected: true,
    });
  };

  const firstRow = rows[0] || [];
  const firstColNorm = normalizeKey(firstRow[0] ?? '');
  const secondColNorm = normalizeKey(firstRow[1] ?? '');
  const isVerticalKeyValue =
    firstColNorm === 'campo' ||
    firstColNorm === 'atributo' ||
    secondColNorm === 'valor' ||
    secondColNorm === 'conteudo';

  if (isVerticalKeyValue) {
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i] || [];
      registerPair(row[0] ?? '', row[1] ?? '');
    }
  } else {
    const dataRow = rows[1] || [];
    for (let c = 0; c < firstRow.length; c++) {
      registerPair(firstRow[c] ?? '', dataRow[c] ?? '');
    }
  }

  if (hasSheetFormulas && ignoredFormulaColumns.length === 0) {
    ignoredFormulaColumns.push('células com fórmula XML');
  }

  return {
    success: true,
    sheetName,
    fields: Array.from(extracted.values()),
    ignoredProtectedColumns,
    unrecognizedColumns,
    ignoredFormulaColumns,
  };
}

// ============================================================================
// Gerador OOXML (.xlsx) nativo sem dependências externas
// ============================================================================

function escapeXml(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colIndexToLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function buildXlsxFromAoa(rows: string[][], sheetTitle = 'Dados Anunciante'): Uint8Array {
  const strings: string[] = [];
  const stringMap = new Map<string, number>();

  const intern = (s: string): number => {
    const existing = stringMap.get(s);
    if (existing !== undefined) return existing;
    const idx = strings.length;
    strings.push(s);
    stringMap.set(s, idx);
    return idx;
  };

  const rowXmlParts: string[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    const cellXmls: string[] = [];
    for (let c = 0; c < row.length; c++) {
      const ref = `${colIndexToLetter(c)}${r + 1}`;
      const idx = intern(row[c] ?? '');
      cellXmls.push(`<c r="${ref}" t="s"><v>${idx}</v></c>`);
    }
    rowXmlParts.push(`<row r="${r + 1}">${cellXmls.join('')}</row>`);
  }

  const sharedStringsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">` +
    strings.map((s) => `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join('') +
    `</sst>`;

  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetData>${rowXmlParts.join('')}</sheetData>` +
    `</worksheet>`;

  const workbookXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets><sheet name="${escapeXml(sheetTitle)}" sheetId="1" r:id="rId1"/></sheets>` +
    `</workbook>`;

  const workbookRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>` +
    `</Relationships>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
    `</Relationships>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
    `<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>` +
    `</Types>`;

  const encoder = new TextEncoder();
  const entries: ZipEntryInput[] = [
    { name: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { name: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { name: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { name: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { name: 'xl/sharedStrings.xml', data: encoder.encode(sharedStringsXml) },
    { name: 'xl/worksheets/sheet1.xml', data: encoder.encode(sheetXml) },
  ];

  return buildZipArchive(entries);
}

export function buildAdvertiserExcelTemplateBytes(): Uint8Array {
  const rows: string[][] = [
    ['Campo', 'Valor', 'Exemplo / Orientação'],
    ...ALLOWED_EXCEL_FIELD_SPECS.map((spec) => [spec.label, '', spec.example]),
  ];
  return buildXlsxFromAoa(rows, 'Dados Anunciante');
}
