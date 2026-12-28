// ============================================================================
// Bolão Conexão entre Irmãos — Mega da Virada (Regras de Domínio Puras)
// ============================================================================
// Regras determinísticas, validações, cálculo em centavos inteiros,
// payload Pix estático (BR Code EMVCo) e indicadores financeiros.
// ============================================================================

export type BolaoCampaignStatus = 'draft' | 'open' | 'closed' | 'cancelled';

export type BolaoEntryStatus =
  | 'awaiting_payment'
  | 'under_review'
  | 'payment_confirmed'
  | 'receipts_available'
  | 'divergent_payment'
  | 'cancelled'
  | 'refund_pending'
  | 'refunded';

export const BOLAO_ENTRY_STATUS_LABELS: Record<BolaoEntryStatus, string> = {
  awaiting_payment: 'Aguardando pagamento',
  under_review: 'Em conferência',
  payment_confirmed: 'Pagamento confirmado',
  receipts_available: 'Recibos oficiais disponibilizados',
  divergent_payment: 'Pagamento divergente',
  cancelled: 'Cancelado',
  refund_pending: 'Devolução pendente',
  refunded: 'Devolvido',
};

export const BOLAO_CAMPAIGN_STATUS_LABELS: Record<BolaoCampaignStatus, string> = {
  draft: 'Rascunho',
  open: 'Aberta',
  closed: 'Encerrada',
  cancelled: 'Cancelada',
};

export const CONFIRMED_ENTRY_STATUSES: ReadonlySet<BolaoEntryStatus> = new Set([
  'payment_confirmed',
  'receipts_available',
]);

export const ALLOWED_RECEIPT_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

export const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export interface BolaoFaqItem {
  question: string;
  answer: string;
}

export const DEFAULT_BOLAO_FAQ_ITEMS: BolaoFaqItem[] = [
  {
    question: 'Quem recebe o pagamento e registra os jogos?',
    answer:
      'Os pagamentos são feitos diretamente para a chave Pix da casa lotérica parceira, que é responsável pela conferência dos créditos e pelo registro oficial das apostas.',
  },
  {
    question: 'Quando os jogos e a quantidade de dezenas serão definidos?',
    answer:
      'A quantidade de jogos e de dezenas escolhidas vai depender do valor total efetivamente arrecadado e confirmado pela lotérica após o encerramento.',
  },
  {
    question: 'Sou de outra cidade. Como funciona o meu bilhete?',
    answer:
      'Para irmãos de outra cidade, o bilhete/recibo oficial do bolão será preenchido com as informações de nome completo e CPF do participante, seguindo as regras de guarda ou entrega definidas nesta página.',
  },
  {
    question: 'Enviar o comprovante já garante a minha cota?',
    answer:
      'Não. O envio do comprovante coloca sua solicitação em conferência. A participação só é confirmada após a lotérica verificar o crédito em conta.',
  },
  {
    question: 'O comprovante bancário ou o grupo de WhatsApp substituem o recibo da CAIXA?',
    answer:
      'Não. Apenas o recibo oficial do Bolão CAIXA comprova o registro da aposta. Ele será disponibilizado após o registro dos jogos.',
  },
];

export interface BolaoCampaign {
  id: string;
  tenant_id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  quota_price_cents: number;
  price_confirmed: boolean;
  closing_at: string | null;
  timezone: string;
  lottery_name: string | null;
  lottery_logo_url?: string | null;
  share_image_url?: string | null;
  lottery_operator_name: string | null;
  lottery_document: string | null;
  lottery_city: string | null;
  pix_key: string | null;
  pix_beneficiary_name: string | null;
  pix_bank_name: string | null;
  support_contact: string | null;
  whatsapp_group_link: string | null;
  rules_assembly_and_registration: string | null;
  rules_quota_equivalence: string | null;
  rules_unused_balance: string | null;
  rules_late_payments: string | null;
  rules_campaign_cancellation: string | null;
  rules_receipt_delivery: string | null;
  rules_original_custody: string | null;
  privacy_notice: string | null;
  faq_items?: BolaoFaqItem[] | null;
  data_retention_days: number;
  status: BolaoCampaignStatus;
  pix_expiration_minutes?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface BolaoPool {
  id: string;
  number: number;
  name: string;
  capacity: number | null;
  sales_open: boolean;
  show_available_quotas?: boolean;
  whatsapp_group_link: string | null;
  receipts_issued_at: string | null;
}

export interface BolaoAllocation {
  pool_id: string;
  quotas: number;
}

export interface BolaoPoolIndicators extends BolaoPool {
  confirmedQuotas: number;
  reviewQuotas: number;
  reservedQuotas: number;
  freeQuotas: number | null;
  confirmedCents: number;
}

/** Aguardando pagamento, sem comprovante e com o prazo do Pix vencido. */
export function isEntryExpired(
  entry: { status: BolaoEntryStatus; has_receipt: boolean; expires_at?: string | null },
  now: Date = new Date(),
): boolean {
  if (entry.status !== 'awaiting_payment' || entry.has_receipt || !entry.expires_at) return false;
  return new Date(entry.expires_at).getTime() <= now.getTime();
}

/** Ocupação por bolão a partir das alocações; mesma regra da função bolao_pool_occupied. */
export function computePoolIndicators(
  pools: BolaoPool[],
  entries: Array<{
    status: BolaoEntryStatus;
    has_receipt: boolean;
    expires_at?: string | null;
    unit_price_cents: number;
    allocations: BolaoAllocation[];
  }>,
  now: Date = new Date(),
): BolaoPoolIndicators[] {
  return pools.map((pool) => {
    const result = { ...pool, confirmedQuotas: 0, reviewQuotas: 0, reservedQuotas: 0, confirmedCents: 0 };
    for (const entry of entries) {
      for (const allocation of entry.allocations) {
        if (allocation.pool_id !== pool.id) continue;
        if (CONFIRMED_ENTRY_STATUSES.has(entry.status)) {
          result.confirmedQuotas += allocation.quotas;
          result.confirmedCents += allocation.quotas * entry.unit_price_cents;
        } else if (entry.status === 'under_review' || entry.status === 'divergent_payment') {
          result.reviewQuotas += allocation.quotas;
        } else if (entry.status === 'awaiting_payment' && !isEntryExpired(entry, now)) {
          result.reservedQuotas += allocation.quotas;
        }
      }
    }
    const occupied = result.confirmedQuotas + result.reviewQuotas + result.reservedQuotas;
    return { ...result, freeQuotas: pool.capacity == null ? null : Math.max(0, pool.capacity - occupied) };
  });
}

export interface BolaoEntrySummary {
  allocations: BolaoAllocation[];
  expires_at: string | null;
  id: string;
  reference_code: string;
  full_name: string;
  cpf_masked: string;
  email: string;
  whatsapp_digits: string;
  quota_quantity: number;
  unit_price_cents: number;
  expected_total_cents: number;
  received_amount_cents: number | null;
  status: BolaoEntryStatus;
  whatsapp_invite_opt_in: boolean;
  whatsapp_invite_sent_at: string | null;
  payer_name: string | null;
  has_receipt: boolean;
  receipt_uploaded_at: string | null;
  payment_credit_at: string | null;
  bank_transaction_id: string | null;
  reviewed_by_name: string | null;
  confirmed_at: string | null;
  is_late_payment: boolean;
  internal_notes: string | null;
  created_at: string;
}

export interface BolaoIndicators {
  requestedQuotas: number;
  confirmedQuotas: number;
  expectedTotalCents: number;
  confirmedTotalCents: number;
  awaitingReviewCount: number;
  totalEntries: number;
}

/**
 * Calcula o total em centavos inteiros. Exige quantidade inteira positiva e preço > 0.
 */
export function calculateBolaoTotalCents(quotaQuantity: number, unitPriceCents: number): number {
  if (!Number.isInteger(quotaQuantity) || quotaQuantity < 1 || quotaQuantity > 1000) {
    throw new Error('A quantidade de cotas deve ser um número inteiro positivo.');
  }
  if (!Number.isInteger(unitPriceCents) || unitPriceCents <= 0) {
    throw new Error('O valor unitário da cota em centavos é inválido.');
  }
  return quotaQuantity * unitPriceCents;
}

export function formatCentsBRL(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Valida formato e dígitos verificadores de CPF.
 * Nota: valida apenas consistência matemática, não comprova identidade do titular.
 */
export function validateCpf(raw: string): { valid: boolean; digits: string } {
  const digits = digitsOnly(raw);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) {
    return { valid: false, digits };
  }

  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  let remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  if (remainder !== Number(digits[9])) {
    return { valid: false, digits };
  }

  sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(digits[i]) * (11 - i);
  }
  remainder = (sum * 10) % 11;
  if (remainder === 10) remainder = 0;
  if (remainder !== Number(digits[10])) {
    return { valid: false, digits };
  }

  return { valid: true, digits };
}

export function maskCpf(cpfDigits: string): string {
  const d = digitsOnly(cpfDigits);
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

export function formatCpfInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

export function normalizeBrazilianPhone(raw: string): { valid: boolean; digits: string } {
  let digits = digitsOnly(raw);
  if (digits.startsWith('55') && digits.length >= 12 && digits.length <= 13) {
    digits = digits.slice(2);
  }
  const valid = digits.length === 10 || digits.length === 11;
  return { valid, digits };
}

export function formatPhoneInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function validateReceiptFile(file: { mimeType: string; sizeBytes: number }): {
  valid: boolean;
  error?: string;
} {
  if (!ALLOWED_RECEIPT_MIME_TYPES.has(file.mimeType)) {
    return { valid: false, error: 'Formato inválido. Envie imagem (JPG, PNG, WEBP) ou PDF.' };
  }
  if (!Number.isFinite(file.sizeBytes) || file.sizeBytes <= 0) {
    return { valid: false, error: 'Arquivo vazio ou corrompido.' };
  }
  if (file.sizeBytes > MAX_RECEIPT_SIZE_BYTES) {
    return { valid: false, error: 'O arquivo excede o limite de 5 MB.' };
  }
  return { valid: true };
}

/**
 * Lista os campos essenciais ausentes para permitir a abertura da campanha.
 * Em rascunho, qualquer configuração parcial pode ser salva normalmente.
 * Campos opcionais (regras extras, responsável operacional, banco, contato)
 * podem ficar em branco se a lotérica não precisar exibi-los.
 */
export function getMissingRequiredFieldsForOpen(campaign: Partial<BolaoCampaign>): string[] {
  const missing: string[] = [];
  const hasText = (v: string | null | undefined) => typeof v === 'string' && v.trim().length > 0;

  if (!campaign.quota_price_cents || campaign.quota_price_cents <= 0) {
    missing.push('Valor unitário da cota');
  }
  if (!campaign.price_confirmed) {
    missing.push('Confirmação do valor unitário da cota');
  }
  if (!hasText(campaign.closing_at)) {
    missing.push('Data e horário de encerramento');
  }
  if (!hasText(campaign.lottery_name)) {
    missing.push('Nome da casa lotérica parceira');
  }
  if (!hasText(campaign.pix_key)) {
    missing.push('Chave Pix da lotérica');
  }
  if (!hasText(campaign.pix_beneficiary_name)) {
    missing.push('Nome empresarial do favorecido Pix');
  }

  return missing;
}

/**
 * Avalia se a campanha aceita novas solicitações no horário do servidor.
 */
export function isCampaignOpenAt(campaign: BolaoCampaign, now: Date = new Date()): boolean {
  if (campaign.status !== 'open') return false;
  if (getMissingRequiredFieldsForOpen(campaign).length > 0) return false;
  if (!campaign.closing_at) return false;
  const closingDate = new Date(campaign.closing_at);
  if (Number.isNaN(closingDate.getTime())) return false;
  return now.getTime() < closingDate.getTime();
}

export function isCampaignExpiredAt(campaign: BolaoCampaign, now: Date = new Date()): boolean {
  if (!campaign.closing_at) return false;
  const closingDate = new Date(campaign.closing_at);
  if (Number.isNaN(closingDate.getTime())) return false;
  return now.getTime() >= closingDate.getTime();
}

export type BolaoSalesState = 'open' | 'paused' | 'ended';

/**
 * Situação efetiva das vendas. O prazo vencido encerra as vendas mesmo que o
 * status gravado seja rascunho/pausa. Campanha cancelada tem aviso próprio.
 */
export function getBolaoSalesState(campaign: BolaoCampaign, now: Date = new Date()): BolaoSalesState {
  if (campaign.status === 'cancelled') return 'paused';
  if (campaign.status === 'closed' || isCampaignExpiredAt(campaign, now)) return 'ended';
  return isCampaignOpenAt(campaign, now) ? 'open' : 'paused';
}

/**
 * Calcula indicadores administrativos separando estritamente solicitações de
 * arrecadação efetivamente confirmada pela lotérica.
 */
export function computeBolaoIndicators(
  entries: Array<{
    quota_quantity: number;
    expected_total_cents: number;
    received_amount_cents: number | null;
    status: BolaoEntryStatus;
  }>,
): BolaoIndicators {
  let requestedQuotas = 0;
  let confirmedQuotas = 0;
  let expectedTotalCents = 0;
  let confirmedTotalCents = 0;
  let awaitingReviewCount = 0;

  for (const entry of entries) {
    if (entry.status !== 'cancelled' && entry.status !== 'refunded') {
      requestedQuotas += entry.quota_quantity;
      expectedTotalCents += entry.expected_total_cents;
    }
    if (entry.status === 'under_review') {
      awaitingReviewCount += 1;
    }
    if (CONFIRMED_ENTRY_STATUSES.has(entry.status)) {
      confirmedQuotas += entry.quota_quantity;
      confirmedTotalCents += entry.received_amount_cents ?? 0;
    }
  }

  return {
    requestedQuotas,
    confirmedQuotas,
    expectedTotalCents,
    confirmedTotalCents,
    awaitingReviewCount,
    totalEntries: entries.length,
  };
}

/**
 * Verifica se o valor recebido permite confirmação direta.
 * Pagamentos divergentes exigem resolução manual antes da confirmação.
 */
export function canConfirmPaymentAmount(expectedTotalCents: number, receivedAmountCents: number): boolean {
  return (
    Number.isInteger(expectedTotalCents) &&
    Number.isInteger(receivedAmountCents) &&
    receivedAmountCents > 0 &&
    receivedAmountCents === expectedTotalCents
  );
}

/**
 * Monta o link wa.me para o administrador enviar manualmente o convite do grupo.
 * Só é liberado quando:
 * 1) pagamento está confirmado (ou recibos disponibilizados);
 * 2) participante optou por receber o convite;
 * 3) link do grupo está configurado na campanha.
 *
 * Abrir o WhatsApp não equivale a mensagem enviada nem a entrada confirmada no grupo.
 */
export function buildWhatsAppInviteUrl(
  entry: {
    full_name: string;
    whatsapp_digits: string;
    quota_quantity: number;
    received_amount_cents: number | null;
    expected_total_cents: number;
    status: BolaoEntryStatus;
    whatsapp_invite_opt_in: boolean;
  },
  groupLink: string | null | undefined,
  /** Um item por bolão em que a pessoa tem cotas; cada um com o próprio grupo. */
  pools?: Array<{ name: string; quotas: number; link: string | null | undefined }>,
): string | null {
  if (!CONFIRMED_ENTRY_STATUSES.has(entry.status)) return null;
  if (!entry.whatsapp_invite_opt_in) return null;
  const groups = pools?.length ? pools : [{ name: '', quotas: entry.quota_quantity, link: groupLink }];
  // Não envia convite incompleto: todos os bolões da pessoa precisam ter link
  if (groups.some((g) => !g.link || !g.link.trim())) return null;

  const phone = normalizeBrazilianPhone(entry.whatsapp_digits);
  if (!phone.valid) return null;

  const firstName = entry.full_name.trim().split(/\s+/)[0] || 'Irmão';
  const amountText = formatCentsBRL(entry.received_amount_cents ?? entry.expected_total_cents);
  const where = groups.map((g) => (g.name ? `${g.quotas} no ${g.name}` : '')).filter(Boolean).join(' e ');
  const links = groups
    .map((g) => (g.name ? `grupo oficial do ${g.name}: ${g.link!.trim()}` : `grupo oficial: ${g.link!.trim()}`))
    .join(' | ');
  const message =
    `Olá, ${firstName}! Sua participação no Bolão Conexão entre Irmãos — Mega da Virada foi confirmada! ` +
    `Recebemos e conferimos seu pagamento de ${amountText} referente a ${entry.quota_quantity} cota(s)${where ? ` (${where})` : ''} junto à Trevo Loterias. ` +
    `Para acompanhar os próximos detalhes e atualizações dos jogos, acesse o ${links}. ` +
    `Os recibos oficiais serão disponibilizados após o registro das apostas. Boa sorte!`;

  return `https://wa.me/55${phone.digits}?text=${encodeURIComponent(message)}`;
}

// ----------------------------------------------------------------------------
// Gerador de Payload Pix Estático (BR Code EMVCo / BACEN)
// ----------------------------------------------------------------------------
// IMPORTANTE: O QR Code estático apenas facilita o preenchimento da chave e do
// valor no aplicativo bancário do participante. Ele NÃO possui integração
// bancária nem confirma pagamentos automaticamente — toda conferência é feita
// manualmente pela lotérica parceira.
// ----------------------------------------------------------------------------

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function sanitizeAscii(value: string, maxLen: number): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 \-./]/g, '')
    .trim()
    .slice(0, maxLen);
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function generateStaticPixPayload(params: {
  pixKey: string;
  beneficiaryName: string;
  city?: string | null;
  amountCents: number;
  txid: string;
}): string {
  const key = params.pixKey.trim();
  const name = sanitizeAscii(params.beneficiaryName || 'LOTERICA PARCEIRA', 25) || 'LOTERICA PARCEIRA';
  const city = sanitizeAscii(params.city || 'BRASIL', 15) || 'BRASIL';
  const txid = params.txid.replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || 'BOLAO';
  const amount = (params.amountCents / 100).toFixed(2);

  const merchantAccountInfo = tlv('00', 'br.gov.bcb.pix') + tlv('01', key);
  const additionalData = tlv('05', txid);

  const withoutCrc =
    tlv('00', '01') +
    tlv('26', merchantAccountInfo) +
    tlv('52', '0000') +
    tlv('53', '986') +
    tlv('54', amount) +
    tlv('58', 'BR') +
    tlv('59', name) +
    tlv('60', city) +
    tlv('62', additionalData) +
    '6304';

  return `${withoutCrc}${crc16Ccitt(withoutCrc)}`;
}

