'use server';

import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createServerSideClient } from '@/lib/supabase/server';
import { resolveCanonicalAdminTenant } from '@/lib/admin/admin-tenant-context';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import {
  calculateBolaoTotalCents,
  canConfirmPaymentAmount,
  computeBolaoIndicators,
  computePoolIndicators,
  isEntryExpired,
  type BolaoAllocation,
  type BolaoPool,
  type BolaoPoolIndicators,
  CONFIRMED_ENTRY_STATUSES,
  generateStaticPixPayload,
  getBolaoSalesState,
  getMissingRequiredFieldsForOpen,
  isCampaignExpiredAt,
  isCampaignOpenAt,
  maskCpf,
  normalizeBrazilianPhone,
  validateCpf,
  validateReceiptFile,
  type BolaoCampaign,
  type BolaoCampaignStatus,
  type BolaoEntryStatus,
  type BolaoEntrySummary,
  type BolaoFaqItem,
  type BolaoIndicators,
  type BolaoSalesState,
} from './bolao-domain';

const DEFAULT_SLUG = 'bolao-da-virada';
const RECEIPT_BUCKET = 'bolao-receipts';

// Rate limit simples em memória por IP para proteção contra abuso no formulário público
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 15;
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const current = rateLimitMap.get(key);
  if (!current || now > current.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  current.count += 1;
  return true;
}

function hashAccessToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getScopedProofSecret(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || 'bolao-dev-scoped-secret';
}

function signScopedUploadProof(entryId: string, tenantId: string): string {
  return crypto
    .createHmac('sha256', getScopedProofSecret())
    .update(`bolao-upload:${tenantId}:${entryId}`)
    .digest('hex');
}

function verifyScopedUploadProof(entryId: string, tenantId: string, provided: string): boolean {
  if (!provided.startsWith('hmac:')) return false;
  const sig = provided.slice(5);
  const expected = signScopedUploadProof(entryId, tenantId);
  if (sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
}

function generateReferenceCode(): string {
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `BOL-2026-${randomPart}`;
}

type AdminDb = NonNullable<ReturnType<typeof createServiceRoleClient>>;

/** Sem a migration 292 a consulta falha e a campanha segue como bolão único. */
async function loadPools(adminDb: AdminDb, campaignId: string): Promise<BolaoPool[]> {
  const { data, error } = await adminDb
    .from('bolao_pools')
    .select('id, number, name, capacity, sales_open, whatsapp_group_link, receipts_issued_at')
    .eq('campaign_id', campaignId)
    .order('number', { ascending: true });
  return error || !data ? [] : (data as BolaoPool[]);
}

async function resolvePublicTenantId(): Promise<string> {
  const supabase = await createServerSideClient();
  const host = await getRequestHost();
  return resolveStrictDomainTenantId(supabase, host);
}

export interface PublicBolaoCampaignDTO {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  quota_price_cents: number;
  price_confirmed: boolean;
  closing_at: string | null;
  timezone: string;
  lottery_name: string | null;
  lottery_logo_url: string | null;
  share_image_url: string | null;
  lottery_operator_name: string | null;
  pix_bank_name: string | null;
  support_contact: string | null;
  rules_assembly_and_registration: string | null;
  rules_quota_equivalence: string | null;
  rules_unused_balance: string | null;
  rules_late_payments: string | null;
  rules_campaign_cancellation: string | null;
  rules_receipt_delivery: string | null;
  rules_original_custody: string | null;
  privacy_notice: string | null;
  faq_items: BolaoFaqItem[];
  data_retention_days: number;
  status: BolaoCampaignStatus;
  acceptingEntries: boolean;
  isExpired: boolean;
  salesState: BolaoSalesState;
  serverNow: string;
  pools: PublicBolaoPoolDTO[];
}

export interface PublicBolaoPoolDTO {
  id: string;
  number: number;
  name: string;
  capacity: number | null;
  salesOpen: boolean;
  showAvailableQuotas: boolean;
  hasAvailableQuotas: boolean;
  freeQuotas: number | null;
}

export interface BolaoPaymentInstructionsDTO {
  referenceCode: string;
  accessToken: string;
  status: BolaoEntryStatus;
  quotaQuantity: number;
  unitPriceCents: number;
  expectedTotalCents: number;
  pixKey: string | null;
  pixBeneficiaryName: string | null;
  pixBankName: string | null;
  pixPayload: string | null;
  pixQrCodeDataUrl: string | null;
  payerName: string | null;
  hasReceipt: boolean;
  receiptSignedUrl: string | null;
  whatsappInviteOptIn: boolean;
  whatsappGroupLink: string | null;
  allocations: Array<{ name: string; quotas: number; whatsappGroupLink: string | null }>;
  expiresAt: string | null;
  expired: boolean;
}

export async function getPublicBolaoCampaign(
  slug: string = DEFAULT_SLUG,
): Promise<{ campaign: PublicBolaoCampaignDTO | null; error?: string }> {
  try {
    const tenantId = await resolvePublicTenantId();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { campaign: null };

    const { data, error } = await adminDb
      .from('bolao_campaigns')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('slug', slug)
      .maybeSingle();

    if (error || !data) return { campaign: null };

    const row = data as BolaoCampaign;
    const now = new Date();
    const isExpired = isCampaignExpiredAt(row, now);

    const pools: PublicBolaoPoolDTO[] = [];
    for (const pool of await loadPools(adminDb, row.id)) {
      let freeQuotas: number | null = null;
      if (pool.capacity != null) {
        const { data: occupied, error: rpcError } = await adminDb.rpc('bolao_pool_occupied', { p_pool: pool.id });
        freeQuotas = rpcError ? 0 : Math.max(0, pool.capacity - Number(occupied ?? 0));
      }
      const showAvailableQuotas = pool.show_available_quotas ?? true;
      const hasAvailableQuotas = (freeQuotas ?? 0) > 0;
      pools.push({
        id: pool.id,
        number: pool.number,
        name: pool.name,
        capacity: pool.capacity,
        salesOpen: pool.sales_open,
        showAvailableQuotas,
        hasAvailableQuotas,
        freeQuotas: showAvailableQuotas ? freeQuotas : null,
      });
    }
    const hasRoom = pools.length === 0 || pools.some((p) => p.salesOpen && p.hasAvailableQuotas);
    const acceptingEntries = isCampaignOpenAt(row, now) && hasRoom;
    const state = getBolaoSalesState(row, now);

    return {
      campaign: {
        id: row.id,
        slug: row.slug,
        name: row.name,
        subtitle: row.subtitle,
        description: row.description,
        quota_price_cents: row.quota_price_cents,
        price_confirmed: row.price_confirmed,
        closing_at: row.closing_at,
        timezone: row.timezone,
        lottery_name: row.lottery_name,
        lottery_logo_url: row.lottery_logo_url ?? null,
        share_image_url: row.share_image_url ?? null,
        lottery_operator_name: row.lottery_operator_name,
        pix_bank_name: row.pix_bank_name,
        support_contact: row.support_contact,
        rules_assembly_and_registration: row.rules_assembly_and_registration,
        rules_quota_equivalence: row.rules_quota_equivalence,
        rules_unused_balance: row.rules_unused_balance,
        rules_late_payments: row.rules_late_payments,
        rules_campaign_cancellation: row.rules_campaign_cancellation,
        rules_receipt_delivery: row.rules_receipt_delivery,
        rules_original_custody: row.rules_original_custody,
        privacy_notice: row.privacy_notice,
        faq_items: Array.isArray(row.faq_items) ? row.faq_items : [],
        data_retention_days: row.data_retention_days,
        status: row.status,
        acceptingEntries,
        isExpired,
        salesState: state === 'open' && !hasRoom ? 'paused' : state,
        serverNow: now.toISOString(),
        pools,
      },
    };
  } catch {
    return { campaign: null, error: 'Não foi possível carregar os dados do bolão.' };
  }
}

async function buildPaymentInstructions(
  campaign: BolaoCampaign,
  entry: {
    id: string;
    expires_at?: string | null;
    reference_code: string;
    status: BolaoEntryStatus;
    quota_quantity: number;
    unit_price_cents: number;
    expected_total_cents: number;
    payer_name: string | null;
    receipt_storage_path: string | null;
    whatsapp_invite_opt_in?: boolean;
  },
  accessToken: string,
): Promise<BolaoPaymentInstructionsDTO> {
  let pixPayload: string | null = null;
  let pixQrCodeDataUrl: string | null = null;

  // Encerradas as vendas, o Pix deixa de ser oferecido; o envio de comprovante continua.
  const salesEnded = getBolaoSalesState(campaign) === 'ended';
  const expired = isEntryExpired({
    status: entry.status,
    has_receipt: Boolean(entry.receipt_storage_path),
    expires_at: entry.expires_at,
  });
  // Grupo só aparece para quem pediu convite e já teve o pagamento confirmado
  const maySeeGroup = Boolean(entry.whatsapp_invite_opt_in) && CONFIRMED_ENTRY_STATUSES.has(entry.status);

  const allocations: BolaoPaymentInstructionsDTO['allocations'] = [];
  const poolDb = createServiceRoleClient();
  if (poolDb) {
    const pools = await loadPools(poolDb, campaign.id);
    if (pools.length > 0) {
      const { data: rows } = await poolDb.from('bolao_allocations').select('pool_id, quotas').eq('entry_id', entry.id);
      for (const pool of pools) {
        const row = ((rows || []) as BolaoAllocation[]).find((r) => r.pool_id === pool.id);
        if (!row) continue;
        const link = pool.whatsapp_group_link || (pool.number === 1 ? campaign.whatsapp_group_link : null);
        allocations.push({ name: pool.name, quotas: row.quotas, whatsappGroupLink: maySeeGroup ? link : null });
      }
    }
  }

  if (!salesEnded && !expired && campaign.pix_key && campaign.pix_beneficiary_name) {
    pixPayload = generateStaticPixPayload({
      pixKey: campaign.pix_key,
      beneficiaryName: campaign.pix_beneficiary_name,
      city: campaign.lottery_city,
      amountCents: entry.expected_total_cents,
      txid: entry.reference_code,
    });
    try {
      pixQrCodeDataUrl = await QRCode.toDataURL(pixPayload, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
    } catch {
      pixQrCodeDataUrl = null;
    }
  }

  let receiptSignedUrl: string | null = null;
  if (entry.receipt_storage_path) {
    const adminDb = createServiceRoleClient();
    if (adminDb) {
      const { data: signed } = await adminDb.storage
        .from(RECEIPT_BUCKET)
        .createSignedUrl(entry.receipt_storage_path, 120);
      receiptSignedUrl = signed?.signedUrl ?? null;
    }
  }

  return {
    referenceCode: entry.reference_code,
    accessToken,
    status: entry.status,
    quotaQuantity: entry.quota_quantity,
    unitPriceCents: entry.unit_price_cents,
    expectedTotalCents: entry.expected_total_cents,
    pixKey: salesEnded || expired ? null : campaign.pix_key,
    pixBeneficiaryName: campaign.pix_beneficiary_name,
    pixBankName: campaign.pix_bank_name,
    pixPayload,
    pixQrCodeDataUrl,
    payerName: entry.payer_name,
    hasReceipt: Boolean(entry.receipt_storage_path),
    receiptSignedUrl,
    whatsappInviteOptIn: Boolean(entry.whatsapp_invite_opt_in),
    whatsappGroupLink: maySeeGroup && allocations.length === 0 ? (campaign.whatsapp_group_link ?? null) : null,
    allocations,
    expiresAt: entry.expires_at ?? null,
    expired,
  };
}

export async function createBolaoEntryAction(input: {
  fullName: string;
  cpf: string;
  email: string;
  whatsapp: string;
  quotaQuantity: number;
  isAdultConfirmed: boolean;
  rulesAccepted: boolean;
  privacyAcknowledged: boolean;
  whatsappInviteOptIn: boolean;
  idempotencyKey?: string;
  slug?: string;
  /** Bolão informado ao participante; o banco valida se ainda recebe cotas. */
  poolId?: string;
}): Promise<{ success: boolean; data?: BolaoPaymentInstructionsDTO; error?: string }> {
  try {
    const reqHeaders = await headers();
    const clientKey = reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anonymous';
    if (!checkRateLimit(`bolao:create:${clientKey}`)) {
      return { success: false, error: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.' };
    }

    const fullName = (input.fullName || '').trim();
    if (fullName.length < 3 || !fullName.includes(' ')) {
      return { success: false, error: 'Informe seu nome completo.' };
    }

    const cpfCheck = validateCpf(input.cpf || '');
    if (!cpfCheck.valid) {
      return { success: false, error: 'CPF inválido. Verifique os dígitos informados.' };
    }

    const email = (input.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { success: false, error: 'Informe um e-mail válido.' };
    }

    const phoneCheck = normalizeBrazilianPhone(input.whatsapp || '');
    if (!phoneCheck.valid) {
      return { success: false, error: 'Informe um telefone/WhatsApp válido com DDD.' };
    }

    if (!input.isAdultConfirmed) {
      return { success: false, error: 'É obrigatório declarar ter 18 anos ou mais.' };
    }
    if (!input.rulesAccepted) {
      return { success: false, error: 'É obrigatório aceitar as regras de participação.' };
    }
    if (!input.privacyAcknowledged) {
      return { success: false, error: 'É obrigatório confirmar ciência do aviso de privacidade.' };
    }

    const tenantId = await resolvePublicTenantId();
    const adminDb = createServiceRoleClient();
    if (!adminDb) {
      return { success: false, error: 'Serviço temporariamente indisponível.' };
    }

    const { data: campaignRow, error: campErr } = await adminDb
      .from('bolao_campaigns')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('slug', input.slug || DEFAULT_SLUG)
      .maybeSingle();

    if (campErr || !campaignRow) {
      return { success: false, error: 'Campanha do bolão não encontrada.' };
    }

    const campaign = campaignRow as BolaoCampaign;
    const now = new Date();
    if (!isCampaignOpenAt(campaign, now)) {
      if (getBolaoSalesState(campaign, now) === 'ended') {
        return { success: false, error: 'As vendas deste bolão foram encerradas.' };
      }
      return { success: false, error: 'As inscrições ainda não estão abertas.' };
    }

    const quotaQuantity = Number(input.quotaQuantity);
    const expectedTotalCents = calculateBolaoTotalCents(quotaQuantity, campaign.quota_price_cents);

    const idempotencyKey = input.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const { data: existing } = await adminDb
        .from('bolao_entries')
        .select('reference_code')
        .eq('tenant_id', tenantId)
        .eq('campaign_id', campaign.id)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (existing) {
        return {
          success: false,
          error: `Esta solicitação já foi registrada (${existing.reference_code}). Utilize a consulta com seu código de acesso.`,
        };
      }
    }

    const referenceCode = generateReferenceCode();
    const accessToken = crypto.randomBytes(24).toString('hex');
    const accessTokenHash = hashAccessToken(accessToken);

    const baseInsertPayload = {
      tenant_id: tenantId,
      campaign_id: campaign.id,
      reference_code: referenceCode,
      access_token_hash: accessTokenHash,
      full_name: fullName,
      cpf_digits: cpfCheck.digits,
      email,
      whatsapp_digits: phoneCheck.digits,
      quota_quantity: quotaQuantity,
      unit_price_cents: campaign.quota_price_cents,
      expected_total_cents: expectedTotalCents,
      status: 'awaiting_payment' as const,
      is_adult_confirmed: true,
      rules_accepted: true,
      privacy_acknowledged: true,
      whatsapp_invite_opt_in: Boolean(input.whatsappInviteOptIn),
      ...(input.poolId ? { pool_id: input.poolId } : {}),
    };

    let { data: inserted, error: insertErr } = await adminDb
      .from('bolao_entries')
      .insert(idempotencyKey ? { ...baseInsertPayload, idempotency_key: idempotencyKey } : baseInsertPayload)
      .select('*')
      .single();

    // Compatibilidade caso a coluna idempotency_key ainda não tenha sido aplicada no banco
    if (insertErr && /idempotency_key/i.test(insertErr.message || '')) {
      const retry = await adminDb
        .from('bolao_entries')
        .insert(baseInsertPayload)
        .select('*')
        .single();
      inserted = retry.data;
      insertErr = retry.error;
    }

    if (insertErr?.message?.includes('BOLAO_POOL_FULL')) {
      const free = Number(/BOLAO_POOL_FULL:(\d+)/.exec(insertErr.message)?.[1] ?? 0);
      return {
        success: false,
        error:
          free > 0
            ? `Restam apenas ${free} cota(s) neste bolão. Ajuste a quantidade.`
            : 'Este bolão acabou de ser completado.',
      };
    }
    if (insertErr?.message?.includes('BOLAO_POOL_UNAVAILABLE')) {
      return { success: false, error: 'Este bolão não está recebendo novas cotas. Atualize a página.' };
    }
    if (insertErr?.message?.includes('BOLAO_SALES_ENDED')) {
      return { success: false, error: 'As vendas deste bolão foram encerradas.' };
    }

    if (insertErr || !inserted) {
      return { success: false, error: 'Não foi possível registrar sua solicitação. Tente novamente.' };
    }

    const instructions = await buildPaymentInstructions(
      campaign,
      inserted as {
        id: string;
        expires_at?: string | null;
        whatsapp_invite_opt_in?: boolean;
        reference_code: string;
        status: BolaoEntryStatus;
        quota_quantity: number;
        unit_price_cents: number;
        expected_total_cents: number;
        payer_name: string | null;
        receipt_storage_path: string | null;
      },
      accessToken,
    );

    return { success: true, data: instructions };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao processar sua solicitação.',
    };
  }
}

export async function lookupBolaoEntryAction(input: {
  referenceCode: string;
  accessToken: string;
}): Promise<{ success: boolean; data?: BolaoPaymentInstructionsDTO; error?: string }> {
  try {
    const referenceCode = (input.referenceCode || '').trim().toUpperCase();
    const accessToken = (input.accessToken || '').trim();
    if (!referenceCode || !accessToken) {
      return { success: false, error: 'Informe o identificador e o código de acesso da solicitação.' };
    }

    const tenantId = await resolvePublicTenantId();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Serviço indisponível.' };

    const { data: entry, error } = await adminDb
      .from('bolao_entries')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('reference_code', referenceCode)
      .maybeSingle();

    if (error || !entry) {
      return { success: false, error: 'Solicitação não encontrada.' };
    }

    const expectedHash = hashAccessToken(accessToken);
    const matches =
      expectedHash.length === String(entry.access_token_hash).length &&
      crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(String(entry.access_token_hash)));

    if (!matches && !verifyScopedUploadProof(String(entry.id), tenantId, accessToken)) {
      return { success: false, error: 'Código de acesso inválido para esta solicitação.' };
    }

    const { data: campaignRow } = await adminDb
      .from('bolao_campaigns')
      .select('*')
      .eq('id', entry.campaign_id)
      .single();

    if (!campaignRow) {
      return { success: false, error: 'Campanha associada não encontrada.' };
    }

    const instructions = await buildPaymentInstructions(
      campaignRow as BolaoCampaign,
      entry as {
        id: string;
        expires_at?: string | null;
        whatsapp_invite_opt_in?: boolean;
        reference_code: string;
        status: BolaoEntryStatus;
        quota_quantity: number;
        unit_price_cents: number;
        expected_total_cents: number;
        payer_name: string | null;
        receipt_storage_path: string | null;
      },
      accessToken,
    );

    return { success: true, data: instructions };
  } catch {
    return { success: false, error: 'Não foi possível consultar a solicitação.' };
  }
}

export async function lookupBolaoEntriesByCpfAction(input: {
  cpf: string;
  whatsappLast4: string;
}): Promise<{ success: boolean; data?: BolaoPaymentInstructionsDTO[]; error?: string }> {
  try {
    const reqHeaders = await headers();
    const clientKey = reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || 'anonymous';
    if (!checkRateLimit(`bolao:cpf-lookup:${clientKey}`)) {
      return { success: false, error: 'Muitas consultas em pouco tempo. Aguarde alguns minutos e tente novamente.' };
    }

    const cpfCheck = validateCpf(input.cpf || '');
    if (!cpfCheck.valid) {
      return { success: false, error: 'CPF inválido. Verifique os dígitos informados.' };
    }

    const last4 = (input.whatsappLast4 || '').replace(/\D/g, '');
    if (last4.length !== 4) {
      return { success: false, error: 'Informe os 4 últimos dígitos do WhatsApp cadastrado.' };
    }

    const tenantId = await resolvePublicTenantId();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Serviço indisponível.' };

    const { data: entries, error } = await adminDb
      .from('bolao_entries')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('cpf_digits', cpfCheck.digits)
      .order('created_at', { ascending: false })
      .limit(10);

    if (error || !entries || entries.length === 0) {
      return { success: false, error: 'Nenhuma cota encontrada para este CPF e WhatsApp.' };
    }

    const matched = entries.filter((e) => String(e.whatsapp_digits || '').endsWith(last4));
    if (matched.length === 0) {
      return { success: false, error: 'Nenhuma cota encontrada para este CPF e WhatsApp.' };
    }

    const campaignIds = Array.from(new Set(matched.map((e) => String(e.campaign_id))));
    const { data: campaigns } = await adminDb
      .from('bolao_campaigns')
      .select('*')
      .in('id', campaignIds);

    const campaignMap = new Map((campaigns || []).map((c) => [String(c.id), c as BolaoCampaign]));

    const results: BolaoPaymentInstructionsDTO[] = [];
    for (const entry of matched) {
      const campaign = campaignMap.get(String(entry.campaign_id));
      if (!campaign) continue;
      const scopedToken = `hmac:${signScopedUploadProof(String(entry.id), tenantId)}`;
      const dto = await buildPaymentInstructions(
        campaign,
        entry as {
          id: string;
          expires_at?: string | null;
          whatsapp_invite_opt_in?: boolean;
          reference_code: string;
          status: BolaoEntryStatus;
          quota_quantity: number;
          unit_price_cents: number;
          expected_total_cents: number;
          payer_name: string | null;
          receipt_storage_path: string | null;
        },
        scopedToken,
      );
      results.push(dto);
    }

    if (results.length === 0) {
      return { success: false, error: 'Nenhuma cota encontrada para este CPF e WhatsApp.' };
    }

    return { success: true, data: results };
  } catch {
    return { success: false, error: 'Não foi possível buscar suas cotas. Tente novamente.' };
  }
}

export async function uploadBolaoReceiptAction(formData: FormData): Promise<{
  success: boolean;
  status?: BolaoEntryStatus;
  error?: string;
}> {
  try {
    const referenceCode = String(formData.get('referenceCode') || '').trim().toUpperCase();
    const accessToken = String(formData.get('accessToken') || '').trim();
    const payerName = String(formData.get('payerName') || '').trim() || null;
    const file = formData.get('receipt');

    if (!referenceCode || !accessToken) {
      return { success: false, error: 'Solicitação não identificada.' };
    }
    if (!(file instanceof File)) {
      return { success: false, error: 'Selecione um arquivo de comprovante (imagem ou PDF).' };
    }

    const fileCheck = validateReceiptFile({ mimeType: file.type, sizeBytes: file.size });
    if (!fileCheck.valid) {
      return { success: false, error: fileCheck.error };
    }

    const tenantId = await resolvePublicTenantId();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Serviço indisponível.' };

    const { data: entry, error } = await adminDb
      .from('bolao_entries')
      .select('id, campaign_id, access_token_hash, status')
      .eq('tenant_id', tenantId)
      .eq('reference_code', referenceCode)
      .maybeSingle();

    if (error || !entry) {
      return { success: false, error: 'Solicitação não encontrada.' };
    }

    const expectedHash = hashAccessToken(accessToken);
    const hashMatches =
      expectedHash.length === String(entry.access_token_hash).length &&
      crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(String(entry.access_token_hash)));
    const proofMatches = verifyScopedUploadProof(String(entry.id), tenantId, accessToken);

    if (!hashMatches && !proofMatches) {
      return { success: false, error: 'Não autorizado para esta solicitação.' };
    }

    if (entry.status === 'payment_confirmed' || entry.status === 'receipts_available') {
      return { success: false, error: 'Este pagamento já foi confirmado pela lotérica.' };
    }
    if (entry.status === 'cancelled' || entry.status === 'refunded') {
      return { success: false, error: 'Esta solicitação não aceita envio de comprovante.' };
    }

    const ext =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
    const storagePath = `${tenantId}/${entry.campaign_id}/${referenceCode}-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    let { error: uploadErr } = await adminDb.storage
      .from(RECEIPT_BUCKET)
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: true,
      });

    // Se o bucket privado ainda não existir no projeto, cria automaticamente e repete o upload
    if (uploadErr && /bucket|not found/i.test(uploadErr.message || '')) {
      await adminDb.storage.createBucket(RECEIPT_BUCKET, {
        public: false,
        fileSizeLimit: 5242880,
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
      });
      const retryUpload = await adminDb.storage
        .from(RECEIPT_BUCKET)
        .upload(storagePath, buffer, {
          contentType: file.type,
          upsert: true,
        });
      uploadErr = retryUpload.error;
    }

    if (uploadErr) {
      return { success: false, error: `Falha ao enviar o comprovante: ${uploadErr.message}` };
    }

    // Envio de comprovante NUNCA confirma pagamento automaticamente — altera apenas para "under_review"
    const nextStatus: BolaoEntryStatus = 'under_review';
    const { error: updateErr } = await adminDb
      .from('bolao_entries')
      .update({
        payer_name: payerName,
        receipt_storage_path: storagePath,
        receipt_mime_type: file.type,
        receipt_size_bytes: file.size,
        receipt_uploaded_at: new Date().toISOString(),
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', entry.id);

    if (updateErr) {
      return { success: false, error: `Falha ao salvar o comprovante na solicitação: ${updateErr.message}` };
    }

    revalidatePath('/admin/bolao');
    return { success: true, status: nextStatus };
  } catch {
    return { success: false, error: 'Erro ao processar o envio do comprovante.' };
  }
}

export async function optInBolaoWhatsAppInviteAction(input: {
  referenceCode: string;
  accessToken: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const referenceCode = (input.referenceCode || '').trim().toUpperCase();
    const accessToken = (input.accessToken || '').trim();
    if (!referenceCode || !accessToken) {
      return { success: false, error: 'Solicitação não identificada.' };
    }

    const tenantId = await resolvePublicTenantId();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Serviço indisponível.' };

    const { data: entry, error } = await adminDb
      .from('bolao_entries')
      .select('id, access_token_hash')
      .eq('tenant_id', tenantId)
      .eq('reference_code', referenceCode)
      .maybeSingle();

    if (error || !entry) return { success: false, error: 'Solicitação não encontrada.' };

    const expectedHash = hashAccessToken(accessToken);
    const hashMatches =
      expectedHash.length === String(entry.access_token_hash).length &&
      crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(String(entry.access_token_hash)));
    const proofMatches = verifyScopedUploadProof(String(entry.id), tenantId, accessToken);

    if (!hashMatches && !proofMatches) {
      return { success: false, error: 'Não autorizado para esta solicitação.' };
    }

    const { error: updateErr } = await adminDb
      .from('bolao_entries')
      .update({
        whatsapp_invite_opt_in: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', entry.id);

    if (updateErr) return { success: false, error: 'Não foi possível registrar sua opção.' };

    revalidatePath('/admin/bolao');
    return { success: true };
  } catch {
    return { success: false, error: 'Erro ao atualizar sua preferência de convite.' };
  }
}

// ============================================================================
// AÇÕES ADMINISTRATIVAS (/admin/bolao)
// ============================================================================

export interface AdminBolaoOverviewDTO {
  campaign: BolaoCampaign;
  hasEntries: boolean;
  missingToOpen: string[];
  indicators: BolaoIndicators;
  entries: BolaoEntrySummary[];
  pools: BolaoPoolIndicators[];
  auditLogs: Array<{
    id: string;
    action: string;
    actor_email: string | null;
    reason: string | null;
    created_at: string;
  }>;
}

export async function getAdminBolaoOverviewAction(filters?: {
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  poolId?: string;
}): Promise<{ success: boolean; data?: AdminBolaoOverviewDTO; error?: string }> {
  try {
    const { tenantId } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    let { data: campaignRow } = await adminDb
      .from('bolao_campaigns')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('slug', DEFAULT_SLUG)
      .maybeSingle();

    if (!campaignRow) {
      const { data: created, error: createErr } = await adminDb
        .from('bolao_campaigns')
        .insert({
          tenant_id: tenantId,
          slug: DEFAULT_SLUG,
          status: 'draft',
        })
        .select('*')
        .single();
      if (createErr || !created) {
        return { success: false, error: createErr?.message || 'Erro ao inicializar rascunho do bolão.' };
      }
      campaignRow = created;
    }

    const campaign = campaignRow as BolaoCampaign;

    const { data: allEntriesRaw } = await adminDb
      .from('bolao_entries')
      .select('*')
      .eq('campaign_id', campaign.id)
      .order('created_at', { ascending: false });

    const allEntries = (allEntriesRaw || []) as Array<Record<string, unknown>>;
    const hasEntries = allEntries.length > 0;
    const indicators = computeBolaoIndicators(
      allEntries.map((e) => ({
        quota_quantity: Number(e.quota_quantity),
        expected_total_cents: Number(e.expected_total_cents),
        received_amount_cents: e.received_amount_cents != null ? Number(e.received_amount_cents) : null,
        status: e.status as BolaoEntryStatus,
      })),
    );

    const pools = await loadPools(adminDb, campaign.id);
    const allocationsByEntry = new Map<string, BolaoAllocation[]>();
    if (pools.length > 0) {
      const { data: rows } = await adminDb
        .from('bolao_allocations')
        .select('entry_id, pool_id, quotas')
        .in('pool_id', pools.map((p) => p.id))
        .limit(10000);
      for (const row of (rows || []) as Array<BolaoAllocation & { entry_id: string }>) {
        const list = allocationsByEntry.get(row.entry_id) ?? [];
        list.push({ pool_id: row.pool_id, quotas: row.quotas });
        allocationsByEntry.set(row.entry_id, list);
      }
    }
    const poolIndicators = computePoolIndicators(
      pools,
      allEntries.map((e) => ({
        status: e.status as BolaoEntryStatus,
        has_receipt: Boolean(e.receipt_storage_path),
        expires_at: e.expires_at ? String(e.expires_at) : null,
        unit_price_cents: Number(e.unit_price_cents),
        allocations: allocationsByEntry.get(String(e.id)) ?? [],
      })),
    );

    const search = (filters?.search || '').trim().toLowerCase();
    const poolFilter = filters?.poolId && filters.poolId !== 'all' ? filters.poolId : null;
    const statusFilter = (filters?.status || '').trim();
    const dateFrom = filters?.dateFrom ? new Date(filters.dateFrom).getTime() : null;
    const dateTo = filters?.dateTo ? new Date(`${filters.dateTo}T23:59:59.999Z`).getTime() : null;

    const filtered = allEntries
      .filter((e) => {
        if (statusFilter && statusFilter !== 'all' && e.status !== statusFilter) return false;
        if (poolFilter && !allocationsByEntry.get(String(e.id))?.some((a) => a.pool_id === poolFilter)) return false;
        if (search) {
          const hay = `${e.full_name} ${e.reference_code} ${e.email}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        const createdMs = new Date(String(e.created_at)).getTime();
        if (dateFrom && !Number.isNaN(dateFrom) && createdMs < dateFrom) return false;
        if (dateTo && !Number.isNaN(dateTo) && createdMs > dateTo) return false;
        return true;
      })
      .map(
        (e): BolaoEntrySummary => ({
          id: String(e.id),
          allocations: allocationsByEntry.get(String(e.id)) ?? [],
          expires_at: e.expires_at ? String(e.expires_at) : null,
          reference_code: String(e.reference_code),
          full_name: String(e.full_name),
          cpf_masked: maskCpf(String(e.cpf_digits || '')),
          email: String(e.email),
          whatsapp_digits: String(e.whatsapp_digits),
          quota_quantity: Number(e.quota_quantity),
          unit_price_cents: Number(e.unit_price_cents),
          expected_total_cents: Number(e.expected_total_cents),
          received_amount_cents: e.received_amount_cents != null ? Number(e.received_amount_cents) : null,
          status: e.status as BolaoEntryStatus,
          whatsapp_invite_opt_in: Boolean(e.whatsapp_invite_opt_in),
          whatsapp_invite_sent_at: e.whatsapp_invite_sent_at ? String(e.whatsapp_invite_sent_at) : null,
          payer_name: e.payer_name ? String(e.payer_name) : null,
          has_receipt: Boolean(e.receipt_storage_path),
          receipt_uploaded_at: e.receipt_uploaded_at ? String(e.receipt_uploaded_at) : null,
          payment_credit_at: e.payment_credit_at ? String(e.payment_credit_at) : null,
          bank_transaction_id: e.bank_transaction_id ? String(e.bank_transaction_id) : null,
          reviewed_by_name: e.reviewed_by_name ? String(e.reviewed_by_name) : null,
          confirmed_at: e.confirmed_at ? String(e.confirmed_at) : null,
          is_late_payment: Boolean(e.is_late_payment),
          internal_notes: e.internal_notes ? String(e.internal_notes) : null,
          created_at: String(e.created_at),
        }),
      );

    const { data: auditRows } = await adminDb
      .from('bolao_audit_logs')
      .select('id, action, actor_email, reason, created_at')
      .eq('campaign_id', campaign.id)
      .order('created_at', { ascending: false })
      .limit(25);

    return {
      success: true,
      data: {
        campaign,
        hasEntries,
        missingToOpen: getMissingRequiredFieldsForOpen(campaign),
        indicators,
        entries: filtered,
        pools: poolIndicators,
        auditLogs: (auditRows || []) as AdminBolaoOverviewDTO['auditLogs'],
      },
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao carregar painel do bolão.',
    };
  }
}

export async function saveAdminBolaoCampaignAction(
  input: Partial<BolaoCampaign>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const { data: currentRow } = await adminDb
      .from('bolao_campaigns')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('slug', DEFAULT_SLUG)
      .maybeSingle();

    if (!currentRow) return { success: false, error: 'Campanha não encontrada.' };
    const current = currentRow as BolaoCampaign;

    const { count: entriesCount } = await adminDb
      .from('bolao_entries')
      .select('id', { count: 'exact', head: true })
      .eq('campaign_id', current.id);

    const nextQuotaPrice =
      input.quota_price_cents != null ? Math.round(Number(input.quota_price_cents)) : current.quota_price_cents;

    if ((entriesCount ?? 0) > 0 && nextQuotaPrice !== current.quota_price_cents) {
      return {
        success: false,
        error: 'Não é permitido alterar o valor unitário da cota após a primeira solicitação.',
      };
    }

    const merged: BolaoCampaign = {
      ...current,
      name: (input.name ?? current.name).trim() || current.name,
      subtitle: (input.subtitle ?? current.subtitle).trim() || current.subtitle,
      description: (input.description ?? current.description).trim() || current.description,
      quota_price_cents: nextQuotaPrice,
      price_confirmed: input.price_confirmed ?? current.price_confirmed,
      closing_at: input.closing_at !== undefined ? input.closing_at || null : current.closing_at,
      timezone: (input.timezone ?? current.timezone).trim() || 'America/Sao_Paulo',
      lottery_name: input.lottery_name !== undefined ? input.lottery_name?.trim() || null : current.lottery_name,
      lottery_logo_url:
        input.lottery_logo_url !== undefined ? input.lottery_logo_url?.trim() || null : (current.lottery_logo_url ?? null),
      share_image_url:
        input.share_image_url !== undefined ? input.share_image_url?.trim() || null : (current.share_image_url ?? null),
      lottery_operator_name:
        input.lottery_operator_name !== undefined
          ? input.lottery_operator_name?.trim() || null
          : current.lottery_operator_name,
      lottery_document:
        input.lottery_document !== undefined ? input.lottery_document?.trim() || null : current.lottery_document,
      lottery_city: input.lottery_city !== undefined ? input.lottery_city?.trim() || null : current.lottery_city,
      pix_key: input.pix_key !== undefined ? input.pix_key?.trim() || null : current.pix_key,
      pix_beneficiary_name:
        input.pix_beneficiary_name !== undefined
          ? input.pix_beneficiary_name?.trim() || null
          : current.pix_beneficiary_name,
      pix_bank_name: input.pix_bank_name !== undefined ? input.pix_bank_name?.trim() || null : current.pix_bank_name,
      support_contact:
        input.support_contact !== undefined ? input.support_contact?.trim() || null : current.support_contact,
      whatsapp_group_link:
        input.whatsapp_group_link !== undefined
          ? input.whatsapp_group_link?.trim() || null
          : current.whatsapp_group_link,
      rules_assembly_and_registration:
        input.rules_assembly_and_registration !== undefined
          ? input.rules_assembly_and_registration?.trim() || null
          : current.rules_assembly_and_registration,
      rules_quota_equivalence:
        input.rules_quota_equivalence !== undefined
          ? input.rules_quota_equivalence?.trim() || null
          : current.rules_quota_equivalence,
      rules_unused_balance:
        input.rules_unused_balance !== undefined
          ? input.rules_unused_balance?.trim() || null
          : current.rules_unused_balance,
      rules_late_payments:
        input.rules_late_payments !== undefined
          ? input.rules_late_payments?.trim() || null
          : current.rules_late_payments,
      rules_campaign_cancellation:
        input.rules_campaign_cancellation !== undefined
          ? input.rules_campaign_cancellation?.trim() || null
          : current.rules_campaign_cancellation,
      rules_receipt_delivery:
        input.rules_receipt_delivery !== undefined
          ? input.rules_receipt_delivery?.trim() || null
          : current.rules_receipt_delivery,
      rules_original_custody:
        input.rules_original_custody !== undefined
          ? input.rules_original_custody?.trim() || null
          : current.rules_original_custody,
      privacy_notice:
        input.privacy_notice !== undefined ? input.privacy_notice?.trim() || null : current.privacy_notice,
      faq_items:
        input.faq_items !== undefined
          ? (input.faq_items || [])
            .map((item) => ({
              question: String(item.question || '').trim(),
              answer: String(item.answer || '').trim(),
            }))
            .filter((item) => item.question.length > 0 && item.answer.length > 0)
          : (current.faq_items ?? []),
      data_retention_days:
        input.data_retention_days != null ? Math.max(1, Math.round(Number(input.data_retention_days))) : current.data_retention_days,
      status: (input.status ?? current.status) as BolaoCampaignStatus,
      pix_expiration_minutes:
        input.pix_expiration_minutes !== undefined
          ? input.pix_expiration_minutes
            ? Math.max(5, Math.round(Number(input.pix_expiration_minutes)))
            : null
          : (current.pix_expiration_minutes ?? null),
    };

    if (merged.status === 'open') {
      const missing = getMissingRequiredFieldsForOpen(merged);
      if (missing.length > 0) {
        return {
          success: false,
          error: `Não é possível abrir as inscrições. Campos obrigatórios pendentes: ${missing.join(', ')}.`,
        };
      }
    }

    const { error: updateErr } = await adminDb
      .from('bolao_campaigns')
      .update({
        name: merged.name,
        subtitle: merged.subtitle,
        description: merged.description,
        quota_price_cents: merged.quota_price_cents,
        price_confirmed: merged.price_confirmed,
        closing_at: merged.closing_at,
        timezone: merged.timezone,
        lottery_name: merged.lottery_name,
        lottery_logo_url: merged.lottery_logo_url ?? null,
        share_image_url: merged.share_image_url ?? null,
        lottery_operator_name: merged.lottery_operator_name,
        lottery_document: merged.lottery_document,
        lottery_city: merged.lottery_city,
        pix_key: merged.pix_key,
        pix_beneficiary_name: merged.pix_beneficiary_name,
        pix_bank_name: merged.pix_bank_name,
        support_contact: merged.support_contact,
        whatsapp_group_link: merged.whatsapp_group_link,
        rules_assembly_and_registration: merged.rules_assembly_and_registration,
        rules_quota_equivalence: merged.rules_quota_equivalence,
        rules_unused_balance: merged.rules_unused_balance,
        rules_late_payments: merged.rules_late_payments,
        rules_campaign_cancellation: merged.rules_campaign_cancellation,
        rules_receipt_delivery: merged.rules_receipt_delivery,
        rules_original_custody: merged.rules_original_custody,
        privacy_notice: merged.privacy_notice,
        faq_items: merged.faq_items ?? [],
        data_retention_days: merged.data_retention_days,
        status: merged.status,
        // A coluna só existe depois da migration 292
        ...('pix_expiration_minutes' in current ? { pix_expiration_minutes: merged.pix_expiration_minutes } : {}),
      })
      .eq('id', current.id);

    if (updateErr) return { success: false, error: updateErr.message };

    await adminDb.from('bolao_audit_logs').insert({
      tenant_id: tenantId,
      campaign_id: current.id,
      actor_id: user.id,
      actor_email: user.email || null,
      action: 'BOLAO_CAMPAIGN_UPDATED',
      before_value: {
        status: current.status,
        quota_price_cents: current.quota_price_cents,
        closing_at: current.closing_at,
      },
      after_value: {
        status: merged.status,
        quota_price_cents: merged.quota_price_cents,
        closing_at: merged.closing_at,
      },
      reason: `Campanha atualizada (${merged.status}).`,
    });

    revalidatePath('/bolao-da-virada');
    revalidatePath('/admin/bolao');
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao salvar campanha.',
    };
  }
}

export async function reviewAdminBolaoEntryAction(input: {
  entryId: string;
  status: BolaoEntryStatus;
  receivedAmountCents?: number | null;
  paymentCreditAt?: string | null;
  bankTransactionId?: string | null;
  reviewedByName?: string | null;
  internalNotes?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const { data: entry, error: fetchErr } = await adminDb
      .from('bolao_entries')
      .select('*')
      .eq('id', input.entryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (fetchErr || !entry) return { success: false, error: 'Solicitação não encontrada.' };

    const { data: campaign } = await adminDb
      .from('bolao_campaigns')
      .select('closing_at')
      .eq('id', entry.campaign_id)
      .maybeSingle();

    const bankTx = input.bankTransactionId?.trim() || null;
    if (bankTx) {
      const { data: dup } = await adminDb
        .from('bolao_entries')
        .select('id, reference_code')
        .eq('tenant_id', tenantId)
        .ilike('bank_transaction_id', bankTx)
        .neq('id', entry.id)
        .maybeSingle();
      if (dup) {
        return {
          success: false,
          error: `Transação bancária já vinculada à solicitação ${dup.reference_code}.`,
        };
      }
    }

    const receivedCents =
      input.receivedAmountCents !== undefined && input.receivedAmountCents !== null
        ? Math.round(Number(input.receivedAmountCents))
        : entry.received_amount_cents;

    if (CONFIRMED_ENTRY_STATUSES.has(input.status)) {
      if (receivedCents == null || !canConfirmPaymentAmount(Number(entry.expected_total_cents), receivedCents)) {
        return {
          success: false,
          error:
            'O valor recebido diverge do valor esperado. Marque como "Pagamento divergente" e faça a resolução manual antes de confirmar.',
        };
      }
    }

    const creditAt = input.paymentCreditAt !== undefined ? input.paymentCreditAt || null : entry.payment_credit_at;
    const nextBankTx = bankTx ?? entry.bank_transaction_id;

    // Idempotência: se status, valor recebido e transação já forem idênticos, não duplica aprovação nem auditoria
    if (
      entry.status === input.status &&
      entry.received_amount_cents === receivedCents &&
      (entry.bank_transaction_id || null) === (nextBankTx || null) &&
      (entry.internal_notes || null) === (input.internalNotes?.trim() || entry.internal_notes || null)
    ) {
      return { success: true };
    }

    const isLatePayment =
      Boolean(creditAt && campaign?.closing_at) &&
      new Date(String(creditAt)).getTime() > new Date(String(campaign?.closing_at)).getTime();

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await adminDb
      .from('bolao_entries')
      .update({
        status: input.status,
        received_amount_cents: receivedCents,
        payment_credit_at: creditAt,
        bank_transaction_id: bankTx ?? entry.bank_transaction_id,
        reviewed_by: user.id,
        reviewed_by_name: input.reviewedByName?.trim() || user.email || 'Administrador',
        confirmed_at:
          input.status === 'payment_confirmed' && !entry.confirmed_at ? nowIso : entry.confirmed_at,
        is_late_payment: isLatePayment,
        internal_notes: input.internalNotes !== undefined ? input.internalNotes?.trim() || null : entry.internal_notes,
        updated_at: nowIso,
      })
      .eq('id', entry.id);

    if (updateErr?.message?.includes('BOLAO_CONFIRM_FULL')) {
      return {
        success: false,
        error: 'O bolão desta solicitação já está completo. Transfira as cotas (com o aceite da pessoa) antes de confirmar.',
      };
    }
    if (updateErr) return { success: false, error: updateErr.message };

    await adminDb.from('bolao_audit_logs').insert({
      tenant_id: tenantId,
      campaign_id: entry.campaign_id,
      entry_id: entry.id,
      actor_id: user.id,
      actor_email: user.email || null,
      action: `BOLAO_ENTRY_${input.status.toUpperCase()}`,
      before_value: {
        status: entry.status,
        received_amount_cents: entry.received_amount_cents,
        bank_transaction_id: entry.bank_transaction_id,
      },
      after_value: {
        status: input.status,
        received_amount_cents: receivedCents,
        bank_transaction_id: bankTx ?? entry.bank_transaction_id,
      },
      reason: input.internalNotes?.trim() || `Status alterado para ${input.status}.`,
    });

    revalidatePath('/admin/bolao');
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao atualizar conferência.',
    };
  }
}

export async function markWhatsAppInviteSentAction(
  entryId: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const { data: entry } = await adminDb
      .from('bolao_entries')
      .select('id, campaign_id, status, whatsapp_invite_opt_in')
      .eq('id', entryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (!entry) return { success: false, error: 'Solicitação não encontrada.' };
    if (!CONFIRMED_ENTRY_STATUSES.has(entry.status as BolaoEntryStatus)) {
      return { success: false, error: 'Convite só pode ser registrado após pagamento confirmado.' };
    }
    if (!entry.whatsapp_invite_opt_in) {
      return { success: false, error: 'Este participante optou por não receber convite do grupo.' };
    }

    const nowIso = new Date().toISOString();
    const { error } = await adminDb
      .from('bolao_entries')
      .update({
        whatsapp_invite_sent_at: nowIso,
        whatsapp_invite_sent_by: user.id,
        updated_at: nowIso,
      })
      .eq('id', entry.id);

    if (error) return { success: false, error: error.message };

    await adminDb.from('bolao_audit_logs').insert({
      tenant_id: tenantId,
      campaign_id: entry.campaign_id,
      entry_id: entry.id,
      actor_id: user.id,
      actor_email: user.email || null,
      action: 'BOLAO_WHATSAPP_INVITE_MARKED_SENT',
      reason: 'Convite do grupo de WhatsApp marcado como enviado.',
    });

    revalidatePath('/admin/bolao');
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao registrar envio do convite.',
    };
  }
}

export async function getAdminBolaoReceiptSignedUrlAction(
  entryId: string,
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const { tenantId } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const { data: entry } = await adminDb
      .from('bolao_entries')
      .select('receipt_storage_path')
      .eq('id', entryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (!entry?.receipt_storage_path) {
      return { success: false, error: 'Nenhum comprovante anexado a esta solicitação.' };
    }

    const { data, error } = await adminDb.storage
      .from(RECEIPT_BUCKET)
      .createSignedUrl(String(entry.receipt_storage_path), 120);

    if (error || !data?.signedUrl) {
      return { success: false, error: 'Não foi possível gerar link temporário do comprovante.' };
    }

    return { success: true, url: data.signedUrl };
  } catch {
    return { success: false, error: 'Erro ao gerar link do comprovante.' };
  }
}

export async function uploadAdminBolaoReceiptAction(
  formData: FormData,
): Promise<{ success: boolean; signedUrl?: string; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const entryId = String(formData.get('entryId') || '').trim();
    const file = formData.get('receipt');
    if (!entryId) return { success: false, error: 'Solicitação não informada.' };
    if (!(file instanceof File)) return { success: false, error: 'Selecione um arquivo (JPG, PNG, WEBP ou PDF).' };

    const fileCheck = validateReceiptFile({ mimeType: file.type, sizeBytes: file.size });
    if (!fileCheck.valid) return { success: false, error: fileCheck.error };

    const { data: entry } = await adminDb
      .from('bolao_entries')
      .select('id, campaign_id, reference_code, status')
      .eq('id', entryId)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (!entry) return { success: false, error: 'Solicitação não encontrada.' };

    const ext =
      file.type === 'application/pdf'
        ? 'pdf'
        : file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
    const storagePath = `${tenantId}/${entry.campaign_id}/${entry.reference_code}-admin-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    let { error: uploadErr } = await adminDb.storage
      .from(RECEIPT_BUCKET)
      .upload(storagePath, buffer, { contentType: file.type, upsert: true });

    if (uploadErr && /bucket|not found/i.test(uploadErr.message || '')) {
      await adminDb.storage.createBucket(RECEIPT_BUCKET, {
        public: false,
        fileSizeLimit: 5242880,
        allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
      });
      const retry = await adminDb.storage
        .from(RECEIPT_BUCKET)
        .upload(storagePath, buffer, { contentType: file.type, upsert: true });
      uploadErr = retry.error;
    }

    if (uploadErr) {
      return { success: false, error: `Falha ao enviar comprovante: ${uploadErr.message}` };
    }

    const nowIso = new Date().toISOString();
    const { error: updateErr } = await adminDb
      .from('bolao_entries')
      .update({
        receipt_storage_path: storagePath,
        receipt_mime_type: file.type,
        receipt_size_bytes: file.size,
        receipt_uploaded_at: nowIso,
        status: entry.status === 'awaiting_payment' ? 'under_review' : entry.status,
        updated_at: nowIso,
      })
      .eq('id', entry.id);

    if (updateErr) return { success: false, error: updateErr.message };

    await adminDb.from('bolao_audit_logs').insert({
      tenant_id: tenantId,
      campaign_id: entry.campaign_id,
      entry_id: entry.id,
      actor_id: user.id,
      actor_email: user.email || null,
      action: 'BOLAO_ADMIN_RECEIPT_UPLOADED',
      reason: 'Comprovante anexado manualmente pelo administrador.',
    });

    const { data: signed } = await adminDb.storage.from(RECEIPT_BUCKET).createSignedUrl(storagePath, 120);
    revalidatePath('/admin/bolao');
    return { success: true, signedUrl: signed?.signedUrl };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao anexar comprovante.',
    };
  }
}

const ALLOWED_LOGO_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']);
const MAX_LOGO_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

export async function uploadAdminBolaoLotteryLogoAction(
  formData: FormData,
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const file = formData.get('logo');
    if (!(file instanceof File)) {
      return { success: false, error: 'Selecione uma imagem para a logomarca da lotérica.' };
    }
    if (!ALLOWED_LOGO_MIMES.has(file.type)) {
      return { success: false, error: 'Formato inválido. Use PNG, JPG, WEBP ou SVG.' };
    }
    if (file.size <= 0 || file.size > MAX_LOGO_SIZE_BYTES) {
      return { success: false, error: 'A imagem deve ter no máximo 2 MB.' };
    }

    const ext =
      file.type === 'image/png'
        ? 'png'
        : file.type === 'image/webp'
          ? 'webp'
          : file.type === 'image/svg+xml'
            ? 'svg'
            : 'jpg';
    const storagePath = `bolao/${tenantId}/lottery-logo-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await adminDb.storage
      .from('business-assets')
      .upload(storagePath, buffer, { contentType: file.type, upsert: true });

    if (uploadErr) {
      return { success: false, error: `Falha ao enviar logomarca: ${uploadErr.message}` };
    }

    const publicUrl = adminDb.storage.from('business-assets').getPublicUrl(storagePath).data.publicUrl;

    const { data: camp } = await adminDb
      .from('bolao_campaigns')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('slug', DEFAULT_SLUG)
      .maybeSingle();

    if (camp) {
      await adminDb
        .from('bolao_campaigns')
        .update({ lottery_logo_url: publicUrl })
        .eq('id', camp.id);

      await adminDb.from('bolao_audit_logs').insert({
        tenant_id: tenantId,
        campaign_id: camp.id,
        actor_id: user.id,
        actor_email: user.email || null,
        action: 'BOLAO_LOTTERY_LOGO_UPDATED',
        reason: 'Logomarca da casa lotérica atualizada via upload.',
      });
    }

    revalidatePath('/bolao-da-virada');
    revalidatePath('/admin/bolao');
    return { success: true, url: publicUrl };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao enviar logomarca da lotérica.',
    };
  }
}

const ALLOWED_SHARE_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SHARE_IMAGE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB

export async function uploadAdminBolaoShareImageAction(
  formData: FormData,
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const file = formData.get('shareImage');
    if (!(file instanceof File)) {
      return { success: false, error: 'Selecione uma imagem para o card de compartilhamento.' };
    }
    if (!ALLOWED_SHARE_IMAGE_MIMES.has(file.type)) {
      return { success: false, error: 'Formato inválido. Use PNG, JPG ou WEBP.' };
    }
    if (file.size <= 0 || file.size > MAX_SHARE_IMAGE_SIZE_BYTES) {
      return { success: false, error: 'A imagem deve ter no máximo 4 MB.' };
    }

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `bolao/${tenantId}/share-card-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadErr } = await adminDb.storage
      .from('business-assets')
      .upload(storagePath, buffer, { contentType: file.type, upsert: true });

    if (uploadErr) {
      return { success: false, error: `Falha ao enviar imagem do card: ${uploadErr.message}` };
    }

    const publicUrl = adminDb.storage.from('business-assets').getPublicUrl(storagePath).data.publicUrl;

    const { data: camp } = await adminDb
      .from('bolao_campaigns')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('slug', DEFAULT_SLUG)
      .maybeSingle();

    if (camp) {
      await adminDb
        .from('bolao_campaigns')
        .update({ share_image_url: publicUrl })
        .eq('id', camp.id);

      await adminDb.from('bolao_audit_logs').insert({
        tenant_id: tenantId,
        campaign_id: camp.id,
        actor_id: user.id,
        actor_email: user.email || null,
        action: 'BOLAO_SHARE_IMAGE_UPDATED',
        reason: 'Imagem do card de compartilhamento (WhatsApp/OG) atualizada via upload.',
      });
    }

    revalidatePath('/bolao-da-virada');
    revalidatePath('/admin/bolao');
    return { success: true, url: publicUrl };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao enviar imagem do card.',
    };
  }
}


const TRANSFER_ERRORS: Record<string, string> = {
  BOLAO_TRANSFER_CAPACITY: 'O bolão de destino não tem vagas suficientes ou está sem capacidade definida.',
  BOLAO_TRANSFER_BALANCE: 'A solicitação não tem essa quantidade de cotas no bolão de origem.',
  BOLAO_TRANSFER_RECEIPTS_ISSUED: 'Há recibos já emitidos nesses bolões. Confira com a lotérica antes de qualquer mudança.',
  BOLAO_TRANSFER_CONSENT_REQUIRED: 'Registre o aceite do participante e o motivo.',
  BOLAO_TRANSFER_STATUS: 'Solicitações canceladas ou em devolução não podem ser transferidas.',
  BOLAO_TRANSFER_INVALID: 'Transferência inválida.',
};

export async function transferAdminBolaoQuotasAction(input: {
  entryId: string;
  fromPoolId: string;
  toPoolId: string;
  quotas: number;
  consentNote: string;
  reason: string;
  requestKey: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const { error } = await adminDb.rpc('bolao_transfer_quotas', {
      p_tenant: tenantId,
      p_entry: input.entryId,
      p_from: input.fromPoolId,
      p_to: input.toPoolId,
      p_quotas: Math.trunc(Number(input.quotas)),
      p_consent_note: input.consentNote,
      p_reason: input.reason,
      p_actor: user.id,
      p_actor_email: user.email || null,
      p_request_key: input.requestKey,
    });
    if (error) {
      const code = Object.keys(TRANSFER_ERRORS).find((key) => error.message.includes(key));
      return { success: false, error: code ? TRANSFER_ERRORS[code] : 'Não foi possível transferir as cotas.' };
    }

    revalidatePath('/admin/bolao');
    revalidatePath('/bolao-da-virada');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao transferir cotas.' };
  }
}

export async function saveAdminBolaoPoolAction(input: {
  poolId: string;
  capacity: number | null;
  salesOpen: boolean;
  showAvailableQuotas: boolean;
  whatsappGroupLink: string | null;
  receiptsIssued: boolean;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const { data: current } = await adminDb
      .from('bolao_pools')
      .select('*')
      .eq('id', input.poolId)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (!current) return { success: false, error: 'Bolão não encontrado.' };

    const capacity = input.capacity == null ? null : Math.trunc(Number(input.capacity));
    if (capacity != null && !(capacity >= 1)) return { success: false, error: 'Capacidade inválida.' };
    if (capacity != null) {
      const { data: rows } = await adminDb
        .from('bolao_allocations')
        .select('quotas, bolao_entries!inner(status)')
        .eq('pool_id', current.id)
        .in('bolao_entries.status', ['payment_confirmed', 'receipts_available']);
      const confirmed = (rows || []).reduce((sum, row) => sum + Number(row.quotas), 0);
      if (capacity < confirmed) {
        return { success: false, error: `Capacidade menor que as ${confirmed} cotas já confirmadas.` };
      }
    }

    const link = input.whatsappGroupLink?.trim() || null;
    if (link && !/^https:\/\//i.test(link)) return { success: false, error: 'O link do grupo deve começar com https://.' };

    const update = {
      capacity,
      sales_open: Boolean(input.salesOpen),
      show_available_quotas: Boolean(input.showAvailableQuotas),
      whatsapp_group_link: link,
      receipts_issued_at: input.receiptsIssued ? (current.receipts_issued_at ?? new Date().toISOString()) : null,
    };
    const { error } = await adminDb
      .from('bolao_pools')
      .update({ ...update, updated_at: new Date().toISOString() })
      .eq('id', current.id);
    if (error) return { success: false, error: error.message };

    await adminDb.from('bolao_audit_logs').insert({
      tenant_id: tenantId,
      campaign_id: current.campaign_id,
      actor_id: user.id,
      actor_email: user.email || null,
      action: 'BOLAO_POOL_UPDATED',
      before_value: {
        capacity: current.capacity,
        sales_open: current.sales_open,
        show_available_quotas: current.show_available_quotas ?? true,
        receipts_issued_at: current.receipts_issued_at,
      },
      after_value: {
        capacity: update.capacity,
        sales_open: update.sales_open,
        show_available_quotas: update.show_available_quotas,
        receipts_issued_at: update.receipts_issued_at,
      },
      reason: `${current.name} atualizado.`,
    });

    revalidatePath('/admin/bolao');
    revalidatePath('/bolao-da-virada');
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao salvar o bolão.' };
  }
}

export async function exportAdminBolaoFullCpfMapAction(campaignId: string): Promise<{
  success: boolean;
  cpfByEntryId?: Record<string, string>;
  error?: string;
}> {
  try {
    const { tenantId, user } = await resolveCanonicalAdminTenant();
    const adminDb = createServiceRoleClient();
    if (!adminDb) return { success: false, error: 'Cliente administrativo indisponível.' };

    const { data: rows, error } = await adminDb
      .from('bolao_entries')
      .select('id, cpf_digits')
      .eq('tenant_id', tenantId)
      .eq('campaign_id', campaignId);

    if (error) return { success: false, error: error.message };

    const cpfByEntryId: Record<string, string> = {};
    for (const row of rows || []) {
      const digits = String((row as { cpf_digits?: string | null }).cpf_digits || '').replace(/\D/g, '').padStart(11, '0');
      cpfByEntryId[String((row as { id: string }).id)] =
        digits.length === 11
          ? `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`
          : digits;
    }

    await adminDb.from('bolao_audit_logs').insert({
      tenant_id: tenantId,
      campaign_id: campaignId,
      actor_id: user.id,
      actor_email: user.email || null,
      action: 'BOLAO_EXPORT_FULL_CPF',
      after_value: { exported_count: Object.keys(cpfByEntryId).length },
      reason: 'Exportação administrativa de planilha com CPF completo para conferência/bilhetes.',
    });

    return { success: true, cpfByEntryId };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao exportar CPFs.' };
  }
}
