import { describe, expect, it } from 'vitest';
import {
  deriveAdvertiserContractingState,
  isRouteAllowedDuringContracting,
} from '../src/lib/advertiser/advertiser-contracting-state';

const BASE = {
  businessId: 'biz-1',
  tenantId: 'tenant-1',
  businessName: 'Empresa Fraterna',
  businessSlug: 'empresa-fraterna',
  planTier: 'ouro',
};

describe('PORTAL-1 — Estados derivados de contratação e bloqueio de rotas', () => {
  it('mantém portal bloqueado após onboarding (pre_cadastro / pending_review)', () => {
    const state = deriveAdvertiserContractingState({
      ...BASE,
      commercialStatus: 'pre_cadastro',
      publicationStatus: 'pending_review',
      masonicStatus: 'pending',
      hasContractDraft: false,
      hasSignedContract: false,
      billingStatus: 'not_started',
    });

    expect(state.status).toBe('pending_review');
    expect(state.isPortalActive).toBe(false);
    expect(state.currentStepIndex).toBe(1);
  });

  it('NÃO libera portal apenas com vínculo aprovado nem apenas com contrato assinado', () => {
    const onlyMasonic = deriveAdvertiserContractingState({
      ...BASE,
      commercialStatus: 'vinculo_verificado',
      publicationStatus: 'pending_review',
      masonicStatus: 'verified',
      hasContractDraft: false,
      hasSignedContract: false,
      billingStatus: 'not_started',
    });
    expect(onlyMasonic.status).toBe('pending_contract');
    expect(onlyMasonic.isPortalActive).toBe(false);

    const awaitingSig = deriveAdvertiserContractingState({
      ...BASE,
      commercialStatus: 'contrato_enviado',
      publicationStatus: 'pending_review',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: false,
      billingStatus: 'not_started',
    });
    expect(awaitingSig.status).toBe('pending_signature');
    expect(awaitingSig.isPortalActive).toBe(false);

    const onlySigned = deriveAdvertiserContractingState({
      ...BASE,
      commercialStatus: 'aguardando_pagamento',
      publicationStatus: 'pending_review',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'pending',
      paymentUrl: 'https://sandbox.asaas.com/i/123',
    });
    expect(onlySigned.status).toBe('pending_payment');
    expect(onlySigned.isPortalActive).toBe(false);
  });

  it('libera portal automaticamente somente após vínculo + contrato assinado + pagamento confirmado', () => {
    const active = deriveAdvertiserContractingState({
      ...BASE,
      commercialStatus: 'aguardando_pagamento',
      publicationStatus: 'pending_review',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'paid',
    });
    expect(active.status).toBe('active');
    expect(active.isPortalActive).toBe(true);
  });

  it('preserva anunciantes legados/ativos já publicados e exceções administrativas auditadas', () => {
    const legacyPublished = deriveAdvertiserContractingState({
      ...BASE,
      publicationStatus: 'published',
      isActive: true,
    });
    expect(legacyPublished.status).toBe('active');
    expect(legacyPublished.isPortalActive).toBe(true);

    const adminException = deriveAdvertiserContractingState({
      ...BASE,
      masonicStatus: 'verified',
      hasSignedContract: true,
      hasAdministrativeException: true,
    });
    expect(adminException.status).toBe('active');
    expect(adminException.isPortalActive).toBe(true);
  });

  it('trata corretamente rejeição, suspensão, cancelamento, expiração e correção solicitada', () => {
    expect(
      deriveAdvertiserContractingState({ ...BASE, masonicStatus: 'rejected' }).status,
    ).toBe('rejected');
    expect(
      deriveAdvertiserContractingState({ ...BASE, publicationStatus: 'suspended' }).status,
    ).toBe('suspended');
    expect(
      deriveAdvertiserContractingState({ ...BASE, billingStatus: 'canceled' }).status,
    ).toBe('cancelled');
    expect(
      deriveAdvertiserContractingState({
        ...BASE,
        masonicStatus: 'verified',
        hasSignedContract: true,
        billingStatus: 'overdue',
      }).status,
    ).toBe('expired');
    expect(
      deriveAdvertiserContractingState({ ...BASE, publicationStatus: 'correction_requested' })
        .status,
    ).toBe('correction_required');
  });

  it('PORTAL-8A: bloqueia combinações inconsistentes (publicada mas suspensa/estornada/inativa, pago sem contrato, status pago sem pagamento)', () => {
    // Empresa publicada, mas suspensa
    expect(
      deriveAdvertiserContractingState({
        ...BASE,
        publicationStatus: 'published',
        isActive: false,
      }).isPortalActive,
    ).toBe(false);

    // Empresa publicada, mas pagamento estornado
    const refunded = deriveAdvertiserContractingState({
      ...BASE,
      publicationStatus: 'published',
      isActive: true,
      billingStatus: 'refunded',
    });
    expect(refunded.status).toBe('cancelled');
    expect(refunded.isPortalActive).toBe(false);

    // Pagamento confirmado sem contrato assinado (novo anunciante)
    const paidWithoutContract = deriveAdvertiserContractingState({
      ...BASE,
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: false,
      billingStatus: 'paid',
    });
    expect(paidWithoutContract.status).toBe('pending_signature');
    expect(paidWithoutContract.isPortalActive).toBe(false);

    // Contrato assinado sem vínculo aprovado
    const signedWithoutMasonic = deriveAdvertiserContractingState({
      ...BASE,
      masonicStatus: 'pending',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'paid',
    });
    expect(signedWithoutMasonic.status).toBe('pending_review');
    expect(signedWithoutMasonic.isPortalActive).toBe(false);

    // Status comercial marcado como pagamento_confirmado, mas sem pagamento canônico nem exceção
    const fakePaidStatus = deriveAdvertiserContractingState({
      ...BASE,
      commercialStatus: 'pagamento_confirmado',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'not_started',
      hasAdministrativeException: false,
    });
    expect(fakePaidStatus.isPortalActive).toBe(false);

    // Vínculo rejeitado mesmo com pagamento existente
    const rejectedWithPayment = deriveAdvertiserContractingState({
      ...BASE,
      masonicStatus: 'rejected',
      hasSignedContract: true,
      billingStatus: 'paid',
    });
    expect(rejectedWithPayment.status).toBe('rejected');
    expect(rejectedWithPayment.isPortalActive).toBe(false);

    // Parceiro Pedra Fundamental com todos os requisitos satisfeitos
    const pedraActive = deriveAdvertiserContractingState({
      ...BASE,
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'paid',
      isPedraFundamental: true,
    });
    expect(pedraActive.isPortalActive).toBe(true);
    expect(pedraActive.isPedraFundamental).toBe(true);
  });

  it('permite apenas rotas de acompanhamento durante a contratação e bloqueia rotas restritas', () => {
    expect(isRouteAllowedDuringContracting('/anunciante')).toBe(true);
    expect(isRouteAllowedDuringContracting('/anunciante/contrato')).toBe(true);
    expect(isRouteAllowedDuringContracting('/anunciante/pagamentos')).toBe(true);
    expect(isRouteAllowedDuringContracting('/anunciante/plano')).toBe(true);
    expect(isRouteAllowedDuringContracting('/anunciante/conta')).toBe(true);
    expect(isRouteAllowedDuringContracting('/anunciante/notificacoes')).toBe(true);

    expect(isRouteAllowedDuringContracting('/anunciante/empresa')).toBe(false);
    expect(isRouteAllowedDuringContracting('/anunciante/empresa/midias')).toBe(false);
    expect(isRouteAllowedDuringContracting('/anunciante/conteudo/servicos')).toBe(false);
    expect(isRouteAllowedDuringContracting('/anunciante/conteudo/beneficios')).toBe(false);
    expect(isRouteAllowedDuringContracting('/anunciante/resultados')).toBe(false);
    expect(isRouteAllowedDuringContracting('/anunciante/qr')).toBe(false);
  });
});

