import { describe, expect, it } from 'vitest';
import {
  getBolaoSalesState,
  buildWhatsAppInviteUrl,
  calculateBolaoTotalCents,
  canConfirmPaymentAmount,
  computeBolaoIndicators,
  generateStaticPixPayload,
  getMissingRequiredFieldsForOpen,
  isCampaignExpiredAt,
  isCampaignOpenAt,
  maskCpf,
  validateCpf,
  validateReceiptFile,
  type BolaoCampaign,
} from '@/lib/bolao/bolao-domain';

function makeCompleteCampaign(overrides: Partial<BolaoCampaign> = {}): BolaoCampaign {
  return {
    id: 'camp-1',
    tenant_id: '00000000-0000-0000-0000-000000000000',
    slug: 'bolao-da-virada',
    name: 'Bolão Conexão entre Irmãos',
    subtitle: 'Mega da Virada',
    description: 'Descrição',
    quota_price_cents: 5000,
    price_confirmed: true,
    closing_at: '2026-12-28T21:00:00.000Z',
    timezone: 'America/Sao_Paulo',
    lottery_name: 'Lotérica Exemplo Ltda',
    lottery_operator_name: 'Responsável Exemplo',
    lottery_document: null,
    lottery_city: 'SAO PAULO',
    pix_key: '12345678000199',
    pix_beneficiary_name: 'LOTERICA EXEMPLO LTDA',
    pix_bank_name: 'CAIXA',
    support_contact: '(11) 99999-9999',
    whatsapp_group_link: 'https://chat.whatsapp.com/ExemploGrupo',
    rules_assembly_and_registration: 'Regra 1',
    rules_quota_equivalence: 'Regra 2',
    rules_unused_balance: 'Regra 3',
    rules_late_payments: 'Regra 4',
    rules_campaign_cancellation: 'Regra 5',
    rules_receipt_delivery: 'Regra 6',
    rules_original_custody: 'Regra 7',
    privacy_notice: 'Dados mantidos por 180 dias.',
    data_retention_days: 180,
    status: 'open',
    ...overrides,
  };
}

describe('Bolão Conexão entre Irmãos — Regras de Domínio', () => {
  it('calcula múltiplas cotas em centavos inteiros e rejeita quantidades inválidas', () => {
    expect(calculateBolaoTotalCents(1, 5000)).toBe(5000);
    expect(calculateBolaoTotalCents(2, 5000)).toBe(10000);
    expect(calculateBolaoTotalCents(3, 5000)).toBe(15000);
    expect(() => calculateBolaoTotalCents(0, 5000)).toThrow();
    expect(() => calculateBolaoTotalCents(-2, 5000)).toThrow();
    expect(() => calculateBolaoTotalCents(1.5, 5000)).toThrow();
  });

  it('valida dígitos verificadores de CPF e mascara corretamente para listagem', () => {
    expect(validateCpf('52998224725').valid).toBe(true);
    expect(validateCpf('529.982.247-25').valid).toBe(true);
    expect(validateCpf('111.111.111-11').valid).toBe(false);
    expect(validateCpf('52998224726').valid).toBe(false);
    expect(maskCpf('52998224725')).toBe('***.982.247-**');
  });

  it('bloqueia abertura da campanha enquanto faltarem campos essenciais', () => {
    const draft = makeCompleteCampaign({
      status: 'draft',
      price_confirmed: false,
      pix_key: null,
      pix_beneficiary_name: null,
    });
    const missing = getMissingRequiredFieldsForOpen(draft);
    expect(missing).toContain('Confirmação do valor unitário da cota');
    expect(missing).toContain('Chave Pix da lotérica');
    expect(missing).toContain('Nome empresarial do favorecido Pix');
  });

  it('bloqueia novas solicitações após o horário de encerramento no servidor', () => {
    const campaign = makeCompleteCampaign({ closing_at: '2026-12-28T21:00:00.000Z', status: 'open' });
    expect(isCampaignOpenAt(campaign, new Date('2026-12-28T20:59:59.000Z'))).toBe(true);
    expect(isCampaignOpenAt(campaign, new Date('2026-12-28T21:00:01.000Z'))).toBe(false);
    expect(isCampaignExpiredAt(campaign, new Date('2026-12-28T21:00:01.000Z'))).toBe(true);
  });

  it('calcula indicadores separando estritamente pagamentos confirmados de solicitações e comprovantes', () => {
    const indicators = computeBolaoIndicators([
      { quota_quantity: 2, expected_total_cents: 10000, received_amount_cents: null, status: 'awaiting_payment' },
      { quota_quantity: 3, expected_total_cents: 15000, received_amount_cents: null, status: 'under_review' },
      { quota_quantity: 2, expected_total_cents: 10000, received_amount_cents: 10000, status: 'payment_confirmed' },
      { quota_quantity: 1, expected_total_cents: 5000, received_amount_cents: 5000, status: 'receipts_available' },
      { quota_quantity: 1, expected_total_cents: 5000, received_amount_cents: 4000, status: 'divergent_payment' },
      { quota_quantity: 2, expected_total_cents: 10000, received_amount_cents: null, status: 'cancelled' },
    ]);

    expect(indicators.requestedQuotas).toBe(9);
    expect(indicators.confirmedQuotas).toBe(3);
    expect(indicators.expectedTotalCents).toBe(45000);
    expect(indicators.confirmedTotalCents).toBe(15000);
    expect(indicators.awaitingReviewCount).toBe(1);
  });

  it('exige correspondência exata do valor para confirmação direta', () => {
    expect(canConfirmPaymentAmount(10000, 10000)).toBe(true);
    expect(canConfirmPaymentAmount(10000, 9900)).toBe(false);
    expect(canConfirmPaymentAmount(10000, 0)).toBe(false);
  });

  it('libera convite do WhatsApp apenas quando confirmado e com opt-in do participante', () => {
    const baseEntry = {
      full_name: 'Eduardo Silva',
      whatsapp_digits: '11988887777',
      quota_quantity: 2,
      received_amount_cents: 10000,
      expected_total_cents: 10000,
      whatsapp_invite_opt_in: true,
    };

    expect(
      buildWhatsAppInviteUrl({ ...baseEntry, status: 'under_review' }, 'https://chat.whatsapp.com/Grupo'),
    ).toBeNull();
    expect(
      buildWhatsAppInviteUrl(
        { ...baseEntry, status: 'payment_confirmed', whatsapp_invite_opt_in: false },
        'https://chat.whatsapp.com/Grupo',
      ),
    ).toBeNull();

    const url = buildWhatsAppInviteUrl(
      { ...baseEntry, status: 'payment_confirmed' },
      'https://chat.whatsapp.com/Grupo',
    );
    expect(url).toContain('https://wa.me/5511988887777?text=');
    expect(decodeURIComponent(url!)).toContain('Olá, Eduardo!');
    expect(decodeURIComponent(url!)).toContain('2 cota(s)');
    expect(decodeURIComponent(url!)).toContain('https://chat.whatsapp.com/Grupo');
  });

  it('valida tipo e tamanho do arquivo de comprovante', () => {
    expect(validateReceiptFile({ mimeType: 'application/pdf', sizeBytes: 1024 }).valid).toBe(true);
    expect(validateReceiptFile({ mimeType: 'image/png', sizeBytes: 1024 }).valid).toBe(true);
    expect(validateReceiptFile({ mimeType: 'text/html', sizeBytes: 1024 }).valid).toBe(false);
    expect(validateReceiptFile({ mimeType: 'image/jpeg', sizeBytes: 6 * 1024 * 1024 }).valid).toBe(false);
  });

  it('gera payload Pix estático (BR Code EMVCo) válido com CRC-16', () => {
    const payload = generateStaticPixPayload({
      pixKey: '12345678000199',
      beneficiaryName: 'LOTERICA EXEMPLO LTDA',
      city: 'SAO PAULO',
      amountCents: 10000,
      txid: 'BOL2026ABC123',
    });

    expect(payload).toContain('br.gov.bcb.pix');
    expect(payload).toContain('12345678000199');
    expect(payload).toContain('5406100.00');
    expect(payload).toMatch(/6304[0-9A-F]{4}$/);
  });
});


describe('situação efetiva das vendas', () => {
  const base = {
    status: 'open',
    closing_at: '2026-12-28T19:00:00.000Z',
    quota_price_cents: 5000,
    price_confirmed: true,
    lottery_name: 'Lotérica',
    pix_key: 'chave',
    pix_beneficiary_name: 'Favorecido',
  } as BolaoCampaign;
  const before = new Date('2026-12-28T18:59:59.999Z');
  const deadline = new Date('2026-12-28T19:00:00.000Z');

  it('encerra exatamente no instante final, mesmo com a campanha em rascunho', () => {
    expect(getBolaoSalesState(base, before)).toBe('open');
    expect(getBolaoSalesState(base, deadline)).toBe('ended');
    expect(getBolaoSalesState({ ...base, status: 'draft' }, deadline)).toBe('ended');
  });

  it('não confunde pausa, configuração incompleta ou cancelamento com encerramento', () => {
    expect(getBolaoSalesState({ ...base, status: 'draft' }, before)).toBe('paused');
    expect(getBolaoSalesState({ ...base, pix_key: null }, before)).toBe('paused');
    expect(getBolaoSalesState({ ...base, status: 'cancelled' }, deadline)).toBe('paused');
  });
});
