// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { deriveAdvertiserContractingState } from '../src/lib/advertiser/advertiser-contracting-state';
import { ContractingOverviewClient } from '../src/components/advertiser/ContractingOverviewClient';
import { ContractingPortalShell } from '../src/components/advertiser/ContractingPortalShell';

vi.mock('next/navigation', () => ({
  usePathname: () => '/anunciante',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  redirect: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [k: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('PORTAL-6 — Homologação integrada do Portal em Contratação', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('exibe apenas navegação pertinente à etapa pending_review, sem menu completo nem emojis', () => {
    const state = deriveAdvertiserContractingState({
      businessId: 'biz-1',
      tenantId: 'tenant-1',
      businessName: 'Oficina Modelo',
      businessSlug: 'oficina-modelo',
      planTier: 'ouro',
      commercialStatus: 'pre_cadastro',
      publicationStatus: 'pending_review',
      masonicStatus: 'pending',
    });

    const { container } = render(
      <ContractingPortalShell
        state={state}
        unreadCount={0}
        brand={{ name: 'Conexão Maçônica', logoUrl: '/logoconexao_red.png', primaryColor: '#5D1523' }}
      >
        <ContractingOverviewClient state={state} />
      </ContractingPortalShell>,
    );

    expect(screen.getByText('Sua proposta está em análise')).toBeTruthy();
    expect(screen.getByText('Etapa 1 de 4')).toBeTruthy();
    expect(screen.getByText(/Acácia/i)).toBeTruthy();

    // Não deve exibir Contrato nem Pagamentos antes de liberar
    expect(screen.queryByText('Contrato')).toBeNull();
    expect(screen.queryByText('Pagamentos')).toBeNull();

    // Não deve exibir menu completo do portal ativo
    expect(screen.queryByText('Editar empresa')).toBeNull();
    expect(screen.queryByText('Resultados')).toBeNull();
    expect(screen.queryByText('Serviços')).toBeNull();

    // Zero emojis
    const text = container.textContent || '';
    expect(/[\u{1F300}-\u{1FAFF}]/u.test(text)).toBe(false);
  });

  it('libera Contrato na etapa pending_signature e Pagamentos somente após assinatura (pending_payment)', () => {
    const awaitingSig = deriveAdvertiserContractingState({
      businessId: 'biz-1',
      tenantId: 'tenant-1',
      businessName: 'Oficina Modelo',
      businessSlug: 'oficina-modelo',
      planTier: 'prata',
      commercialStatus: 'contrato_enviado',
      publicationStatus: 'pending_review',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: false,
    });

    const { rerender } = render(
      <ContractingPortalShell
        state={awaitingSig}
        unreadCount={1}
        brand={{ name: 'Conexão Maçônica', logoUrl: '/logoconexao_red.png', primaryColor: '#5D1523' }}
      >
        <ContractingOverviewClient state={awaitingSig} />
      </ContractingPortalShell>,
    );

    expect(screen.getByText('Contrato')).toBeTruthy();
    expect(screen.getByText('Ler e assinar contrato')).toBeTruthy();
    expect(screen.queryByText('Pagamentos')).toBeNull();

    const awaitingPay = deriveAdvertiserContractingState({
      businessId: 'biz-1',
      tenantId: 'tenant-1',
      businessName: 'Oficina Modelo',
      businessSlug: 'oficina-modelo',
      planTier: 'prata',
      commercialStatus: 'aguardando_pagamento',
      publicationStatus: 'pending_review',
      masonicStatus: 'verified',
      hasContractDraft: true,
      hasSignedContract: true,
      billingStatus: 'pending',
      paymentUrl: 'https://sandbox.asaas.com/i/999',
    });

    rerender(
      <ContractingPortalShell
        state={awaitingPay}
        unreadCount={0}
        brand={{ name: 'Conexão Maçônica', logoUrl: '/logoconexao_red.png', primaryColor: '#5D1523' }}
      >
        <ContractingOverviewClient state={awaitingPay} />
      </ContractingPortalShell>,
    );

    expect(screen.getByText('Pagamentos')).toBeTruthy();
    expect(screen.getByText('Acessar checkout e pagar')).toBeTruthy();
  });
});

