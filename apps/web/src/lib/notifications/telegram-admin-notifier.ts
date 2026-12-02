/**
 * Notificador operacional server-side via Telegram Bot API.
 * Envia alertas internos para a equipe administrativa sem nunca bloquear ou falhar o fluxo principal.
 */

export interface TelegramSendResult {
  sent: boolean;
  reason?: string;
}

function resolveAdminBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '') ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
    'https://conexaomaconica.com.br';
  return raw.replace(/\/+$/, '');
}

export function escapeTelegramHtml(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function sendTelegramAdminMessage(text: string): Promise<TelegramSendResult> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    return { sent: false, reason: 'missing_env' };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(4000),
    });

    if (!response.ok) {
      return { sent: false, reason: `http_${response.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, reason: 'network_error' };
  }
}

export async function notifyTelegramInviteSubmitted(params: {
  inviteId: string;
  businessName: string;
  responsibleName?: string | null;
  responsiblePhone?: string | null;
  city?: string | null;
  state?: string | null;
  planInterest?: string | null;
}): Promise<TelegramSendResult> {
  const baseUrl = resolveAdminBaseUrl();
  const reviewUrl = `${baseUrl}/admin/empresas/convites/${encodeURIComponent(params.inviteId)}`;
  const location = [params.city, params.state].filter(Boolean).join('/');
  const lines = [
    '📩 <b>Convite preenchido pelo anunciante</b>',
    `<b>Empresa:</b> ${escapeTelegramHtml(params.businessName || 'Não informado')}`,
    params.responsibleName ? `<b>Responsável:</b> ${escapeTelegramHtml(params.responsibleName)}` : null,
    params.responsiblePhone ? `<b>WhatsApp:</b> ${escapeTelegramHtml(params.responsiblePhone)}` : null,
    location ? `<b>Cidade/UF:</b> ${escapeTelegramHtml(location)}` : null,
    params.planInterest ? `<b>Interesse:</b> ${escapeTelegramHtml(params.planInterest)}` : null,
    `<a href="${escapeTelegramHtml(reviewUrl)}">Abrir convite no Admin</a>`,
  ].filter(Boolean);

  return sendTelegramAdminMessage(lines.join('\n'));
}

const ENTITY_LABELS: Record<string, string> = {
  business: 'Dados da empresa',
  service: 'Serviço',
  benefit: 'Benefício',
  event: 'Evento',
  post: 'Publicação',
  media: 'Mídia / Imagens',
};

export async function notifyTelegramChangeRequestPending(params: {
  requestId: string;
  businessId: string;
  businessName?: string | null;
  entityType: string;
  action: 'create' | 'update';
}): Promise<TelegramSendResult> {
  const baseUrl = resolveAdminBaseUrl();
  const approvalsUrl = `${baseUrl}/admin/aprovacoes`;
  const companyUrl = `${baseUrl}/admin/empresas/${encodeURIComponent(params.businessId)}`;
  const entityLabel = ENTITY_LABELS[params.entityType] || params.entityType;
  const actionLabel = params.action === 'create' ? 'Novo item' : 'Alteração';

  const lines = [
    '📝 <b>Pendência de aprovação do anunciante</b>',
    `<b>Empresa:</b> ${escapeTelegramHtml(params.businessName || params.businessId)}`,
    `<b>Tipo:</b> ${escapeTelegramHtml(`${actionLabel} — ${entityLabel}`)}`,
    `<a href="${escapeTelegramHtml(approvalsUrl)}">Abrir fila de aprovações</a> | <a href="${escapeTelegramHtml(companyUrl)}">Prontuário 360</a>`,
  ];

  return sendTelegramAdminMessage(lines.join('\n'));
}

export async function notifyTelegramPreviewApproved(params: {
  businessId: string;
  businessName: string;
  slug?: string | null;
  approverName?: string | null;
  notes?: string | null;
  autoPublished: boolean;
}): Promise<TelegramSendResult> {
  const baseUrl = resolveAdminBaseUrl();
  const companyUrl = `${baseUrl}/admin/empresas/${encodeURIComponent(params.businessId)}`;
  const publicUrl = params.slug ? `${baseUrl}/guia/${encodeURIComponent(params.slug)}` : null;

  const lines = [
    params.autoPublished
      ? '✅ <b>Página aprovada e publicada automaticamente</b>'
      : '✅ <b>Página aprovada pelo anunciante</b>',
    `<b>Empresa:</b> ${escapeTelegramHtml(params.businessName)}`,
    params.approverName ? `<b>Aprovado por:</b> ${escapeTelegramHtml(params.approverName)}` : null,
    params.notes ? `<b>Obs.:</b> ${escapeTelegramHtml(params.notes)}` : null,
    publicUrl
      ? `<a href="${escapeTelegramHtml(publicUrl)}">Ver página no Guia</a> | <a href="${escapeTelegramHtml(companyUrl)}">Prontuário 360</a>`
      : `<a href="${escapeTelegramHtml(companyUrl)}">Abrir Prontuário 360</a>`,
  ].filter(Boolean);

  return sendTelegramAdminMessage(lines.join('\n'));
}

export async function notifyTelegramOnboardingCompleted(params: {
  businessId: string;
  businessName: string;
  planLabel: string;
  paymentMethod: 'pix' | 'credit_card';
  campaignName?: string | null;
}): Promise<TelegramSendResult> {
  const baseUrl = resolveAdminBaseUrl();
  const companyUrl = `${baseUrl}/admin/empresas/${encodeURIComponent(params.businessId)}`;
  const paymentLabel = params.paymentMethod === 'pix' ? 'PIX (à vista)' : 'Cartão de Crédito';

  const lines = [
    '🆕 <b>Pré-cadastro de anunciante concluído (aguardando verificação)</b>',
    `<b>Empresa:</b> ${escapeTelegramHtml(params.businessName)}`,
    `<b>Plano escolhido:</b> ${escapeTelegramHtml(params.planLabel)}`,
    params.campaignName ? `<b>Campanha:</b> ${escapeTelegramHtml(params.campaignName)}` : null,
    `<b>Forma de pagamento:</b> ${escapeTelegramHtml(paymentLabel)}`,
    '<i>Verifique o vínculo maçônico para gerar o contrato e liberar o pagamento.</i>',
    `<a href="${escapeTelegramHtml(companyUrl)}">Abrir Prontuário 360</a>`,
  ].filter(Boolean);

  return sendTelegramAdminMessage(lines.join('\n'));
}

