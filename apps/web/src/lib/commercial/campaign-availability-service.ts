import { PEDRA_FUNDAMENTAL_PRICING } from '@/lib/payment/payment-rules-types';

export type CommercialCampaignStatus =
  | 'draft'
  | 'scheduled'
  | 'active'
  | 'paused'
  | 'ended'
  | 'archived';

const validCampaignStatuses = new Set<string>(['draft', 'scheduled', 'active', 'paused', 'ended', 'archived']);

export interface CommercialCampaignSummary {
  id: string | null;
  tenantId: string;
  code: string;
  name: string;
  description: string | null;
  planCode: string;
  status: CommercialCampaignStatus;
  visibility: 'public' | 'private_link' | 'admin_only';
  payInFullCents: number;
  installmentTotalCents: number;
  installmentsMax: number;
  contractDurationMonths: number;
  recognitionKey: string | null;
  maxRedemptions: number | null;
  redeemedCount: number;
  allowPendingCompletion: boolean;
  allowAdminException: boolean;
  startsAt: string | null;
  endsAt: string | null;
  endedAt: string | null;
  source: 'database' | 'fallback';
}

export interface CampaignExceptionRecord {
  id: string;
  campaignId: string;
  businessId: string | null;
  leadId: string | null;
  targetDocument: string | null;
  targetEmail: string | null;
  justification: string;
  status: 'authorized' | 'consumed' | 'revoked' | 'expired';
  authorizedBy: string;
  expiresAt: string | null;
  consumedBusinessId: string | null;
  consumedAt: string | null;
  createdAt: string;
}

export const PEDRA_FUNDAMENTAL_CAMPAIGN_CODE = 'PEDRA_FUNDAMENTAL';

export type CampaignVisibility = 'public' | 'private_link' | 'admin_only';

export interface PublicCampaignOffer {
  id: string;
  code: string;
  name: string;
  description: string | null;
  planCode: 'esquadro' | 'compasso' | 'acacia';
  payInFullCents: number;
  installmentTotalCents: number;
  installmentsMax: number;
  contractDurationMonths: number;
  maxRedemptions: number | null;
  redeemedCount: number;
  remainingSlots: number | null;
  endsAt: string | null;
}

export function normalizeCampaignPlanCode(planCode: string | null | undefined): 'esquadro' | 'compasso' | 'acacia' {
  const normalized = String(planCode || '').trim().toLowerCase();
  if (normalized === 'bronze' || normalized === 'esquadro') return 'esquadro';
  if (normalized === 'prata' || normalized === 'compasso') return 'compasso';
  return 'acacia';
}

export function toPublicCampaignOffer(campaign: CommercialCampaignSummary): PublicCampaignOffer | null {
  if (!campaign.id || campaign.source !== 'database') return null;
  const remainingSlots =
    typeof campaign.maxRedemptions === 'number' && campaign.maxRedemptions > 0
      ? Math.max(0, campaign.maxRedemptions - campaign.redeemedCount)
      : null;

  return {
    id: campaign.id,
    code: campaign.code,
    name: campaign.name,
    description: campaign.description,
    planCode: normalizeCampaignPlanCode(campaign.planCode),
    payInFullCents: campaign.payInFullCents,
    installmentTotalCents: campaign.installmentTotalCents,
    installmentsMax: campaign.installmentsMax,
    contractDurationMonths: campaign.contractDurationMonths,
    maxRedemptions: campaign.maxRedemptions,
    redeemedCount: campaign.redeemedCount,
    remainingSlots,
    endsAt: campaign.endsAt,
  };
}

function mapCampaignRowToSummary(data: any): CommercialCampaignSummary {
  return {
    id: data.id,
    tenantId: data.tenant_id,
    code: data.code,
    name: data.name,
    description: data.description ?? null,
    planCode: data.plan_code || 'acacia',
    status: data.status as CommercialCampaignStatus,
    visibility: data.visibility || 'admin_only',
    payInFullCents: Number(data.pay_in_full_cents ?? PEDRA_FUNDAMENTAL_PRICING.payInFullCents),
    installmentTotalCents: Number(data.installment_total_cents ?? PEDRA_FUNDAMENTAL_PRICING.installmentTotalCents),
    installmentsMax: Number(data.installments_max ?? PEDRA_FUNDAMENTAL_PRICING.installmentsMax),
    contractDurationMonths: Number(data.contract_duration_months ?? 24),
    recognitionKey: data.recognition_key ?? null,
    maxRedemptions: data.max_redemptions ?? null,
    redeemedCount: Number(data.redeemed_count ?? 0),
    allowPendingCompletion: data.allow_pending_completion === true,
    allowAdminException: data.allow_admin_exception === true,
    startsAt: data.starts_at ?? null,
    endsAt: data.ends_at ?? null,
    endedAt: data.ended_at ?? null,
    source: 'database',
  };
}

function normalizeDoc(value?: string | null): string {
  return String(value || '').replace(/\D/g, '');
}

function normalizeEmail(value?: string | null): string {
  return String(value || '').trim().toLowerCase();
}

export function isCampaignWindowOpen(
  campaign: Pick<CommercialCampaignSummary, 'status' | 'startsAt' | 'endsAt' | 'maxRedemptions' | 'redeemedCount'>,
  now: Date = new Date()
): boolean {
  if (campaign.status !== 'active') return false;
  if (campaign.startsAt && new Date(campaign.startsAt) > now) return false;
  if (campaign.endsAt && new Date(campaign.endsAt) <= now) return false;
  if (
    typeof campaign.maxRedemptions === 'number' &&
    campaign.maxRedemptions > 0 &&
    campaign.redeemedCount >= campaign.maxRedemptions
  ) {
    return false;
  }
  return true;
}

export async function getCommercialCampaignByCode(
  dbClient: any,
  tenantId: string,
  code: string = PEDRA_FUNDAMENTAL_CAMPAIGN_CODE
): Promise<CommercialCampaignSummary> {
  try {
    const { data, error } = await dbClient
      .from('commercial_campaigns')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('code', code)
      .maybeSingle();

    if (!error && data?.id && validCampaignStatuses.has(data.status)) {
      return mapCampaignRowToSummary(data);
    }
  } catch {
    // Fallback controlado caso a migration 255 ainda não tenha sido aplicada no ambiente
  }

  return {
    id: null,
    tenantId,
    code,
    name: 'Pedra Fundamental — Lançamento Oficial',
    description: 'Condição especial de lançamento (Plano Acácia Bienal 24 meses).',
    planCode: 'acacia',
    status: 'draft',
    visibility: 'admin_only',
    payInFullCents: PEDRA_FUNDAMENTAL_PRICING.payInFullCents,
    installmentTotalCents: PEDRA_FUNDAMENTAL_PRICING.installmentTotalCents,
    installmentsMax: PEDRA_FUNDAMENTAL_PRICING.installmentsMax,
    contractDurationMonths: 24,
    recognitionKey: 'pedra_fundamental',
    maxRedemptions: null,
    redeemedCount: 0,
    allowPendingCompletion: false,
    allowAdminException: false,
    startsAt: null,
    endsAt: null,
    endedAt: null,
    source: 'fallback',
  };
}

export async function listCampaignExceptions(
  dbClient: any,
  tenantId: string,
  campaignCode: string = PEDRA_FUNDAMENTAL_CAMPAIGN_CODE
): Promise<CampaignExceptionRecord[]> {
  try {
    const campaign = await getCommercialCampaignByCode(dbClient, tenantId, campaignCode);
    if (!campaign.id) return [];

    const { data, error } = await dbClient
      .from('commercial_campaign_exceptions')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('campaign_id', campaign.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => ({
      id: row.id,
      campaignId: row.campaign_id,
      businessId: row.business_id ?? null,
      leadId: row.lead_id ?? null,
      targetDocument: row.target_document ?? null,
      targetEmail: row.target_email ?? null,
      justification: row.justification,
      status: row.status,
      authorizedBy: row.authorized_by,
      expiresAt: row.expires_at ?? null,
      consumedBusinessId: row.consumed_business_id ?? null,
      consumedAt: row.consumed_at ?? null,
      createdAt: row.created_at,
    }));
  } catch {
    return [];
  }
}

export interface EnrollmentCheckInput {
  tenantId: string;
  campaignCode?: string;
  businessId?: string | null;
  targetDocument?: string | null;
  targetEmail?: string | null;
  exceptionId?: string | null;
  consumeSlot?: boolean;
}

export interface EnrollmentCheckResult {
  allowed: boolean;
  mode: 'active_campaign' | 'pending_completion' | 'authorized_exception' | 'blocked';
  campaign: CommercialCampaignSummary;
  exceptionId: string | null;
  error?: string;
}

/**
 * Gate canônico no backend para novas adesões ou conclusão de contratações pendentes.
 * - Preserva contratações legítimas já iniciadas em business_commercial_terms (allowPendingCompletion).
 * - Quando encerrada/pausada, só permite mediante exceção individual vinculada a empresa/lead/documento/e-mail.
 * - Nunca faz desbloqueio global temporário.
 */
export async function validateCampaignEnrollment(
  dbClient: any,
  input: EnrollmentCheckInput
): Promise<EnrollmentCheckResult> {
  const code = input.campaignCode || PEDRA_FUNDAMENTAL_CAMPAIGN_CODE;
  const campaign = await getCommercialCampaignByCode(dbClient, input.tenantId, code);

  const unavailable: EnrollmentCheckResult = {
    allowed: false,
    mode: 'blocked',
    campaign,
    exceptionId: null,
    error: 'Não foi possível confirmar a disponibilidade da promoção. O Plano Acácia regular continua disponível.',
  };
  if (campaign.source !== 'database' || !campaign.id) return unavailable;

  // 1. Contratação pendente já existente em business_commercial_terms
  if (input.businessId && campaign.allowPendingCompletion) {
    try {
      const { data: existingTerms, error } = await dbClient
        .from('business_commercial_terms')
        .select('id, is_pedra_fundamental, campaign_code')
        .eq('tenant_id', input.tenantId)
        .eq('business_id', input.businessId)
        .maybeSingle();

      if (error) return unavailable;
      if (
        existingTerms &&
        (existingTerms.is_pedra_fundamental || existingTerms.campaign_code === code)
      ) {
        return {
          allowed: true,
          mode: 'pending_completion',
          campaign,
          exceptionId: null,
        };
      }
    } catch {
      return unavailable;
    }
  }

  // 2. Se a campanha está no banco e consumeSlot foi solicitado, usa RPC transacional race-safe
  if (input.consumeSlot) {
    try {
      const { data: rpcRows, error: rpcErr } = await dbClient.rpc('consume_commercial_campaign_slot', {
        p_tenant_id: input.tenantId,
        p_campaign_code: code,
        p_business_id: input.businessId ?? null,
        p_target_document: input.targetDocument ?? null,
        p_target_email: input.targetEmail ?? null,
        p_exception_id: input.exceptionId ?? null,
      });

      const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      if (!rpcErr && row) {
        if (row.allowed === true) {
          return {
            allowed: true,
            mode: row.used_exception_id ? 'authorized_exception' : 'active_campaign',
            campaign,
            exceptionId: row.used_exception_id ?? null,
          };
        }
        return {
          allowed: false,
          mode: 'blocked',
          campaign,
          exceptionId: null,
          error: buildClosedCampaignMessage(campaign, row.reason),
        };
      }
    } catch {
      return unavailable;
    }
    return unavailable;
  }

  // 3. Prévia somente leitura. A concessão depende da transação no banco.
  if (isCampaignWindowOpen(campaign)) {
    return {
      allowed: true,
      mode: 'active_campaign',
      campaign,
      exceptionId: null,
    };
  }

  // 4. Exceção individual vinculada
  if (campaign.allowAdminException && ['active', 'paused', 'ended'].includes(campaign.status) && (campaign.maxRedemptions === null || campaign.redeemedCount < campaign.maxRedemptions)) {
    const doc = normalizeDoc(input.targetDocument);
    const email = normalizeEmail(input.targetEmail);
    const exceptions = await listCampaignExceptions(dbClient, input.tenantId, code);
    const now = new Date();
    const matched = exceptions.find((exc) => {
      if (exc.status !== 'authorized') return false;
      if (exc.expiresAt && new Date(exc.expiresAt) <= now) return false;
      if (input.exceptionId && exc.id !== input.exceptionId) return false;
      if (exc.leadId) return false;
      if (exc.businessId && exc.businessId !== input.businessId) return false;
      if (exc.targetDocument && (!doc || normalizeDoc(exc.targetDocument) !== doc)) return false;
      if (exc.targetEmail && (!email || normalizeEmail(exc.targetEmail) !== email)) return false;
      return Boolean(exc.businessId || exc.targetDocument || exc.targetEmail);
    });

    if (matched) {
      return {
        allowed: true,
        mode: 'authorized_exception',
        campaign,
        exceptionId: matched.id,
      };
    }
  }

  return {
    allowed: false,
    mode: 'blocked',
    campaign,
    exceptionId: null,
    error: buildClosedCampaignMessage(campaign),
  };
}

function buildClosedCampaignMessage(campaign: CommercialCampaignSummary, reason?: string): string {
  if (reason === 'CAMPAIGN_CAPACITY_REACHED' || (campaign.maxRedemptions && campaign.redeemedCount >= campaign.maxRedemptions)) {
    return `A campanha ${campaign.name} atingiu o limite de adesões.`;
  }
  if (campaign.status === 'paused' || reason === 'CAMPAIGN_PAUSED') {
    return `A campanha ${campaign.name} está temporariamente pausada. Novas adesões exigem exceção administrativa vinculada.`;
  }
  return `A campanha ${campaign.name} está encerrada para novas adesões públicas e administrativas convencionais. Utilize o Plano Acácia regular ou registre uma exceção vinculada à empresa/lead.`;
}

export async function getCommercialCampaignById(
  dbClient: any,
  tenantId: string,
  campaignId: string,
): Promise<CommercialCampaignSummary | null> {
  if (!campaignId || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(campaignId)) {
    return null;
  }
  try {
    const { data, error } = await dbClient
      .from('commercial_campaigns')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('id', campaignId)
      .maybeSingle();

    if (error || !data?.id || !validCampaignStatuses.has(data.status)) {
      return null;
    }
    return mapCampaignRowToSummary(data);
  } catch {
    return null;
  }
}

export async function listActiveGeneralCampaigns(
  dbClient: any,
  tenantId: string,
  options?: {
    visibility?: CampaignVisibility | CampaignVisibility[];
    now?: Date;
  },
): Promise<CommercialCampaignSummary[]> {
  try {
    let query = dbClient
      .from('commercial_campaigns')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
      .neq('code', PEDRA_FUNDAMENTAL_CAMPAIGN_CODE)
      .order('created_at', { ascending: false })
      .limit(50);

    if (options?.visibility) {
      if (Array.isArray(options.visibility)) {
        query = query.in('visibility', options.visibility);
      } else {
        query = query.eq('visibility', options.visibility);
      }
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) return [];

    const now = options?.now ?? new Date();
    return data
      .filter((row: any) => row?.id && validCampaignStatuses.has(row.status))
      .map(mapCampaignRowToSummary)
      .filter((campaign: CommercialCampaignSummary) => isCampaignWindowOpen(campaign, now));
  } catch {
    return [];
  }
}

export async function validateGeneralCampaignForChannel(
  dbClient: any,
  input: {
    tenantId: string;
    campaignId: string;
    expectedVisibility?: CampaignVisibility;
    now?: Date;
  },
): Promise<{
  allowed: boolean;
  campaign: CommercialCampaignSummary | null;
  error?: string;
}> {
  const campaign = await getCommercialCampaignById(dbClient, input.tenantId, input.campaignId);
  if (!campaign || campaign.code === PEDRA_FUNDAMENTAL_CAMPAIGN_CODE) {
    return {
      allowed: false,
      campaign: null,
      error: 'Campanha promocional não encontrada para este tenant.',
    };
  }

  if (input.expectedVisibility && campaign.visibility !== input.expectedVisibility) {
    return {
      allowed: false,
      campaign,
      error: 'Esta campanha não está disponível para este canal de contratação.',
    };
  }

  if (!isCampaignWindowOpen(campaign, input.now ?? new Date())) {
    return {
      allowed: false,
      campaign,
      error: buildClosedCampaignMessage(campaign),
    };
  }

  return {
    allowed: true,
    campaign,
  };
}

