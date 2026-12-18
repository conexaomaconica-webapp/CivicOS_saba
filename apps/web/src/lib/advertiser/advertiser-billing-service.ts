'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerSideClient } from '@/lib/supabase/server';
import { AsaasPaymentProvider } from '@/lib/payment/asaas-payment-provider';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { findAdvertiserBusiness, resolveAdvertiserPortalContext } from '@/lib/advertiser/advertiser-access';
import { getSignedContractSnapshotAction } from '@/app/actions/contract-actions';
import { assertOperationalTenantId } from '@/lib/tenant/tenant-policy';
import { fetchTenantPlans, getCanonicalPlanByCode, normalizeCanonicalPlanCode, type CommercialPlan } from '@/lib/billing/plans-service';
import { resolveAdvertiserRenewalDate, formatAdvertiserRenewalDate } from '@/lib/advertiser/advertiser-renewal';
import { submitBusinessChangeRequest } from '@/lib/advertiser/change-requests';
import {
  deriveCanonicalBillingStatus,
  type CanonicalBillingStatus,
} from '@/lib/payment/canonical-billing-status';
import type { AppDatabase } from '@/types/database-extensions';

export { deriveCanonicalBillingStatus };
export type { CanonicalBillingStatus };

type BillingExtraTables = {
  business_change_requests: {
    Row: {
      id: string;
      business_id: string;
      entity_type: string;
      status: string;
      payload: { target_plan_name?: string | null; [key: string]: unknown } | null;
      submitted_at: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [];
  };
  business_commercial_terms: {
    Row: AppDatabase['public']['Tables']['business_commercial_terms']['Row'] & {
      commercial_modality?: string | null;
      is_courtesy?: boolean | null;
      discount_percent?: number | null;
    };
    Insert: AppDatabase['public']['Tables']['business_commercial_terms']['Insert'];
    Update: AppDatabase['public']['Tables']['business_commercial_terms']['Update'];
    Relationships: AppDatabase['public']['Tables']['business_commercial_terms']['Relationships'];
  };
  subscriptions: {
    Row: AppDatabase['public']['Tables']['subscriptions']['Row'] & {
      contract_term?: string | null;
    };
    Insert: AppDatabase['public']['Tables']['subscriptions']['Insert'];
    Update: AppDatabase['public']['Tables']['subscriptions']['Update'];
    Relationships: AppDatabase['public']['Tables']['subscriptions']['Relationships'];
  };
  invoices: {
    Row: AppDatabase['public']['Tables']['invoices']['Row'] & {
      payment_method?: string | null;
    };
    Insert: AppDatabase['public']['Tables']['invoices']['Insert'];
    Update: AppDatabase['public']['Tables']['invoices']['Update'];
    Relationships: AppDatabase['public']['Tables']['invoices']['Relationships'];
  };
};

type BillingDatabase = Omit<AppDatabase, 'public'> & {
  public: Omit<AppDatabase['public'], 'Tables'> & {
    Tables: Omit<AppDatabase['public']['Tables'], keyof BillingExtraTables> & BillingExtraTables;
  };
};

interface BillingSubscriptionRow {
  id: string;
  status: string;
  current_period_end: string | null;
  current_period_start: string | null;
  contract_term?: string | null;
  plan_versions?: {
    id?: string;
    plan_id?: string;
    price_annual?: number | null;
    plans?: { code?: string | null; name?: string | null } | Array<{ code?: string | null; name?: string | null }> | null;
  } | Array<{
    id?: string;
    plan_id?: string;
    price_annual?: number | null;
    plans?: { code?: string | null; name?: string | null } | Array<{ code?: string | null; name?: string | null }> | null;
  }> | null;
}

interface BillingPaymentRow {
  id: string;
  invoice_id: string | null;
  amount: number | null;
  payment_method: string | null;
  provider_code: string | null;
  provider_transaction_id: string | null;
  status: string;
  paid_at: string | null;
  created_at?: string | null;
}

interface BillingRefundRow {
  id: string;
  payment_id: string | null;
  amount: number | null;
  created_at: string;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export interface AdvertiserInvoiceItem {
  id: string;
  invoice_number: string;
  due_date: string;
  paid_at?: string;
  amount_cents: number;
  status: 'paid' | 'pending' | 'overdue' | 'processing' | 'canceled' | 'refunded' | 'partially_refunded';
  status_label: string;
  payment_method: string;
  provider_transaction_id?: string;
  total_refunded_cents?: number;
}

export interface AdvertiserPlanBillingDTO {
  is_empty?: boolean;
  is_admin_preview?: boolean;
  requires_selection?: boolean;
  available_businesses?: Array<{ id: string; name: string }>;
  business: {
    id: string;
    name: string;
    slug: string;
    cnpj?: string;
  } | null;
  plan: {
    code: string;
    name: string;
    slogan: string;
    description: string;
    amount_cents: number;
    billing_cycle: 'annual' | 'monthly';
    is_active: boolean;
    renews_at: string;
    payment_method_summary: string;
    badge_label: string;
    status: string;
    /** Recursos comerciais do plano (de /admin/planos; sem cadastro, os canônicos). */
    features: string[];
    /** Próximo plano (para o pedido de upgrade); nulo no plano mais alto. */
    next_plan: { code: string; name: string; amount_cents: number } | null;
    /** Pedido de mudança de plano já enviado e ainda não analisado. */
    pending_upgrade: { target_name: string; submitted_at: string } | null;
  } | null;
  invoices: AdvertiserInvoiceItem[];
  contract?: {
    snapshot_id: string;
    version: string;
    sha256_hash: string;
    signed_at: string;
    ip_address: string;
    user_agent: string;
    rendered_text: string;
  };
}

/**
 * Retorna os dados financeiros canônicos do anunciante autenticado.
 * NUNCA utiliza fallback limit(1) arbitrário em empresas de terceiros.
 */
export async function getAdvertiserPlanBillingDTOAction(targetBusinessId?: string): Promise<AdvertiserPlanBillingDTO> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();

    if (!userRes?.user) {
      return {
        is_empty: true,
        business: null,
        plan: null,
        invoices: [],
      };
    }

    const userId = userRes.user.id;

    // 1. Resolução Canônica da Empresa (suporta titular, equipe, multiempresa e pré-visualização admin)
    const portalCtx = await resolveAdvertiserPortalContext(supabase, userId, targetBusinessId);

    if (!portalCtx.business) {
      return {
        is_empty: true,
        business: null,
        plan: null,
        invoices: [],
      };
    }

    const activeBiz = portalCtx.business;
    if (portalCtx.requiresSelection && portalCtx.availableBusinesses.length > 1 && !targetBusinessId) {
      return {
        requires_selection: true,
        available_businesses: portalCtx.availableBusinesses.map((b) => ({ id: b.id, name: b.name })),
        business: {
          id: activeBiz.id,
          name: activeBiz.name,
          slug: activeBiz.slug || '',
          cnpj: activeBiz.cnpj || '',
        },
        plan: null,
        invoices: [],
      };
    }

    const reader = (
      portalCtx.isAdminPreview ? (createServiceRoleClient() ?? supabase) : supabase
    ) as unknown as SupabaseClient<BillingDatabase>;
    const businessId = activeBiz.id;
    const tenantId = assertOperationalTenantId(activeBiz.tenant_id, `Empresa ${businessId}`);

    // 2. Consulta Canônica de Assinatura & Versão do Plano
    const { data: rawSubData } = await reader
      .from('subscriptions')
      .select('id, status, current_period_end, current_period_start, contract_term, plan_versions!inner(id, plan_id, price_annual, plans!inner(code, name))')
      .eq('tenant_id', tenantId)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const subData = rawSubData as BillingSubscriptionRow | null;
    const subPlanVersion = unwrapSingle(subData?.plan_versions);
    const subPlan = unwrapSingle(subPlanVersion?.plans);

    const planCode = normalizeCanonicalPlanCode(activeBiz.plan_tier || activeBiz.plan_code || subPlan?.code);
    // NÃO assumir 'active' quando subData for ausente; defaulting seguro para 'pending'
    const subStatus = subData ? subData.status : 'pending';
    // Nome, texto e preço vêm das regras do tenant (plan_payment_rules, editadas em /admin/planos); sem elas, os canônicos.
    const tierOf = (code: string): 'bronze' | 'prata' | 'ouro' => {
      const canonical = normalizeCanonicalPlanCode(code);
      return canonical === 'acacia' ? 'ouro' : canonical === 'compasso' ? 'prata' : 'bronze';
    };
    const currentTier = tierOf(planCode);
    const subscriptionMatchesPlan = tierOf(subPlan?.code || planCode) === currentTier;
    let tenantPlans: CommercialPlan[] = [];
    try {
      tenantPlans = await fetchTenantPlans(reader, tenantId);
    } catch {
      tenantPlans = [];
    }
    const commercial = tenantPlans.find((p) => p.tier === currentTier) ?? { id: '', ...getCanonicalPlanByCode(planCode) };
    const nextTier = currentTier === 'bronze' ? 'prata' : currentTier === 'prata' ? 'ouro' : null;
    const nextPlan = nextTier ? tenantPlans.find((p) => p.tier === nextTier) ?? { id: '', ...getCanonicalPlanByCode(nextTier) } : null;

    const { data: pendingUpgradeRow } = await reader
      .from('business_change_requests')
      .select('payload, submitted_at')
      .eq('business_id', businessId)
      .eq('entity_type', 'plan')
      .eq('status', 'pending')
      .order('submitted_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    // 3. Consulta Canônica de Faturas, Termos Comerciais e Pagamentos (via invoice_id)
    const [{ data: invoicesData }, { data: commercialTermsData }] = await Promise.all([
      reader
        .from('invoices')
        .select('id, invoice_number, amount_due, amount_paid, currency, status, due_date, paid_at, payment_method, idempotency_key, created_at')
        .eq('tenant_id', tenantId)
        .eq('business_id', businessId)
        .order('created_at', { ascending: false }),
      reader
        .from('business_commercial_terms')
        .select('payment_method, amount_cents, commercial_modality, plan_code, updated_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const invoiceList = invoicesData || [];
    const invoiceIds = invoiceList.map((inv) => inv.id);

    const paymentsList: BillingPaymentRow[] = [];
    if (invoiceIds.length > 0) {
      const { data: payData } = await reader
        .from('payments')
        .select('id, invoice_id, amount, payment_method, provider_code, provider_transaction_id, status, paid_at')
        .in('invoice_id', invoiceIds);
      const seenPayIds = new Set<string>();
      for (const p of (payData || []) as BillingPaymentRow[]) {
        if (!seenPayIds.has(p.id)) {
          seenPayIds.add(p.id);
          paymentsList.push(p);
        }
      }
    }

    const paymentIds = paymentsList.map((p) => p.id);
    let refundsList: BillingRefundRow[] = [];
    if (paymentIds.length > 0) {
      const { data: refData } = await reader
        .from('payment_refunds')
        .select('id, payment_id, amount, created_at')
        .in('payment_id', paymentIds);
      refundsList = refData || [];
    }

    // Mapeamento Estruturado de Faturas para o Anunciante
    const mappedInvoices: AdvertiserInvoiceItem[] = invoiceList.map((inv) => {
      const relatedPayment = paymentsList.find((p) => p.invoice_id === inv.id);
      const relatedRefunds = relatedPayment
        ? refundsList.filter((r) => r.payment_id === relatedPayment.id)
        : [];

      // Cálculo Factual da Soma dos Estornos
      const totalRefunded = relatedRefunds.reduce((sum, r) => sum + Number(r.amount || 0), 0);

      const canonical = deriveCanonicalBillingStatus({
        invoiceStatus: inv.status,
        paymentStatus: relatedPayment?.status,
        subscriptionStatus: subStatus,
        hasInvoices: true,
      });

      const methodRaw = relatedPayment?.payment_method || inv.payment_method;
      const paymentMethodFormatted = methodRaw === 'pix' ? 'PIX' : methodRaw === 'credit_card' ? 'Cartão de Crédito' : 'Não informado';
      const mappedStatus: AdvertiserInvoiceItem['status'] =
        canonical.status === 'failed'
          ? 'canceled'
          : canonical.status === 'not_started'
            ? 'pending'
            : canonical.status;

      return {
        id: inv.id,
        invoice_number: inv.invoice_number,
        due_date: new Date(inv.due_date).toLocaleDateString('pt-BR'),
        paid_at: inv.paid_at ? new Date(inv.paid_at).toLocaleString('pt-BR') : undefined,
        amount_cents: Math.round(Number(inv.amount_due || 0) * 100),
        status: mappedStatus,
        status_label: canonical.label,
        payment_method: paymentMethodFormatted,
        provider_transaction_id: relatedPayment?.provider_transaction_id ?? undefined,
        total_refunded_cents: Math.round(totalRefunded * 100),
      };
    });

    // 4. Consulta de Contrato Assinado Real
    let contractData: AdvertiserPlanBillingDTO['contract'] = undefined;
    try {
      const contractRes = await getSignedContractSnapshotAction(businessId);
      if (contractRes.success && contractRes.contract) {
        const contractRecord = contractRes.contract as {
          snapshot_id?: string;
          contract_id?: string;
          version?: string;
          sha256_hash?: string;
          accepted_at?: string;
          signed_at?: string;
          user_agent?: string;
          rendered_text?: string;
        };
        contractData = {
          snapshot_id: contractRecord.snapshot_id || contractRecord.contract_id || '',
          version: contractRecord.version || 'v1.0',
          sha256_hash: contractRecord.sha256_hash || '',
          signed_at: contractRecord.accepted_at || contractRecord.signed_at || '',
          ip_address: '',
          user_agent: contractRecord.user_agent || '',
          rendered_text: contractRecord.rendered_text || '',
        };
      }
    } catch {
      contractData = undefined;
    }

    const renewalDate = await resolveAdvertiserRenewalDate(
      reader,
      businessId,
      tenantId,
      subscriptionMatchesPlan && subData
        ? {
            current_period_end: subData.current_period_end ?? '',
            current_period_start: subData.current_period_start ?? '',
            contract_term: subData.contract_term ?? '',
          }
        : null,
      contractData?.signed_at
    );

    // Se não houver faturas em `invoices`, reconhece pagamentos diretos (ex.: Pix confirmado em `payments` ou baixa administrativa)
    if (mappedInvoices.length === 0) {
      const confirmedDirectPay = paymentsList.find((p) =>
        ['paid', 'confirmed', 'received', 'approved'].includes(String(p?.status || '').toLowerCase())
      );
      const termsRecord = commercialTermsData as {
        commercial_modality?: string | null;
        payment_method?: string | null;
        is_courtesy?: boolean | null;
        discount_percent?: number | null;
        amount_cents?: number | null;
        updated_at?: string | null;
      } | null;
      const rawTermsModality = String(termsRecord?.commercial_modality || termsRecord?.payment_method || '').toLowerCase();
      const isCourtesyOrFree = Boolean(
        termsRecord?.is_courtesy === true ||
          termsRecord?.discount_percent === 100 ||
          ['permuta_100', 'parceria', 'cortesia'].includes(rawTermsModality) ||
          (typeof termsRecord?.amount_cents === 'number' && termsRecord.amount_cents === 0),
      );
      const isAdminConfirmed =
        ['pagamento_confirmado', 'publicado'].includes(String(activeBiz.commercial_status || '').toLowerCase()) ||
        isCourtesyOrFree;

      if (confirmedDirectPay) {
        const method = confirmedDirectPay.payment_method === 'credit_card' ? 'Cartão de Crédito' : 'PIX';
        mappedInvoices.push({
          id: String(confirmedDirectPay.id),
          invoice_number: confirmedDirectPay.provider_transaction_id || `PIX-${String(confirmedDirectPay.id).slice(0, 8).toUpperCase()}`,
          due_date: new Date(confirmedDirectPay.paid_at || confirmedDirectPay.created_at || Date.now()).toLocaleDateString('pt-BR'),
          paid_at: confirmedDirectPay.paid_at ? new Date(confirmedDirectPay.paid_at).toLocaleString('pt-BR') : undefined,
          amount_cents: Math.round(Number(confirmedDirectPay.amount || 0) * 100) || (commercialTermsData?.amount_cents ?? commercial.annualPriceCents),
          status: 'paid',
          status_label: 'Pago',
          payment_method: method,
          provider_transaction_id: confirmedDirectPay.provider_transaction_id || undefined,
          total_refunded_cents: 0,
        });
      } else if (isAdminConfirmed) {
        const rawMethod = commercialTermsData?.payment_method || activeBiz.preferred_payment_method;
        const formattedMethod =
          isCourtesyOrFree || rawMethod === 'parceria' || rawMethod === 'permuta_100'
            ? 'Cortesia / Permuta'
            : rawMethod === 'credit_card'
              ? 'Cartão de Crédito'
              : 'PIX';
        mappedInvoices.push({
          id: `admin-confirmed-${businessId}`,
          invoice_number: 'CONFIRMACAO-ADMIN',
          due_date: new Date(commercialTermsData?.updated_at || activeBiz.updated_at || Date.now()).toLocaleDateString('pt-BR'),
          paid_at: commercialTermsData?.updated_at ? new Date(commercialTermsData.updated_at).toLocaleString('pt-BR') : undefined,
          amount_cents: Number(commercialTermsData?.amount_cents ?? commercial.annualPriceCents),
          status: 'paid',
          status_label: 'Confirmado',
          payment_method: formattedMethod,
          total_refunded_cents: 0,
        });
      }
    }

    // Último Método de Pagamento Usado
    const lastPaidInvoice = mappedInvoices.find((i) => i.status === 'paid' || i.status === 'refunded');
    const fallbackTermMethod =
      commercialTermsData?.payment_method === 'pix'
        ? 'PIX'
        : commercialTermsData?.payment_method === 'credit_card'
          ? 'Cartão de Crédito'
          : null;
    const paymentMethodSummary = lastPaidInvoice
      ? lastPaidInvoice.payment_method
      : fallbackTermMethod || 'Não informado';

    const hasConfirmedInvoice = mappedInvoices.some((i) => i.status === 'paid');
    const isPlanActive = subData ? subData.status === 'active' || hasConfirmedInvoice : hasConfirmedInvoice;

    const overallBillingStatus = deriveCanonicalBillingStatus({
      invoiceStatus: mappedInvoices[0]?.status,
      subscriptionStatus: subStatus,
      hasInvoices: mappedInvoices.length > 0,
    });

    return {
      is_empty: false,
      is_admin_preview: portalCtx.isAdminPreview,
      business: {
        id: businessId,
        name: activeBiz.name,
        slug: activeBiz.slug || '',
        cnpj: activeBiz.cnpj || '',
      },
      plan: {
        code: planCode,
        name: getCanonicalPlanByCode(planCode).name,
        slogan: commercial.tagline,
        description: commercial.features.filter((f) => f.included).slice(0, 3).map((f) => f.text).join(' · '),
        amount_cents: (subscriptionMatchesPlan ? Math.round(Number(subPlanVersion?.price_annual ?? NaN) * 100) : 0) || commercial.annualPriceCents,
        billing_cycle: 'annual',
        is_active: isPlanActive,
        renews_at: formatAdvertiserRenewalDate(renewalDate),
        payment_method_summary: paymentMethodSummary,
        badge_label: overallBillingStatus.label,
        status: overallBillingStatus.status,
        features: commercial.features.filter((f) => f.included).map((f) => f.text),
        next_plan: nextPlan ? { code: nextPlan.code ?? normalizeCanonicalPlanCode(nextPlan.tier), name: getCanonicalPlanByCode(nextPlan.tier).name, amount_cents: nextPlan.annualPriceCents } : null,
        pending_upgrade: pendingUpgradeRow
          ? { target_name: String(pendingUpgradeRow.payload?.target_plan_name ?? ''), submitted_at: pendingUpgradeRow.submitted_at }
          : null,
      },
      invoices: mappedInvoices,
      contract: contractData,
    };
  } catch (err: unknown) {
    console.error('Erro em getAdvertiserPlanBillingDTOAction:', err);
    return {
      is_empty: true,
      business: null,
      plan: null,
      invoices: [],
    };
  }
}

/**
 * Pedido de mudança de plano. É um processo comercial (contrato e pagamento): o pedido entra na fila de
 * "Alterações dos Anunciantes" do administrador e a equipe conclui a contratação. Nada muda no plano até lá.
 */
export async function requestPlanUpgradeAction(
  targetPlanCode: string
): Promise<{ success: boolean; message: string }> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes?.user) return { success: false, message: 'Sessão expirada. Entre novamente.' };
    const business = await findAdvertiserBusiness(supabase, userRes.user.id);
    if (!business) return { success: false, message: 'Empresa do anunciante não localizada.' };

    const currentPlan = getCanonicalPlanByCode(business.plan_code || business.plan_tier);
    const targetCanonical = normalizeCanonicalPlanCode(targetPlanCode);
    const rank = { esquadro: 0, compasso: 1, acacia: 2 } as const;
    if (rank[targetCanonical] <= rank[normalizeCanonicalPlanCode(business.plan_code || business.plan_tier)]) {
      return { success: false, message: 'Escolha um plano superior ao seu plano atual.' };
    }
    const targetPlan = getCanonicalPlanByCode(targetCanonical);

    const submitted = await submitBusinessChangeRequest(supabase, {
      businessId: business.id,
      entityType: 'plan',
      action: 'update',
      payload: { target_plan: targetCanonical, target_plan_name: targetPlan.name },
      previous: { current_plan_name: currentPlan.name },
    });
    if (!submitted.ok) return { success: false, message: submitted.message };
    return {
      success: true,
      message: `Pedido de mudança para o ${targetPlan.name} enviado. Nossa equipe comercial entrará em contato para concluir a contratação.`,
    };
  } catch {
    return { success: false, message: 'Não foi possível enviar o pedido agora. Tente novamente.' };
  }
}

/**
 * Link para pagar uma fatura em aberto (cobrança hospedada no Asaas). A fatura precisa ser de uma empresa do usuário
 * logado e não pode estar paga/cancelada; o link só é entregue se a cobrança existir no Asaas e ainda estiver pendente.
 */
export async function getInvoicePaymentLinkAction(invoiceId: string): Promise<{ success: boolean; url?: string; message?: string }> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes?.user) return { success: false, message: 'Sessão expirada. Entre novamente.' };

    const business = await findAdvertiserBusiness(supabase, userRes.user.id);
    if (!business) return { success: false, message: 'Empresa do anunciante não localizada.' };

    // Autorização explícita: a fatura precisa ser desta empresa (leitura com chave de serviço, que não depende de política).
    const reader = (createServiceRoleClient() ?? supabase) as unknown as SupabaseClient<BillingDatabase>;
    const { data: invoice } = await reader
      .from('invoices')
      .select('id, business_id, status, idempotency_key')
      .eq('id', invoiceId)
      .eq('business_id', business.id)
      .maybeSingle();
    if (!invoice) return { success: false, message: 'Fatura não encontrada.' };
    if (['paid', 'void', 'canceled', 'refunded'].includes(String(invoice.status))) {
      return { success: false, message: 'Esta fatura não está em aberto.' };
    }
    if (!invoice.idempotency_key) {
      return { success: false, message: 'A cobrança desta fatura ainda não foi gerada. Fale com o suporte para receber o link de pagamento.' };
    }

    const link = await new AsaasPaymentProvider().findPaymentLinkByExternalReference(String(invoice.idempotency_key));
    const url = link.invoiceUrl || link.bankSlipUrl;
    if (!link.found || !url) {
      return { success: false, message: 'Não encontramos a cobrança desta fatura no momento. Tente novamente em instantes ou fale com o suporte.' };
    }
    if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'REFUNDED'].includes(String(link.status))) {
      return { success: false, message: 'Esta cobrança já consta como paga. A confirmação pode levar alguns minutos para aparecer aqui.' };
    }
    return { success: true, url };
  } catch (err) {
    console.error('[getInvoicePaymentLinkAction]', err);
    return { success: false, message: 'Não foi possível obter o link de pagamento agora.' };
  }
}
