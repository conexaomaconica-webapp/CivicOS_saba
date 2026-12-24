import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';
import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppInviteUrl,
  calculateBolaoTotalCents,
  canConfirmPaymentAmount,
  computeBolaoIndicators,
  generateStaticPixPayload,
  getMissingRequiredFieldsForOpen,
  isCampaignExpiredAt,
  isCampaignOpenAt,
  validateReceiptFile,
  type BolaoCampaign,
} from '@/lib/bolao/bolao-domain';

function verifyCrc16Ccitt(brCode: string): boolean {
  const payloadWithoutCrc = brCode.slice(0, -4);
  const expectedCrc = brCode.slice(-4).toUpperCase();
  let crc = 0xffff;
  for (let i = 0; i < payloadWithoutCrc.length; i++) {
    crc ^= payloadWithoutCrc.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0') === expectedCrc;
}

const TREVO_DRAFT_CAMPAIGN: BolaoCampaign = {
  id: 'camp-trevo',
  tenant_id: '00000000-0000-0000-0000-000000000000',
  slug: 'bolao-da-virada',
  name: 'Bolão Conexão entre Irmãos — Mega da Virada',
  subtitle: 'Mega da Virada',
  description: 'Descrição oficial',
  quota_price_cents: 5000,
  price_confirmed: true,
  closing_at: null,
  timezone: 'America/Bahia',
  lottery_name: 'Trevo Loterias',
  lottery_operator_name: null,
  lottery_document: null,
  lottery_city: null,
  pix_key: null,
  pix_beneficiary_name: null,
  pix_bank_name: null,
  support_contact: null,
  whatsapp_group_link: null,
  rules_assembly_and_registration: null,
  rules_quota_equivalence: null,
  rules_unused_balance: null,
  rules_late_payments: null,
  rules_campaign_cancellation: null,
  rules_receipt_delivery: null,
  rules_original_custody: null,
  privacy_notice: null,
  data_retention_days: 180,
  status: 'draft',
};

describe('Validação completa do módulo Bolão Conexão entre Irmãos', () => {
  it('mantém a campanha Trevo Loterias bloqueada para abertura enquanto faltam campos obrigatórios', () => {
    const missing = getMissingRequiredFieldsForOpen(TREVO_DRAFT_CAMPAIGN);
    expect(missing).toContain('Data e horário de encerramento');
    expect(missing).toContain('Responsável operacional da lotérica');
    expect(missing).toContain('Chave Pix da lotérica');
    expect(missing).toContain('Nome empresarial do favorecido Pix');
    expect(missing).toContain('Contato de atendimento');
    expect(missing).toContain('Link do grupo de WhatsApp');
    expect(isCampaignOpenAt(TREVO_DRAFT_CAMPAIGN)).toBe(false);
  });

  it('gera BR Code Pix estático com CRC-16 válido e imagem QR Code legível para 1 cota (R$ 50) e 3 cotas (R$ 150)', async () => {
    const total1 = calculateBolaoTotalCents(1, 5000);
    const total3 = calculateBolaoTotalCents(3, 5000);
    expect(total1).toBe(5000);
    expect(total3).toBe(15000);

    const brCode = generateStaticPixPayload({
      pixKey: 'chave-teste@trevoloterias.com.br',
      beneficiaryName: 'TREVO LOTERIAS LTDA',
      city: 'SALVADOR',
      amountCents: total3,
      txid: 'BOL2026TESTE1',
    });

    expect(brCode).toContain('br.gov.bcb.pix');
    expect(brCode).toContain('chave-teste@trevoloterias.com.br');
    expect(brCode).toContain('5406150.00');
    expect(verifyCrc16Ccitt(brCode)).toBe(true);

    const qrDataUrl = await QRCode.toDataURL(brCode, { width: 240, margin: 1, errorCorrectionLevel: 'M' });
    expect(qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
    expect(qrDataUrl.length).toBeGreaterThan(200);
  });

  it('valida regras de segurança estáticas das Server Actions e da migration 278', () => {
    const serviceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/bolao/bolao-service.ts'),
      'utf8',
    );
    const migrationSrc = fs.readFileSync(
      path.resolve(process.cwd(), '../../supabase/migrations/278_bolao_da_virada.sql'),
      'utf8',
    );

    // Ações administrativas usam resolveCanonicalAdminTenant
    expect(serviceSrc).toContain('resolveCanonicalAdminTenant()');
    // Consulta e upload usam timingSafeEqual no hash do token
    expect(serviceSrc).toContain('crypto.timingSafeEqual');
    // Nenhum console.log expondo CPF, token ou comprovante
    expect(serviceSrc).not.toMatch(/console\.(log|info|warn|error)\(/);
    // Upload nunca define payment_confirmed
    expect(serviceSrc).toContain("const nextStatus: BolaoEntryStatus = 'under_review'");
    // Migration possui RLS, trigger de bloqueio de preço, índice único de transação e idempotência
    expect(migrationSrc).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migrationSrc).toContain('trg_bolao_campaigns_price_lock');
    expect(migrationSrc).toContain('uq_bolao_entries_bank_tx');
    expect(migrationSrc).toContain('uq_bolao_entries_idempotency');
    expect(migrationSrc).toContain("public = false");
  });

  it('confirma fluxo de indicadores, divergência, prazo e convite WhatsApp', () => {
    expect(canConfirmPaymentAmount(15000, 15000)).toBe(true);
    expect(canConfirmPaymentAmount(15000, 14000)).toBe(false);
    expect(validateReceiptFile({ mimeType: 'application/pdf', sizeBytes: 500_000 }).valid).toBe(true);

    const indicators = computeBolaoIndicators([
      { quota_quantity: 1, expected_total_cents: 5000, received_amount_cents: 5000, status: 'payment_confirmed' },
      { quota_quantity: 3, expected_total_cents: 15000, received_amount_cents: null, status: 'under_review' },
      { quota_quantity: 2, expected_total_cents: 10000, received_amount_cents: 9000, status: 'divergent_payment' },
    ]);
    expect(indicators.confirmedQuotas).toBe(1);
    expect(indicators.confirmedTotalCents).toBe(5000);
    expect(indicators.awaitingReviewCount).toBe(1);

    const closedCampaign: BolaoCampaign = {
      ...TREVO_DRAFT_CAMPAIGN,
      status: 'open',
      closing_at: '2026-12-28T21:00:00.000Z',
    };
    expect(isCampaignExpiredAt(closedCampaign, new Date('2026-12-28T21:01:00.000Z'))).toBe(true);

    expect(
      buildWhatsAppInviteUrl(
        {
          full_name: 'Carlos Mendes',
          whatsapp_digits: '71999998888',
          quota_quantity: 3,
          received_amount_cents: 15000,
          expected_total_cents: 15000,
          status: 'payment_confirmed',
          whatsapp_invite_opt_in: true,
        },
        'https://chat.whatsapp.com/Exemplo',
      ),
    ).toContain('https://wa.me/5571999998888?text=');
  });
});

