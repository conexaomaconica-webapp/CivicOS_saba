'use server';

import crypto from 'node:crypto';
import * as XLSX from 'xlsx';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createServerSideClient } from '@/lib/supabase/server';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import { getProfileAuthorization } from '@/lib/member/profile-access-service';
import { isComCrmPortfolioEnvEnabled } from './feature-flag';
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
  if (!isComCrmPortfolioEnvEnabled()) {
    throw new Error('FEATURE_DISABLED: Importação comercial (COM-2A) desativada por feature flag.');
  }

  const supabase = await createServerSideClient();
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData?.user) {
    throw new Error('UNAUTHORIZED: Sessão expirada ou usuário não autenticado.');
  }

  const host = await getRequestHost();
  const tenantId = await resolveStrictDomainTenantId(supabase, host);
  const profile = await getProfileAuthorization(supabase, authData.user.id);
  const isMaster = String(profile?.role || '').trim().toLowerCase() === 'master';

  const adminDb = createServiceRoleClient();
  if (!adminDb) throw new Error('SERVICE_UNAVAILABLE: Cliente administrativo indisponível.');

  let authorized = isMaster;
  if (!authorized) {
    const { data: grant } = await adminDb
      .from('commercial_access_grants')
      .select('permission')
      .eq('tenant_id', tenantId)
      .eq('user_id', authData.user.id)
      .is('revoked_at', null)
      .in('permission', ['commercial_admin', 'commercial_manage'])
      .maybeSingle();
    authorized = Boolean(grant);
  }
  if (!authorized && territoryId) {
    const { data: member } = await adminDb
      .from('commercial_territory_memberships')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('territory_id', territoryId)
      .eq('user_id', authData.user.id)
      .eq('status', 'active')
      .maybeSingle();
    authorized = Boolean(member);
  }

  if (!authorized) {
    throw new Error('FORBIDDEN: Usuário sem permissão para importação comercial neste escopo.');
  }

  return { userId: authData.user.id, tenantId, adminDb };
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
  const countryCode = (get('country_code') || defaults.countryCode || 'BR').toUpperCase().slice(0, 2);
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

  if (!companyName || companyName.length < 2) {
    return { normalized, error: 'Nome da empresa ausente ou inválido.' };
  }
  return { normalized, error: null };
}

async function loadExistingFingerprints(
  adminDb: NonNullable<ReturnType<typeof createServiceRoleClient>>,
  tenantId: string,
): Promise<ExistingEntityFingerprint[]> {
  const [leadsRes, bizRes] = await Promise.all([
    adminDb
      .from('commercial_leads')
      .select('id, company_name, country_code, tax_id_type, tax_id_normalized, city, contact_phone')
      .eq('tenant_id', tenantId)
      .limit(5000),
    adminDb
      .from('businesses')
      .select('id, name, cnpj, city, phone, whatsapp')
      .eq('tenant_id', tenantId)
      .limit(5000),
  ]);

  const fingerprints: ExistingEntityFingerprint[] = [];

  for (const l of (leadsRes.data || []) as Array<Record<string, unknown>>) {
    fingerprints.push({
      id: String(l.id),
      kind: 'lead',
      companyName: String(l.company_name || ''),
      countryCode: String(l.country_code || 'BR'),
      taxIdType: l.tax_id_type ? String(l.tax_id_type) : null,
      taxIdNormalized: l.tax_id_normalized ? String(l.tax_id_normalized) : null,
      city: l.city ? String(l.city) : null,
      phoneDigits: String(l.contact_phone || '').replace(/\D/g, '') || null,
    });
  }

  for (const b of (bizRes.data || []) as Array<Record<string, unknown>>) {
    const cnpjDigits = String(b.cnpj || '').replace(/\D/g, '') || null;
    fingerprints.push({
      id: String(b.id),
      kind: 'business',
      companyName: String(b.name || ''),
      countryCode: 'BR',
      taxIdType: cnpjDigits ? (cnpjDigits.length === 14 ? 'cnpj' : 'cpf') : null,
      taxIdNormalized: cnpjDigits,
      city: b.city ? String(b.city) : null,
      phoneDigits: String(b.whatsapp || b.phone || '').replace(/\D/g, '') || null,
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
    const territoryId = String(formData.get('territoryId') || '').trim() || null;
    const ctx = await resolveImportActorContext(territoryId);
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return { success: false, error: 'Selecione um arquivo XLSX ou CSV.' };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileChecksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const requestedSheet = String(formData.get('sheetName') || '').trim() || null;
    const customMappingRaw = String(formData.get('mappingJson') || '').trim();

    const parsed = parseWorkbookSafe(buffer, file.name, requestedSheet);
    const mapping: Partial<Record<CommercialImportFieldKey, string>> = customMappingRaw
      ? (JSON.parse(customMappingRaw) as Partial<Record<CommercialImportFieldKey, string>>)
      : detectColumnMapping(parsed.headers);

    const defaults = {
      countryCode: String(formData.get('defaultCountry') || 'BR'),
      adminDivision: String(formData.get('defaultState') || '').trim() || undefined,
      city: String(formData.get('defaultCity') || '').trim() || undefined,
      sourceOrigin: String(formData.get('sourceOrigin') || 'planilha_comercial').trim(),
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
    const territoryId = String(formData.get('territoryId') || '').trim() || null;
    const idempotencyKey = String(formData.get('idempotencyKey') || '').trim();
    if (!idempotencyKey) {
      return { success: false, error: 'Chave de idempotência obrigatória para confirmação.' };
    }

    const ctx = await resolveImportActorContext(territoryId);
    const { data: existingBatch } = await ctx.adminDb
      .from('commercial_import_batches')
      .select('id, imported_count, associated_count, duplicate_count, pending_review_count, ignored_count, error_count')
      .eq('tenant_id', ctx.tenantId)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();

    if (existingBatch) {
      return {
        success: true,
        batchId: String(existingBatch.id),
        summary: {
          imported: Number(existingBatch.imported_count),
          associated: Number(existingBatch.associated_count),
          duplicates: Number(existingBatch.duplicate_count),
          pendingReview: Number(existingBatch.pending_review_count),
          ignored: Number(existingBatch.ignored_count),
          errors: Number(existingBatch.error_count),
        },
      };
    }

    const preview = await previewCommercialImportAction(formData);
    if (!preview.success || !preview.data) {
      return { success: false, error: preview.error || 'Falha na revalidação do arquivo.' };
    }

    const selectedRowsRaw = String(formData.get('selectedRowNumbersJson') || '').trim();
    const selectedSet = selectedRowsRaw ? new Set<number>(JSON.parse(selectedRowsRaw) as number[]) : null;
    const sourceOrigin = String(formData.get('sourceOrigin') || 'planilha_comercial').trim();

    const { data: batch, error: batchErr } = await ctx.adminDb
      .from('commercial_import_batches')
      .insert({
        tenant_id: ctx.tenantId,
        territory_id: territoryId,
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
      let createdLeadId: string | null = null;
      let errMsg: string | null = row.decision === 'error' ? row.reason : null;

      if (!isSelected && row.decision !== 'error') {
        finalDecision = 'ignored';
        ignored += 1;
      } else if (row.decision === 'new') {
        const { data: lead, error: leadErr } = await ctx.adminDb
          .from('commercial_leads')
          .insert({
            tenant_id: ctx.tenantId,
            territory_id: territoryId,
            company_name: row.normalized.companyName,
            contact_name: row.normalized.contactName,
            contact_email: row.normalized.email,
            contact_phone: row.normalized.whatsapp || row.normalized.phone,
            city: row.normalized.city,
            state: row.normalized.adminDivision,
            country_code: row.normalized.countryCode,
            tax_id_type: row.normalized.taxIdType,
            tax_id_normalized: row.normalized.taxIdNormalized,
            notes: row.normalized.notes,
            status: 'new',
          })
          .select('id')
          .single();

        if (leadErr || !lead) {
          finalDecision = 'error';
          errMsg = leadErr?.message || 'Falha ao gravar lead.';
          errors += 1;
        } else {
          createdLeadId = String(lead.id);
          imported += 1;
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

      await ctx.adminDb.from('commercial_import_rows').insert({
        tenant_id: ctx.tenantId,
        batch_id: batch.id,
        row_number: row.rowNumber,
        row_checksum_sha256: rowChecksum,
        normalized_payload: row.normalized,
        decision: finalDecision,
        matched_lead_id: row.matchedLeadId,
        matched_business_id: row.matchedBusinessId,
        created_lead_id: createdLeadId,
        historical_visit_payload: historicalVisitPayload,
        historical_visit_status: historicalVisitPayload ? 'pending_validation' : 'none',
        error_message: errMsg,
      });
    }

    await ctx.adminDb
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
      .eq('id', batch.id);

    return {
      success: true,
      batchId: String(batch.id),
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

