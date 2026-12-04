'use server';

import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { findAdvertiserBusiness } from '@/lib/advertiser/advertiser-access';
import { resolveAdvertiserContractingState } from '@/lib/advertiser/advertiser-contracting-state';
import { createCommercialOnboardingChargeAction, type CommercialOnboardingCreditCardInput } from '@/lib/payment/commercial-onboarding-charge-service';
import { generatePublicLinkToken } from '@/lib/security/public-link-token';
import crypto from 'node:crypto';

export interface PortalCheckoutResult {
  success: boolean;
  reused?: boolean;
  invoiceId?: string;
  paymentUrl?: string | null;
  pixCopiaECola?: string | null;
  qrCodeBase64?: string | null;
  isManualPix?: boolean;
  status?: string;
  message: string;
}

/**
 * PORTAL-8C: Gera ou reutiliza cobrança válida para o anunciante em contratação no portal,
 * exigindo vínculo aprovado + contrato assinado e delegando ao serviço canônico Asaas.
 * Nunca aceita valores monetários do cliente e evita cobranças duplicadas.
 */
export async function createOrReusePortalCheckoutAction(params: {
  businessId?: string;
  paymentMethod: 'pix' | 'credit_card';
  creditCard?: CommercialOnboardingCreditCardInput;
}): Promise<PortalCheckoutResult> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes?.user) {
      return { success: false, message: 'Sessão expirada. Faça login novamente.' };
    }

    const business = await findAdvertiserBusiness(supabase, userRes.user.id, params.businessId);
    if (!business?.id) {
      return { success: false, message: 'Empresa do anunciante não localizada.' };
    }

    const state = await resolveAdvertiserContractingState(business.id);
    if (!state) {
      return { success: false, message: 'Não foi possível validar o estado da contratação.' };
    }

    if (state.status === 'rejected' || state.status === 'cancelled' || state.status === 'suspended') {
      return {
        success: false,
        message: `Contratação bloqueada no status "${state.statusLabel}". Entre em contato com a equipe.`,
      };
    }

    if (state.masonicStatus !== 'verified') {
      return {
        success: false,
        message: 'O vínculo maçônico precisa estar aprovado antes de gerar o pagamento.',
      };
    }

    if (!state.hasSignedContract || !state.contractId) {
      return {
        success: false,
        message: 'Assine o contrato digital antes de prosseguir para o pagamento.',
      };
    }

    if (state.billingStatus === 'paid' || state.isPortalActive) {
      return {
        success: true,
        reused: true,
        status: 'paid',
        message: 'Pagamento já confirmado! Seu Portal do Anunciante já está ativo.',
      };
    }

    const db: any = createServiceRoleClient() ?? supabase;

    // 1. Reutilizar cobrança pendente válida existente (idempotência / prevenção de duplicidade)
    const { data: existingInvoice } = await db
      .from('invoices')
      .select('id, status, payment_url, pix_copia_e_cola, qr_code_base64, payment_method, due_date')
      .eq('business_id', business.id)
      .in('status', ['pending', 'open'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (
      existingInvoice?.id &&
      (existingInvoice.payment_url || existingInvoice.pix_copia_e_cola) &&
      (!existingInvoice.payment_method || existingInvoice.payment_method === params.paymentMethod)
    ) {
      return {
        success: true,
        reused: true,
        invoiceId: existingInvoice.id,
        paymentUrl: existingInvoice.payment_url ?? null,
        pixCopiaECola: existingInvoice.pix_copia_e_cola ?? null,
        qrCodeBase64: existingInvoice.qr_code_base64 ?? null,
        status: existingInvoice.status,
        message: 'Cobrança válida localizada e reutilizada para sua contratação.',
      };
    }

    // 2. Garantir token ativo vinculado ao contrato para chamar o gerador canônico Asaas
    const rawToken = generatePublicLinkToken();
    const tokenHash = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');

    await db.from('business_onboarding_tokens').insert({
      business_id: business.id,
      tenant_id: business.tenant_id,
      contract_id: state.contractId,
      token_hash: tokenHash,
      expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      is_revoked: false,
    });

    const chargeRes = await createCommercialOnboardingChargeAction({
      token: rawToken,
      payment_method: params.paymentMethod,
      credit_card: params.creditCard,
    });

    if (!chargeRes.success || !chargeRes.data) {
      return {
        success: false,
        message:
          chargeRes.error ||
          'Não foi possível gerar a cobrança no momento. Você pode tentar novamente em instantes.',
      };
    }

    return {
      success: true,
      reused: false,
      invoiceId: chargeRes.data.invoice_id,
      paymentUrl: null,
      pixCopiaECola: chargeRes.data.pix_copia_e_cola ?? null,
      qrCodeBase64: chargeRes.data.qr_code_base64 ?? null,
      isManualPix: chargeRes.data.is_manual_pix ?? false,
      status: chargeRes.data.status,
      message: 'Cobrança gerada com sucesso! Conclua o pagamento para ativar seu portal automaticamente.',
    };
  } catch (err) {
    console.error('[createOrReusePortalCheckoutAction]', err);
    return {
      success: false,
      message: 'Falha temporária ao preparar o checkout. Tente novamente em instantes.',
    };
  }
}

/**
 * PORTAL-9: Rotina automática pós-assinatura (usada pelo Portal e pelo Link Externo).
 * Garante que cobrança pendente válida seja reutilizada ou gerada automaticamente sem
 * depender de visita posterior a /anunciante/pagamentos, sem nunca reverter a assinatura em caso de falha temporária.
 */
export async function ensurePostSignatureCheckoutAction(params: {
  businessId: string;
  tenantId: string;
  contractId: string;
  preferredMethod?: string | null;
  paymentToken?: string | null;
}): Promise<{ ok: boolean; invoiceId?: string; reused?: boolean; deferred?: boolean }> {
  try {
    const db: any = createServiceRoleClient();
    if (!db) return { ok: false, deferred: true };

    // 1. Reutiliza cobrança pendente válida já existente (idempotência)
    const { data: existing } = await db
      .from('invoices')
      .select('id, status, payment_url, pix_copia_e_cola')
      .eq('business_id', params.businessId)
      .in('status', ['pending', 'open', 'paid'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      return { ok: true, invoiceId: existing.id, reused: true };
    }

    // 2. Gera cobrança automática para PIX (cartão exige dados do titular no momento do pagamento)
    const methodNorm = (params.preferredMethod || 'pix').toLowerCase().includes('card')
      ? 'credit_card'
      : 'pix';

    if (methodNorm === 'pix') {
      let tokenToUse = params.paymentToken || null;
      if (!tokenToUse) {
        tokenToUse = generatePublicLinkToken();
        const tokenHash = crypto.createHash('sha256').update(tokenToUse, 'utf8').digest('hex');
        await db.from('business_onboarding_tokens').insert({
          business_id: params.businessId,
          tenant_id: params.tenantId,
          contract_id: params.contractId,
          token_hash: tokenHash,
          token_type: 'onboarding_payment',
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          is_revoked: false,
        });
      }

      const chargeRes = await createCommercialOnboardingChargeAction({
        token: tokenToUse,
        payment_method: 'pix',
      });

      if (chargeRes.success && chargeRes.data) {
        try {
          await db.from('advertiser_notifications').insert({
            tenant_id: params.tenantId,
            business_id: params.businessId,
            type: 'checkout_available',
            title: 'Checkout disponível para pagamento',
            message: 'Sua cobrança PIX foi gerada. Conclua o pagamento pelo portal para liberar todos os recursos.',
            is_read: false,
          });
        } catch {
          // não bloqueia fluxo
        }
        return { ok: true, invoiceId: chargeRes.data.invoice_id, reused: false };
      }
    }

    return { ok: true, deferred: true };
  } catch {
    return { ok: false, deferred: true };
  }
}

