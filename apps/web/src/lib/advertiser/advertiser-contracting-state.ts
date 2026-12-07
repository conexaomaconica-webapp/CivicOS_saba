import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { redirect } from 'next/navigation';
import { findAdvertiserBusiness, resolveAdvertiserPortalContext } from '@/lib/advertiser/advertiser-access';
import { resolveSignedBusinessContract } from '@/lib/contracts/contract-signature-status';
import { deriveCanonicalBillingStatus, type CanonicalBillingStatus } from '@/lib/payment/canonical-billing-status';
import { getCommercialPlanName, normalizeCanonicalPlanCode } from '@/lib/billing/plans-service';
import { COMMERCIAL_STATUS } from '@/lib/commercial-onboarding-status';

export type ContractingStatus =
  | 'pending_review'
  | 'correction_required'
  | 'pending_contract'
  | 'pending_signature'
  | 'pending_payment'
  | 'payment_processing'
  | 'active'
  | 'rejected'
  | 'expired'
  | 'suspended'
  | 'cancelled';

export type ContractingStepState = 'completed' | 'current' | 'pending' | 'blocked';

export interface ContractingStepItem {
  key: 'proposal' | 'masonic_link' | 'contract' | 'payment';
  label: string;
  state: ContractingStepState;
}

export interface AdvertiserContractingState {
  businessId: string;
  tenantId: string;
  businessName: string;
  businessSlug: string;
  businessLogo: string | null;
  planCode: 'esquadro' | 'compasso' | 'acacia';
  planName: string;
  paymentMethodChoice: string | null;
  status: ContractingStatus;
  statusLabel: string;
  headline: string;
  description: string;
  isPortalActive: boolean;
  commercialStatus: string | null;
  publicationStatus: string | null;
  masonicStatus: 'pending' | 'verified' | 'rejected' | 'expired' | 'none';
  isAdminPreview?: boolean;
  advertiserName?: string | null;
  advertiserAvatarUrl?: string | null;
  hasContractDraft: boolean;
  hasSignedContract: boolean;
  contractId: string | null;
  contractPublicToken: string | null;
  billingStatus: CanonicalBillingStatus;
  paymentUrl: string | null;
  isPedraFundamental: boolean;
  currentStepIndex: number; // 1..4
  steps: ContractingStepItem[];
  allowedRoutesDuringContracting: string[];
  submittedAt: string | null;
}

export const CONTRACTING_ALLOWED_ROUTES = [
  '/anunciante',
  '/anunciante/contrato',
  '/anunciante/pagamentos',
  '/anunciante/plano',
  '/anunciante/conta',
  '/anunciante/notificacoes',
] as const;

export function isRouteAllowedDuringContracting(pathname: string): boolean {
  const clean = (pathname.split('?')[0] ?? '').replace(/\/+$/, '') || '/';
  if (clean === '/anunciante') return true;
  return CONTRACTING_ALLOWED_ROUTES.filter((r) => r !== '/anunciante').some(
    (allowed) => clean === allowed || clean.startsWith(`${allowed}/`),
  );
}

export interface DeriveContractingStateInput {
  businessId: string;
  tenantId: string;
  businessName: string;
  businessSlug: string;
  businessLogo?: string | null;
  planTier?: string | null;
  paymentMethodChoice?: string | null;
  commercialStatus?: string | null;
  publicationStatus?: string | null;
  isActive?: boolean | null;
  masonicStatus?: string | null;
  hasContractDraft?: boolean;
  hasSignedContract?: boolean;
  contractId?: string | null;
  contractPublicToken?: string | null;
  billingStatus?: CanonicalBillingStatus;
  paymentUrl?: string | null;
  hasAdministrativeException?: boolean;
  isPedraFundamental?: boolean;
  submittedAt?: string | null;
}

const VERIFIED_COMMERCIAL_STATUSES = new Set<string>([
  COMMERCIAL_STATUS.VINCULO_VERIFICADO,
  COMMERCIAL_STATUS.DADOS_COMERCIAIS_CONFERIDOS,
  COMMERCIAL_STATUS.CONTRATO_GERADO,
  COMMERCIAL_STATUS.CONTRATO_ENVIADO,
  COMMERCIAL_STATUS.CONTRATO_ASSINADO,
  COMMERCIAL_STATUS.AGUARDANDO_PAGAMENTO,
  COMMERCIAL_STATUS.PAGAMENTO_CONFIRMADO,
  COMMERCIAL_STATUS.PUBLICADO,
]);

export function normalizeMasonicLinkStatus(
  rawStatus?: string | null,
  commercialStatus?: string | null,
  publicationStatus?: string | null,
): 'pending' | 'verified' | 'rejected' | 'expired' | 'none' {
  const s = (rawStatus || '').trim().toLowerCase();
  if (s === 'verified' || s === 'approved' || s === 'active') return 'verified';
  if (s === 'rejected') return 'rejected';
  if (s === 'expired') return 'expired';
  if (s === 'pending' || s === 'pending_review' || s === 'in_review' || s === 'draft') return 'pending';

  const pub = (publicationStatus || '').trim().toLowerCase();
  const comm = (commercialStatus || '').trim().toLowerCase();
  if (pub === 'published' || VERIFIED_COMMERCIAL_STATUSES.has(comm)) {
    return 'verified';
  }
  return 'none';
}

/**
 * Função pura que deriva o estado de contratação do Portal do Anunciante
 * a partir das fontes reais (empresa, vínculo, contrato, cobrança), sem fonte paralela.
 */
export function deriveAdvertiserContractingState(
  input: DeriveContractingStateInput,
): AdvertiserContractingState {
  const planCode = normalizeCanonicalPlanCode(input.planTier);
  const planName = getCommercialPlanName(planCode);
  const commStatus = (input.commercialStatus || '').trim().toLowerCase() || null;
  const pubStatus = (input.publicationStatus || '').trim().toLowerCase() || null;
  const masonicStatus = normalizeMasonicLinkStatus(input.masonicStatus, commStatus, pubStatus);
  const billingStatus: CanonicalBillingStatus = input.billingStatus || 'not_started';
  const hasSignedContract = Boolean(input.hasSignedContract);
  const hasContractDraft = Boolean(input.hasContractDraft || hasSignedContract);
  const isPaid = billingStatus === 'paid' || Boolean(input.hasAdministrativeException);

  let status: ContractingStatus = 'pending_review';

  // 1. Estados terminais / restritivos precedem qualquer liberação (inclusive legados publicados)
  if (pubStatus === 'rejected' || masonicStatus === 'rejected') {
    status = 'rejected';
  } else if (
    pubStatus === 'suspended' ||
    (input.isActive === false &&
      (pubStatus === 'published' ||
        commStatus === COMMERCIAL_STATUS.PUBLICADO ||
        isPaid))
  ) {
    status = 'suspended';
  } else if (
    billingStatus === 'canceled' ||
    (billingStatus === 'refunded' && !input.hasAdministrativeException)
  ) {
    status = 'cancelled';
  } else if (billingStatus === 'overdue' && !isPaid) {
    status = 'expired';
  } else if (
    // 2. Liberação completa:
    //    - Novos anunciantes: exige simultaneamente vínculo aprovado + contrato assinado + pagamento/exceção válida
    //    - Anunciantes legados já publicados sem bloqueios acima: preservados
    (masonicStatus === 'verified' && hasSignedContract && isPaid) ||
    (pubStatus === 'published' && input.isActive !== false)
  ) {
    status = 'active';
  } else if (pubStatus === 'correction_requested') {
    status = 'correction_required';
  } else if (
    masonicStatus !== 'verified' &&
    commStatus !== COMMERCIAL_STATUS.VINCULO_VERIFICADO &&
    commStatus !== COMMERCIAL_STATUS.CONTRATO_GERADO &&
    commStatus !== COMMERCIAL_STATUS.CONTRATO_ENVIADO &&
    commStatus !== COMMERCIAL_STATUS.CONTRATO_ASSINADO &&
    commStatus !== COMMERCIAL_STATUS.AGUARDANDO_PAGAMENTO
  ) {
    status = 'pending_review';
  } else if (!hasContractDraft) {
    status = 'pending_contract';
  } else if (!hasSignedContract) {
    status = 'pending_signature';
  } else if (billingStatus === 'pending' && input.paymentUrl) {
    status = 'pending_payment';
  } else if (billingStatus === 'pending') {
    status = 'payment_processing';
  } else {
    status = 'pending_payment';
  }

  const isPortalActive = status === 'active';

  const copyMap: Record<
    ContractingStatus,
    { label: string; headline: string; description: string; stepIndex: number }
  > = {
    pending_review: {
      label: 'Em análise',
      headline: 'Sua proposta está em análise',
      description:
        'Recebemos sua solicitação para anunciar na Conexão Maçônica. Nossa equipe está verificando seus dados e seu vínculo maçônico.',
      stepIndex: 1,
    },
    correction_required: {
      label: 'Correção solicitada',
      headline: 'Precisamos de um ajuste nos dados enviados',
      description:
        'Nossa equipe identificou uma pendência nas informações enviadas. Confira as notificações ou fale com o atendimento para prosseguir.',
      stepIndex: 1,
    },
    pending_contract: {
      label: 'Contrato em preparação',
      headline: 'Vínculo aprovado! Contrato em preparação',
      description:
        'Seu vínculo maçônico foi confirmado pela administração. Em breve o contrato digital ficará disponível para assinatura aqui no portal.',
      stepIndex: 2,
    },
    pending_signature: {
      label: 'Aguardando assinatura',
      headline: 'Seu contrato está pronto para assinatura',
      description:
        'Leia os termos com atenção e realize a assinatura eletrônica pelo portal ou pelo link enviado pela nossa equipe.',
      stepIndex: 3,
    },
    pending_payment: {
      label: 'Aguardando pagamento',
      headline: 'Contrato assinado! Checkout disponível',
      description:
        'Sua assinatura foi confirmada. Realize o pagamento do plano selecionado para liberar automaticamente o Portal do Anunciante completo.',
      stepIndex: 4,
    },
    payment_processing: {
      label: 'Pagamento em processamento',
      headline: 'Aguardando confirmação do pagamento',
      description:
        'Identificamos sua tentativa ou cobrança em aberto. Assim que o servidor confirmar a compensação, seu portal será liberado automaticamente.',
      stepIndex: 4,
    },
    active: {
      label: 'Ativo',
      headline: 'Portal do Anunciante ativo',
      description: 'Sua contratação está concluída e todos os recursos do seu plano estão liberados.',
      stepIndex: 4,
    },
    rejected: {
      label: 'Não aprovada',
      headline: 'Proposta não aprovada na verificação',
      description:
        'Não foi possível aprovar a solicitação com os dados atuais. Entre em contato com nossa equipe para esclarecimentos.',
      stepIndex: 1,
    },
    expired: {
      label: 'Expirada',
      headline: 'Prazo da contratação expirado',
      description:
        'A cobrança vinculada a esta contratação venceu. Solicite uma nova emissão para retomar a ativação.',
      stepIndex: 4,
    },
    suspended: {
      label: 'Suspenso',
      headline: 'Acesso comercial temporariamente suspenso',
      description:
        'O acesso completo ao portal está suspenso no momento. Fale com a equipe da Conexão Maçônica para regularização.',
      stepIndex: 4,
    },
    cancelled: {
      label: 'Cancelada',
      headline: 'Contratação cancelada',
      description:
        'Esta contratação foi cancelada. Caso deseje iniciar uma nova proposta, entre em contato com o suporte.',
      stepIndex: 4,
    },
  };

  const meta = copyMap[status];

  const step1State: ContractingStepState =
    status === 'rejected' ? 'blocked' : 'completed';
  const step2State: ContractingStepState =
    status === 'rejected'
      ? 'blocked'
      : status === 'pending_review' || status === 'correction_required'
        ? 'current'
        : 'completed';
  const step3State: ContractingStepState =
    status === 'rejected'
      ? 'blocked'
      : hasSignedContract || status === 'active'
        ? 'completed'
        : status === 'pending_signature' || status === 'pending_contract'
          ? 'current'
          : 'pending';
  const step4State: ContractingStepState =
    status === 'rejected' || status === 'cancelled' || status === 'suspended'
      ? 'blocked'
      : status === 'active' || isPaid
        ? 'completed'
        : status === 'pending_payment' || status === 'payment_processing' || status === 'expired'
          ? 'current'
          : 'pending';

  return {
    businessId: input.businessId,
    tenantId: input.tenantId,
    businessName: input.businessName,
    businessSlug: input.businessSlug,
    businessLogo: input.businessLogo ?? null,
    planCode,
    planName,
    paymentMethodChoice: input.paymentMethodChoice ?? null,
    status,
    statusLabel: meta.label,
    headline: meta.headline,
    description: meta.description,
    isPortalActive,
    commercialStatus: commStatus,
    publicationStatus: pubStatus,
    masonicStatus,
    hasContractDraft,
    hasSignedContract,
    contractId: input.contractId ?? null,
    contractPublicToken: input.contractPublicToken ?? null,
    billingStatus,
    paymentUrl: input.paymentUrl ?? null,
    isPedraFundamental: Boolean(input.isPedraFundamental),
    currentStepIndex: meta.stepIndex,
    steps: [
      { key: 'proposal', label: 'Proposta enviada', state: step1State },
      { key: 'masonic_link', label: 'Vínculo aprovado', state: step2State },
      { key: 'contract', label: 'Contrato assinado', state: step3State },
      { key: 'payment', label: 'Pagamento confirmado', state: step4State },
    ],
    allowedRoutesDuringContracting: [...CONTRACTING_ALLOWED_ROUTES],
    submittedAt: input.submittedAt ?? null,
  };
}

/**
 * Resolve o estado real de contratação do anunciante autenticado diretamente do banco.
 */
export async function resolveAdvertiserContractingState(
  preferredBusinessId?: string | null,
): Promise<AdvertiserContractingState | null> {
  const supabase = await createServerSideClient();
  const { data: userRes } = await supabase.auth.getUser();
  if (!userRes?.user) return null;

  const portalCtx =
    typeof resolveAdvertiserPortalContext === 'function'
      ? await resolveAdvertiserPortalContext(supabase, userRes.user.id, preferredBusinessId)
      : {
          business: await findAdvertiserBusiness(supabase, userRes.user.id, preferredBusinessId),
          isAdminPreview: false,
          advertiserAccount: { name: null, avatarUrl: null },
        };
  const business = portalCtx.business;
  if (!business?.id) return null;

  const reader = (createServiceRoleClient() ?? supabase) as any;

  const [masonicRes, contractRes, invoiceRes, termsRes, pedraRes] = await Promise.all([
    reader
      .from('business_masonic_links')
      .select('status')
      .eq('business_id', business.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    resolveSignedBusinessContract(reader, business.id),
    reader
      .from('invoices')
      .select('id, status, paid_at, payment_method, created_at')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false }),
    reader
      .from('business_commercial_terms')
      .select('payment_method, amount_cents, commercial_modality')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    reader
      .from('business_recognitions')
      .select('id')
      .eq('business_id', business.id)
      .eq('recognition_key', 'pedra_fundamental')
      .eq('is_active', true)
      .maybeSingle(),
  ]);

  // Também checa contratos aguardando assinatura (sem aceite ainda) para expor token/id
  let pendingContract: { id: string; status: string; public_token?: string | null } | null = null;
  if (!contractRes.contract) {
    const { data: draftRows } = await reader
      .from('contracts')
      .select('id, status, public_token')
      .eq('business_id', business.id)
      .in('status', ['draft', 'awaiting_signature'])
      .order('created_at', { ascending: false })
      .limit(1);
    pendingContract = draftRows?.[0] ?? null;
  } else {
    const { data: signedDetails } = await reader
      .from('contracts')
      .select('id, status, public_token')
      .eq('id', contractRes.contract.id)
      .maybeSingle();
    pendingContract = signedDetails ?? null;
  }

  const invoiceRows: any[] = Array.isArray(invoiceRes?.data)
    ? invoiceRes.data
    : invoiceRes?.data
      ? [invoiceRes.data]
      : [];
  const paidInvoice = invoiceRows.find(
    (inv) => String(inv?.status || '').trim().toLowerCase() === 'paid',
  );
  const latestInvoice = paidInvoice ?? invoiceRows[0] ?? null;

  const invoiceIds = invoiceRows.map((inv) => inv?.id).filter(Boolean);
  let paymentRows: any[] = [];
  if (invoiceIds.length > 0) {
    const payRes = await reader
      .from('payments')
      .select('id, invoice_id, status, created_at')
      .in('invoice_id', invoiceIds)
      .order('created_at', { ascending: false });
    paymentRows = Array.isArray(payRes?.data)
      ? payRes.data
      : payRes?.data
        ? [payRes.data]
        : [];
  }
  const paidPayment = paymentRows.find((p) =>
    ['succeeded', 'paid', 'confirmed', 'received', 'approved'].includes(
      String(p?.status || '').trim().toLowerCase(),
    ),
  );
  const latestPayment = paidPayment ?? paymentRows[0] ?? null;

  const billing = deriveCanonicalBillingStatus({
    invoiceStatus: latestInvoice?.status ?? null,
    paymentStatus: latestPayment?.status ?? null,
    hasInvoices: Boolean(latestInvoice || latestPayment),
  });

  let paymentUrl: string | null = (latestInvoice as any)?.payment_url ?? null;
  if (!paymentUrl && billing.status !== 'paid' && latestInvoice?.id) {
    try {
      const { data: attemptRow } = await reader
        .from('payment_attempts')
        .select('payload_received')
        .eq('invoice_id', latestInvoice.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const payload = attemptRow?.payload_received as Record<string, any> | null | undefined;
      paymentUrl = payload?.invoiceUrl || payload?.bankSlipUrl || payload?.init_point || null;
    } catch {
      paymentUrl = null;
    }
  }

  const hasSignedContract = Boolean(
    contractRes.acceptance || contractRes.contract?.status === 'signed',
  );

  const termsData = termsRes?.data as any;
  const rawModality = String(termsData?.commercial_modality || termsData?.payment_method || '').toLowerCase();
  const hasAdministrativeException = Boolean(
    termsData?.is_courtesy === true ||
      termsData?.discount_percent === 100 ||
      ['permuta_100', 'parceria', 'cortesia'].includes(rawModality) ||
      (typeof termsData?.amount_cents === 'number' && termsData.amount_cents === 0),
  );

  const derived = deriveAdvertiserContractingState({
    businessId: business.id,
    tenantId: business.tenant_id,
    businessName: business.name,
    businessSlug: business.slug || '',
    businessLogo: business.logo_url ?? null,
    planTier: business.plan_tier || business.plan_code,
    paymentMethodChoice: business.preferred_payment_method ?? null,
    commercialStatus: business.commercial_status ?? null,
    publicationStatus: business.publication_status ?? null,
    isActive: business.is_active ?? true,
    masonicStatus: masonicRes?.data?.status ?? business.masonic_validation_status ?? null,
    hasContractDraft: Boolean(pendingContract || contractRes.contract),
    hasSignedContract,
    contractId: contractRes.contract?.id ?? pendingContract?.id ?? null,
    contractPublicToken: pendingContract?.public_token ?? null,
    billingStatus: billing.status,
    paymentUrl,
    hasAdministrativeException,
    isPedraFundamental: Boolean(pedraRes?.data?.id),
    submittedAt: business.created_at ?? null,
  });

  return {
    ...derived,
    isAdminPreview: portalCtx.isAdminPreview,
    advertiserName: portalCtx.advertiserAccount.name,
    advertiserAvatarUrl: portalCtx.advertiserAccount.avatarUrl,
  };
}

/**
 * Guarda server-side obrigatório para rotas e Server Actions restritas ao anunciante ativo.
 * Lança erro explícito caso o anunciante ainda esteja em fase de contratação.
 */
export async function assertAdvertiserPortalActive(
  preferredBusinessId?: string | null,
): Promise<AdvertiserContractingState> {
  const state = await resolveAdvertiserContractingState(preferredBusinessId);
  if (!state) {
    throw new Error('UNAUTHORIZED: Sessão de anunciante não localizada.');
  }
  if (!state.isPortalActive) {
    throw new Error(
      `CONTRACTING_PORTAL_RESTRICTED: Funcionalidade indisponível durante a etapa "${state.statusLabel}". Conclua a contratação para liberar o Portal do Anunciante.`,
    );
  }
  return state;
}

export async function guardActivePortalMutation(
  preferredBusinessId?: string | null,
): Promise<{ ok: true; state: AdvertiserContractingState } | { ok: false; message: string }> {
  try {
    const state = await assertAdvertiserPortalActive(preferredBusinessId);
    return { ok: true, state };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Acesso restrito: conclua a contratação para editar o anúncio.',
    };
  }
}

/**
 * Guarda server-side para páginas restritas de /anunciante/*.
 * Redireciona para /anunciante caso o anunciante ainda esteja em fase de contratação.
 */
export async function requireActiveAdvertiserPortal(
  preferredBusinessId?: string | null,
): Promise<AdvertiserContractingState | null> {
  const state = await resolveAdvertiserContractingState(preferredBusinessId);
  if (state && !state.isPortalActive) {
    redirect('/anunciante');
  }
  return state;
}
