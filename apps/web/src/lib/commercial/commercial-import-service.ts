'use server';

import { crmRows, crmRecord, crmText, crmNullableText, crmRequiredText, crmInteger } from './crm-read-values';
import { requireCrmPilotActor } from './crm-pilot-access';
import { buildImportedLeadPayload } from './commercial-import-persistence';
import { dedupeKeyKey } from './commercial-secrets';

import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import type { createServiceRoleClient } from '@/lib/supabase/service-role';
import {
  classifyImportRowDuplication,
  cleanPreservingLeadingZeros,
  COMMERCIAL_IMPORT_LIMITS,
  detectColumnMapping,
  normalizeTaxId,
  type CommercialImportFieldKey,
  type ExistingEntityFingerprint,
  type ImportRowDecision,
  type NormalizedImportRow,
} from './commercial-import-domain';

export interface CommercialImportPreviewRow {
  rowNumber: number;
  normalized: NormalizedImportRow;
  decision: ImportRowDecision;
  reason: string | null;
  matchedLeadId: string | null;
  matchedBusinessId: string | null;
  selectedByDefault: boolean;
}

export interface CommercialImportPreviewResult {
  fileName: string;
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  mapping: Partial<Record<CommercialImportFieldKey, string>>;
  fileChecksumSha256: string;
  rows: CommercialImportPreviewRow[];
  counts: {
    total: number;
    new: number;
    associated_existing: number;
    duplicate_strong: number;
    pending_review: number;
    error: number;
  };
}

async function resolveImportActorContext(territoryId?: string | null) {
  const actor = await requireCrmPilotActor();
  const resolvedTerritoryId = territoryId || (actor.authorizedTerritoryIds.length === 1 ? actor.authorizedTerritoryIds[0] : null);
  if (!resolvedTerritoryId || !actor.authorizedTerritoryIds.includes(resolvedTerritoryId)) {
    throw new Error('FORBIDDEN: Selecione uma região sede autorizada para importar.');
  }
  return { ...actor, territoryId: resolvedTerritoryId };
}

function readFormText(formData: FormData, key: string, fallback = ''): string {
  const value = formData.get(key);
  if (value === null || value === '') return fallback;
  if (typeof value !== 'string') throw new Error(`Campo inválido: ${key}.`);
  return value;
}

function parseWorkbookSafe(buffer: Buffer, fileName: string, requestedSheet?: string | null) {
  if (buffer.byteLength <= 0 || buffer.byteLength > COMMERCIAL_IMPORT_LIMITS.maxFileSizeBytes) {
    throw new Error('Arquivo vazio ou acima do limite permitido de 10 MB.');
  }
  const lower = fileName.toLowerCase();
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv')) {
    throw new Error('Formato não suportado. Envie arquivos XLSX ou CSV.');
  }

  // raw: true + cellFormula: false garante preservação de zeros iniciais e não execução de fórmulas/macros
  const workbook = XLSX.read(buffer, {
    type: 'buffer',
    raw: true,
    cellFormula: false,
    cellHTML: false,
    sheetRows: COMMERCIAL_IMPORT_LIMITS.maxRowsPerBatch + 2,
  });

  const sheetNames = workbook.SheetNames || [];
  if (sheetNames.length === 0) {
    throw new Error('Nenhuma aba encontrada na planilha.');
  }
  const activeSheet = requestedSheet && sheetNames.includes(requestedSheet) ? requestedSheet : sheetNames[0]!;
  const sheet = workbook.Sheets[activeSheet];
  if (!sheet) {
    throw new Error('Aba selecionada não encontrada na planilha.');
  }
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  if (rawRows.length > COMMERCIAL_IMPORT_LIMITS.maxRowsPerBatch) {
    throw new Error(`Limite máximo de ${COMMERCIAL_IMPORT_LIMITS.maxRowsPerBatch} linhas por lote excedido.`);
  }

  const headers = rawRows.length > 0 ? Object.keys(rawRows[0]!) : [];
  return { sheetNames, activeSheet, headers, rawRows };
}

function buildNormalizedRow(
  raw: Record<string, unknown>,
  rowNumber: number,
  mapping: Partial<Record<CommercialImportFieldKey, string>>,
  defaults: { countryCode?: string; adminDivision?: string; city?: string; sourceOrigin?: string },
): { normalized: NormalizedImportRow; error: string | null } {
  const get = (key: CommercialImportFieldKey) => {
    const col = mapping[key];
    return col ? cleanPreservingLeadingZeros(raw[col]) : null;
  };

  const companyName = get('company_name') || get('trade_name') || get('legal_name') || '';
  const rawCountry = (get('country_code') || defaults.countryCode || 'BR').trim().toUpperCase();
  const countryCode = ['BR', 'BRA', 'BRASIL', 'BRAZIL'].includes(rawCountry) ? 'BR' : rawCountry;
  const tax = normalizeTaxId(get('tax_id'), get('tax_id_type'), countryCode);
  const visitorName = get('visitor_name');
  const visitDate = get('visit_date');
  const contactOutcome = get('contact_outcome');

  const normalized: NormalizedImportRow = {
    rowNumber,
    companyName,
    legalName: get('legal_name'),
    tradeName: get('trade_name'),
    contactName: get('contact_name'),
    taxIdRaw: get('tax_id'),
    taxIdType: tax.type,
    taxIdNormalized: tax.normalized,
    countryCode,
    adminDivision: get('admin_division') || defaults.adminDivision || null,
    city: get('city') || defaults.city || null,
    neighborhood: get('neighborhood'),
    address: get('address'),
    postalCode: get('postal_code'),
    phone: get('phone'),
    whatsapp: get('whatsapp'),
    email: get('email')?.toLowerCase() || null,
    segment: get('segment'),
    website: get('website'),
    socialLinks: get('social_links'),
    prospectorName: get('prospector_name'),
    visitorName,
    visitDate,
    contactOutcome,
    commercialStatus: get('commercial_status'),
    notes: get('notes'),
    sourceOrigin: get('source_origin') || defaults.sourceOrigin || null,
    hasHistoricalVisit: Boolean(visitorName || visitDate || contactOutcome),
  };

  if (countryCode !== 'BR') return { normalized, error: 'Importação internacional ainda não habilitada.' };
  if (normalized.taxIdRaw && ![11, 14].includes(normalized.taxIdNormalized?.length || 0)) return { normalized, error: 'CPF/CNPJ com quantidade de dígitos inválida; revise a planilha.' };
  if (!companyName || companyName.length < 2) {
    return { normalized, error: 'Nome da empresa ausente ou inválido.' };
  }
  return { normalized, error: null };
}

async function loadExistingFingerprints(
  adminDb: NonNullable<ReturnType<typeof createServiceRoleClient>>,
  tenantId: string,
): Promise<ExistingEntityFingerprint[]> {
  const leadRows: Array<Record<string, unknown>> = [];
  const businessRows: Array<Record<string, unknown>> = [];
  // PostgREST frequently caps each response at 1000 rows. Page both tables.
  for (let from = 0; ; from += 500) {
    const { data, error } = await adminDb.from('commercial_leads')
      .select('id, company_name, country_code, tax_id_type, tax_id_normalized, city, contact_phone, contact_whatsapp')
      .eq('tenant_id', tenantId).order('id').range(from, from + 499);
    if (error) throw new Error(error.message);
    const page = crmRows(data);
    leadRows.push(...page);
    if (page.length < 500) break;
  }
  for (let from = 0; ; from += 500) {
    const { data, error } = await adminDb.from('businesses')
      .select('id, name, cnpj, cnpj_cpf, phone, whatsapp, business_locations!fk_bus_loc_business(city)')
      .eq('tenant_id', tenantId).order('id').range(from, from + 499);
    if (error) throw new Error(error.message);
    const page = crmRows(data);
    businessRows.push(...page);
    if (page.length < 500) break;
  }

  const fingerprints: ExistingEntityFingerprint[] = [];

  for (const l of leadRows) {
    fingerprints.push({
      id: crmRequiredText(l.id, 'lead_id'),
      kind: 'lead',
      companyName: crmText(l.company_name),
      countryCode: crmText(l.country_code, 'BR'),
      taxIdType: crmNullableText(l.tax_id_type),
      taxIdNormalized: crmNullableText(l.tax_id_normalized),
      city: crmNullableText(l.city),
      phoneDigits: (crmText(l.contact_whatsapp) || crmText(l.contact_phone)).replace(/\D/g, '') || null,
    });
  }

  for (const b of businessRows) {
    const cnpjDigits = (crmText(b.cnpj_cpf) || crmText(b.cnpj)).replace(/\D/g, '') || null;
    const locations = crmRows(b.business_locations);
    const cities = Array.from(new Set(locations.map(l => crmText(l.city)).filter(Boolean)));
    fingerprints.push({
      id: crmRequiredText(b.id, 'business_id'),
      kind: 'business',
      companyName: crmText(b.name),
      countryCode: 'BR',
      taxIdType: cnpjDigits ? (cnpjDigits.length === 14 ? 'cnpj' : 'cpf') : null,
      taxIdNormalized: cnpjDigits,
      city: cities.length === 1 ? cities[0]! : null,
      phoneDigits: (crmText(b.whatsapp) || crmText(b.phone)).replace(/\D/g, '') || null,
    });
  }

  return fingerprints;
}

/**
 * Pré-visualização 100% somente leitura: NÃO grava nenhum registro comercial.
 */
export async function previewCommercialImportAction(formData: FormData): Promise<{
  success: boolean;
  data?: CommercialImportPreviewResult;
  error?: string;
}> {
  try {
    const territoryId = readFormText(formData, 'territoryId').trim() || null;
    const ctx = await resolveImportActorContext(territoryId);
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return { success: false, error: 'Selecione um arquivo XLSX ou CSV.' };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileChecksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const requestedSheet = readFormText(formData, 'sheetName').trim() || null;
    const customMappingRaw = readFormText(formData, 'mappingJson').trim();

    const parsed = parseWorkbookSafe(buffer, file.name, requestedSheet);
    const mapping: Partial<Record<CommercialImportFieldKey, string>> = customMappingRaw
      ? (JSON.parse(customMappingRaw) as Partial<Record<CommercialImportFieldKey, string>>)
      : detectColumnMapping(parsed.headers);

    const defaults = {
      countryCode: readFormText(formData, 'defaultCountry', 'BR'),
      adminDivision: readFormText(formData, 'defaultState').trim() || undefined,
      city: readFormText(formData, 'defaultCity').trim() || undefined,
      sourceOrigin: readFormText(formData, 'sourceOrigin', 'planilha_comercial').trim(),
    };

    const existing = await loadExistingFingerprints(ctx.adminDb, ctx.tenantId);
    const seenInBatch: ExistingEntityFingerprint[] = [];
    const rows: CommercialImportPreviewRow[] = [];
    const counts = { total: 0, new: 0, associated_existing: 0, duplicate_strong: 0, pending_review: 0, error: 0 };

    parsed.rawRows.forEach((raw, idx) => {
      const rowNumber = idx + 2;
      counts.total += 1;
      const { normalized, error } = buildNormalizedRow(raw, rowNumber, mapping, defaults);
      if (error) {
        counts.error += 1;
        rows.push({
          rowNumber,
          normalized,
          decision: 'error',
          reason: error,
          matchedLeadId: null,
          matchedBusinessId: null,
          selectedByDefault: false,
        });
        return;
      }

      const dedup = classifyImportRowDuplication(normalized, existing, seenInBatch);
      counts[dedup.decision === 'ignored' ? 'duplicate_strong' : dedup.decision] += 1;

      if (dedup.decision === 'new') {
        seenInBatch.push({
          id: `batch:${rowNumber}`,
          kind: 'lead',
          companyName: normalized.companyName,
          countryCode: normalized.countryCode,
          taxIdType: normalized.taxIdType,
          taxIdNormalized: normalized.taxIdNormalized,
          city: normalized.city,
          phoneDigits: (normalized.whatsapp || normalized.phone || '').replace(/\D/g, '') || null,
        });
      }

      rows.push({
        rowNumber,
        normalized,
        decision: dedup.decision,
        reason: dedup.reason,
        matchedLeadId: dedup.matchedLeadId,
        matchedBusinessId: dedup.matchedBusinessId,
        selectedByDefault: dedup.decision === 'new',
      });
    });

    return {
      success: true,
      data: {
        fileName: file.name,
        sheetNames: parsed.sheetNames,
        activeSheet: parsed.activeSheet,
        headers: parsed.headers,
        mapping,
        fileChecksumSha256,
        rows,
        counts,
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao gerar prévia da importação.' };
  }
}

/**
 * Gravação definitiva: revalida permissões e arquivo no servidor com idempotência.
 * Nunca cria anunciantes ativos (businesses), contratos, reservas ou comissões.
 */
export async function commitCommercialImportAction(formData: FormData): Promise<{
  success: boolean;
  batchId?: string;
  summary?: { imported: number; associated: number; duplicates: number; pendingReview: number; ignored: number; errors: number };
  error?: string;
}> {
  try {
    const territoryId = readFormText(formData, 'territoryId').trim() || null;
    const idempotencyKey = readFormText(formData, 'idempotencyKey').trim();
    if (!idempotencyKey) {
      return { success: false, error: 'Chave de idempotência obrigatória para confirmação.' };
    }

    const ctx = await resolveImportActorContext(territoryId);
    const hashKey = dedupeKeyKey();
    const { data: existingBatchRaw, error: existingBatchErr }: { data: unknown; error: { message: string } | null } = await ctx.adminDb
      .from('commercial_import_batches')
      .select('id, status, author_user_id, territory_id, imported_count, associated_count, duplicate_count, pending_review_count, ignored_count, error_count')
      .eq('tenant_id', ctx.tenantId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingBatchErr) throw new Error(existingBatchErr.message);
    if (existingBatchRaw != null) {
      const existingBatch = crmRecord(existingBatchRaw);
      if (existingBatch.author_user_id !== ctx.userId || existingBatch.territory_id !== ctx.territoryId) throw new Error('Chave de lote fora do escopo.');
      if (!['completed', 'completed_with_errors'].includes(crmRequiredText(existingBatch.status, 'batch_status'))) throw new Error('Lote não concluído; confira o histórico antes de reenviar.');
      return {
        success: true,
        batchId: crmRequiredText(existingBatch.id, 'batch_id'),
        summary: {
          imported: crmInteger(existingBatch.imported_count, 'imported_count'),
          associated: crmInteger(existingBatch.associated_count, 'associated_count'),
          duplicates: crmInteger(existingBatch.duplicate_count, 'duplicate_count'),
          pendingReview: crmInteger(existingBatch.pending_review_count, 'pending_review_count'),
          ignored: crmInteger(existingBatch.ignored_count, 'ignored_count'),
          errors: crmInteger(existingBatch.error_count, 'error_count'),
        },
      };
    }

    const preview = await previewCommercialImportAction(formData);
    if (!preview.success || !preview.data) {
      return { success: false, error: preview.error || 'Falha na revalidação do arquivo.' };
    }

    const selectedRowsRaw = readFormText(formData, 'selectedRowNumbersJson').trim();
    const selectedSet = selectedRowsRaw ? new Set<number>(JSON.parse(selectedRowsRaw) as number[]) : null;
    const sourceOrigin = readFormText(formData, 'sourceOrigin', 'planilha_comercial').trim();

    const { data: batch, error: batchErr } = await ctx.adminDb
      .from('commercial_import_batches')
      .insert({
        tenant_id: ctx.tenantId,
        territory_id: ctx.territoryId,
        author_user_id: ctx.userId,
        source_origin: sourceOrigin,
        file_name: preview.data.fileName,
        sheet_name: preview.data.activeSheet,
        file_checksum_sha256: preview.data.fileChecksumSha256,
        idempotency_key: idempotencyKey,
        column_mapping: preview.data.mapping,
        total_rows: preview.data.rows.length,
        status: 'processing',
      })
      .select('id')
      .single();

    if (batchErr || !batch) {
      return { success: false, error: batchErr?.message || 'Não foi possível criar o lote de importação.' };
    }

    const batchId = crmRequiredText(crmRecord(batch).id, 'batch_id');

    let imported = 0;
    let associated = 0;
    let duplicates = 0;
    let pendingReview = 0;
    let ignored = 0;
    let errors = 0;

    for (const row of preview.data.rows) {
      const isSelected = selectedSet ? selectedSet.has(row.rowNumber) : row.selectedByDefault;
      const rowChecksum = crypto
        .createHash('sha256')
        .update(JSON.stringify(row.normalized))
        .digest('hex');

      const historicalVisitPayload = row.normalized.hasHistoricalVisit
        ? {
            imported_by_user_id: ctx.userId,
            declared_visitor_name: row.normalized.visitorName,
            declared_visit_date: row.normalized.visitDate,
            declared_outcome: row.normalized.contactOutcome,
            validation_status: 'pending_validation',
          }
        : null;

      let finalDecision: ImportRowDecision = row.decision;
      let errMsg: string | null = row.decision === 'error' ? row.reason : null;

      if (!isSelected && row.decision === 'new') {
        finalDecision = 'ignored';
        ignored += 1;
      } else if (row.decision === 'new') {
        const leadPayload = buildImportedLeadPayload(row.normalized, hashKey, preview.data.fileChecksumSha256, preview.data.activeSheet);
        const rpcResponse = await ctx.adminDb.rpc('commercial_import_create_lead', {
          p_tenant_id: ctx.tenantId,
          p_batch_id: batchId,
          p_actor_user_id: ctx.userId,
          p_lead: leadPayload,
          p_row: {
            row_number: row.rowNumber,
            row_checksum_sha256: rowChecksum,
            normalized_payload: row.normalized,
            historical_visit_payload: historicalVisitPayload,
          },
        });
        const leadId: unknown = rpcResponse.data;
        const leadErr = rpcResponse.error;
        if (!leadErr && (typeof leadId !== 'string' || !leadId.trim())) {
          throw new Error('Retorno de importação inesperado; confira o histórico do lote antes de repetir.');
        }
        if (leadErr) {
          // A canonical key collision (e.g. shared email or concurrent import)
          // is never an automatic merge. Persist a review/error row instead.
          finalDecision = leadErr?.code === '23505' ? 'pending_review' : 'error';
          errMsg = finalDecision === 'pending_review' ? 'Possível duplicidade; requer conferência.' : (leadErr?.message || 'Falha ao gravar lead.');
          if (finalDecision === 'pending_review') pendingReview += 1;
          else errors += 1;
        } else {
          imported += 1;
          // The RPC persists prospect and provenance atomically.
          continue;
        }
      } else if (row.decision === 'associated_existing') {
        associated += 1;
      } else if (row.decision === 'duplicate_strong') {
        duplicates += 1;
      } else if (row.decision === 'pending_review') {
        pendingReview += 1;
      } else {
        errors += 1;
      }

      const canReviewVisit = finalDecision === 'duplicate_strong' && !!row.matchedLeadId && !!historicalVisitPayload;
      const { error: rowWriteError } = await ctx.adminDb.from('commercial_import_rows').insert({
        tenant_id: ctx.tenantId,
        batch_id: batchId,
        row_number: row.rowNumber,
        row_checksum_sha256: rowChecksum,
        normalized_payload: row.normalized,
        decision: finalDecision,
        matched_lead_id: row.matchedLeadId,
        matched_business_id: row.matchedBusinessId,
        created_lead_id: null,
        historical_visit_payload: historicalVisitPayload,
        historical_visit_status: canReviewVisit ? 'pending_validation' : 'none',
        error_message: errMsg,
      });
      if (rowWriteError) {
        await ctx.adminDb.from('commercial_import_batches').update({ status: 'failed', completed_at: new Date().toISOString() }).eq('id', batchId).eq('tenant_id', ctx.tenantId);
        throw new Error('Lote interrompido: ' + rowWriteError.message);
      }
    }

    const { error: finishError } = await ctx.adminDb
      .from('commercial_import_batches')
      .update({
        imported_count: imported,
        associated_count: associated,
        duplicate_count: duplicates,
        pending_review_count: pendingReview,
        ignored_count: ignored,
        error_count: errors,
        status: errors > 0 ? 'completed_with_errors' : 'completed',
        completed_at: new Date().toISOString(),
      })
      .eq('id', batchId).eq('tenant_id', ctx.tenantId);
    if (finishError) throw new Error(finishError.message);

    return {
      success: true,
      batchId,
      summary: { imported, associated, duplicates, pendingReview, ignored, errors },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao confirmar importação.' };
  }
}

export async function listCommercialImportBatchesAction(): Promise<{
  success: boolean;
  data?: Array<Record<string, unknown>>;
  error?: string;
}> {
  try {
    const ctx = await resolveImportActorContext(null);
    const { data, error } = await ctx.adminDb
      .from('commercial_import_batches')
      .select('*')
      .eq('tenant_id', ctx.tenantId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) return { success: false, error: error.message };
    return { success: true, data: (data || []) as Array<Record<string, unknown>> };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao listar lotes.' };
  }
}

