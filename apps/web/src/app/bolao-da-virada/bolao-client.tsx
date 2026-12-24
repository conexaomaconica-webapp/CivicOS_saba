'use client';

import React, { useMemo, useState } from 'react';
import Image from 'next/image';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  HelpCircle,
  Info,
  Lock,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  BOLAO_ENTRY_STATUS_LABELS,
  calculateBolaoTotalCents,
  DEFAULT_BOLAO_FAQ_ITEMS,
  formatCentsBRL,
  formatCpfInput,
  formatPhoneInput,
  validateCpf,
  validateReceiptFile,
  type BolaoEntryStatus,
} from '@/lib/bolao/bolao-domain';
import {
  createBolaoEntryAction,
  lookupBolaoEntryAction,
  uploadBolaoReceiptAction,
  type BolaoPaymentInstructionsDTO,
  type PublicBolaoCampaignDTO,
} from '@/lib/bolao/bolao-service';

interface Props {
  campaign: PublicBolaoCampaignDTO;
}

function formatClosingDate(closingAt: string | null, timezone: string): string {
  if (!closingAt) return '28/12/2026 (horário a confirmar)';
  const d = new Date(closingAt);
  if (Number.isNaN(d.getTime())) return '28/12/2026 (horário a confirmar)';
  return `${new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: timezone || 'America/Sao_Paulo',
  }).format(d)} (${timezone || 'America/Sao_Paulo'})`;
}

export function BolaoPublicClient({ campaign }: Props) {
  const [quotaQuantity, setQuotaQuantity] = useState(1);
  const [fullName, setFullName] = useState('');
  const [cpf, setCpf] = useState('');
  const [email, setEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [privacyAcknowledged, setPrivacyAcknowledged] = useState(false);
  const [whatsappInviteOptIn, setWhatsappInviteOptIn] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<BolaoPaymentInstructionsDTO | null>(null);
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `bolao-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );

  // Consulta de solicitação existente
  const [showLookup, setShowLookup] = useState(false);
  const [lookupRef, setLookupRef] = useState('');
  const [lookupToken, setLookupToken] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Envio de comprovante
  const [payerName, setPayerName] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const totalCents = useMemo(() => {
    try {
      return calculateBolaoTotalCents(quotaQuantity, campaign.quota_price_cents);
    } catch {
      return campaign.quota_price_cents;
    }
  }, [quotaQuantity, campaign.quota_price_cents]);

  async function handleCopy(text: string, field: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2500);
    } catch {
      // Fallback silencioso
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const cpfValidation = validateCpf(cpf);
    if (!cpfValidation.valid) {
      setFormError('CPF inválido. Verifique os dígitos informados.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await createBolaoEntryAction({
        fullName,
        cpf,
        email,
        whatsapp,
        quotaQuantity,
        isAdultConfirmed,
        rulesAccepted,
        privacyAcknowledged,
        whatsappInviteOptIn,
        idempotencyKey,
        slug: campaign.slug,
      });

      if (!res.success || !res.data) {
        setFormError(res.error || 'Não foi possível criar sua solicitação.');
        return;
      }

      setInstructions(res.data);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await lookupBolaoEntryAction({
        referenceCode: lookupRef,
        accessToken: lookupToken,
      });
      if (!res.success || !res.data) {
        setLookupError(res.error || 'Solicitação não encontrada.');
        return;
      }
      setInstructions(res.data);
      setShowLookup(false);
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleReceiptUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!instructions) return;
    setUploadError(null);

    if (!receiptFile) {
      setUploadError('Selecione o comprovante em imagem (JPG, PNG, WEBP) ou PDF.');
      return;
    }

    const fileValidation = validateReceiptFile({
      mimeType: receiptFile.type,
      sizeBytes: receiptFile.size,
    });
    if (!fileValidation.valid) {
      setUploadError(fileValidation.error || 'Arquivo inválido.');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.set('referenceCode', instructions.referenceCode);
      fd.set('accessToken', instructions.accessToken);
      if (payerName.trim()) fd.set('payerName', payerName.trim());
      fd.set('receipt', receiptFile);

      const res = await uploadBolaoReceiptAction(fd);
      if (!res.success || !res.status) {
        setUploadError(res.error || 'Falha ao enviar o comprovante.');
        return;
      }

      setInstructions({
        ...instructions,
        status: res.status as BolaoEntryStatus,
        hasReceipt: true,
        payerName: payerName.trim() || instructions.payerName,
      });
      setReceiptFile(null);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* HERO */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#5B1422] via-[#4A0F1B] to-[#2F0810] p-6 text-white shadow-lg sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-5">
          <div className="flex items-center gap-4">
            <Image
              src="/logoconexao_red.png"
              alt="Conexão Maçônica"
              width={260}
              height={110}
              className="h-20 w-auto object-contain sm:h-24"
              priority
            />
            {campaign.lottery_logo_url && (
              <>
                <span className="h-12 w-px bg-white/25" aria-hidden="true" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={campaign.lottery_logo_url}
                  alt={campaign.lottery_name || 'Casa lotérica parceira'}
                  className="h-14 w-auto max-w-[180px] rounded-xl bg-white/95 object-contain px-3 py-1.5 sm:h-16"
                />
              </>
            )}
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E4C578]/40 bg-[#E4C578]/15 px-3 py-1 text-xs font-semibold tracking-wide text-[#F3DDA2]">
            <ShieldCheck className="h-3.5 w-3.5" />
            {campaign.subtitle}
          </div>
        </div>

        <h1 className="mt-5 text-3xl font-bold tracking-tight sm:text-4xl">Bolão Conexão entre Irmãos</h1>
        <p className="mt-1 text-base font-semibold text-[#F3DDA2] sm:text-lg">Mega da Virada</p>

        <div className="mt-4 max-w-2xl space-y-3 text-sm leading-relaxed text-[#F5E9EC] sm:text-base">
          <p>
            Irmão, participe deste bolão com a Trevo Loterias, parceira da Conexão Maçônica. Escolha uma ou mais cotas
            de R$ 50, preencha seu cadastro e faça o pagamento via Pix diretamente à lotérica.
          </p>
          <p>
            Após a conferência e confirmação do pagamento, você receberá o convite para o grupo de WhatsApp, onde
            compartilharemos os detalhes e as atualizações do bolão.
          </p>
          <p>
            Os jogos serão definidos após o encerramento da arrecadação. A quantidade de apostas e de dezenas por jogo
            dependerá do valor total recebido.
          </p>
          <p className="font-semibold text-[#F3DDA2]">Participe até 28 de dezembro.</p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs uppercase tracking-wider text-[#F3DDA2]">Valor unitário da cota</p>
            <p className="mt-1 text-2xl font-bold">{formatCentsBRL(campaign.quota_price_cents)}</p>
            {!campaign.price_confirmed && (
              <p className="mt-1 text-[11px] text-[#F3DDA2]/90">Sujeito à confirmação antes da abertura</p>
            )}
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs uppercase tracking-wider text-[#F3DDA2]">Prazo de participação</p>
            <p className="mt-1 text-sm font-semibold">{formatClosingDate(campaign.closing_at, campaign.timezone)}</p>
            <p className="mt-1 text-[11px] text-[#F5E9EC]/80">Sem tarifa de serviço da lotérica</p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
            <p className="text-xs uppercase tracking-wider text-[#F3DDA2]">Lotérica parceira</p>
            <p className="mt-1 text-sm font-semibold">
              {campaign.lottery_name || 'Em definição pela organização'}
            </p>
            {campaign.lottery_operator_name && (
              <p className="mt-1 text-[11px] text-[#F5E9EC]/80">
                Responsável: {campaign.lottery_operator_name}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* BANNER DE ESTADO (RASCUNHO / ENCERRADA / CANCELADA) */}
      {campaign.status === 'draft' && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#C69B3A]/50 bg-[#FFF9EB] p-4 text-sm text-[#6E4D10]">
          <Info className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Campanha em preparação (Rascunho)</p>
            <p className="mt-0.5">
              As inscrições serão liberadas assim que os dados oficiais da lotérica parceira, chave Pix, prazo e regras
              forem confirmados pela administração.
            </p>
          </div>
        </div>
      )}

      {(campaign.status === 'closed' || (campaign.status === 'open' && campaign.isExpired)) && (
        <div className="flex items-start gap-3 rounded-2xl border border-[#5B1422]/30 bg-[#FDF2F4] p-4 text-sm text-[#5B1422]">
          <Clock className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Inscrições encerradas</p>
            <p className="mt-0.5">
              O prazo de participação encerrou. Caso você já tenha uma solicitação cadastrada, utilize o botão abaixo
              para consultar suas instruções e acompanhar o status.
            </p>
          </div>
        </div>
      )}

      {campaign.status === 'cancelled' && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Campanha cancelada</p>
            <p className="mt-0.5">
              Esta campanha foi cancelada pela organização. Solicitações já pagas seguem o fluxo de devolução descrito
              nas regras abaixo.
            </p>
          </div>
        </div>
      )}

      {/* BOTÃO PARA ACOMPANHAR SOLICITAÇÃO EXISTENTE */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setShowLookup((v) => !v)}
          className="inline-flex items-center gap-2 rounded-xl border border-[#D9C7A3] bg-white px-4 py-2 text-xs font-semibold text-[#5B1422] transition hover:bg-[#FAF3E0]"
        >
          <Search className="h-3.5 w-3.5" />
          {showLookup ? 'Fechar consulta' : 'Já tenho uma solicitação'}
        </button>
      </div>

      {showLookup && (
        <form
          onSubmit={handleLookup}
          className="rounded-2xl border border-[#E8DEC8] bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-bold text-[#5B1422]">Consultar solicitação existente</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#5B454A]">Identificador da solicitação</label>
              <input
                type="text"
                value={lookupRef}
                onChange={(e) => setLookupRef(e.target.value)}
                placeholder="Ex.: BOL-2026-A1B2C3"
                className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3 py-2 text-sm focus:border-[#5B1422] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5B454A]">Código de acesso privado</label>
              <input
                type="text"
                value={lookupToken}
                onChange={(e) => setLookupToken(e.target.value)}
                placeholder="Código exibido após o cadastro"
                className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3 py-2 text-sm focus:border-[#5B1422] focus:outline-none"
                required
              />
            </div>
          </div>
          {lookupError && <p className="text-xs font-medium text-red-700">{lookupError}</p>}
          <button
            type="submit"
            disabled={lookupLoading}
            className="rounded-xl bg-[#5B1422] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#470E1A] disabled:opacity-60"
          >
            {lookupLoading ? 'Consultando...' : 'Ver instruções e status'}
          </button>
        </form>
      )}

      {/* INSTRUÇÕES DE PAGAMENTO VIA PIX E ENVIO DE COMPROVANTE */}
      {instructions ? (
        <section className="rounded-3xl border border-[#C69B3A]/50 bg-white p-6 shadow-md sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE6D5] pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8C6416]">
                Solicitação registrada
              </p>
              <h2 className="text-xl font-bold text-[#5B1422]">{instructions.referenceCode}</h2>
            </div>
            <span className="rounded-full bg-[#FAF3E0] px-3.5 py-1.5 text-xs font-bold text-[#6E4D10]">
              {BOLAO_ENTRY_STATUS_LABELS[instructions.status]}
            </span>
          </div>

          <div className="rounded-xl border border-[#E8DEC8] bg-[#FAF7F2] p-3 text-xs text-[#5B454A]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Guarde seu código de acesso privado para consultar esta solicitação depois:{' '}
                <strong className="font-mono text-[#2A1419]">{instructions.accessToken}</strong>
              </span>
              <button
                type="button"
                onClick={() => handleCopy(instructions.accessToken, 'token')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#D9C7A3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#5B1422]"
              >
                <Copy className="h-3 w-3" />
                {copiedField === 'token' ? 'Copiado' : 'Copiar código'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl bg-[#FAF7F2] p-4">
              <p className="text-xs text-[#7A6267]">Quantidade de cotas</p>
              <p className="mt-1 text-xl font-bold text-[#2A1419]">{instructions.quotaQuantity}</p>
            </div>
            <div className="rounded-2xl bg-[#FAF7F2] p-4">
              <p className="text-xs text-[#7A6267]">Valor unitário</p>
              <p className="mt-1 text-xl font-bold text-[#2A1419]">{formatCentsBRL(instructions.unitPriceCents)}</p>
            </div>
            <div className="rounded-2xl bg-[#5B1422] p-4 text-white">
              <p className="text-xs text-[#F3DDA2]">Total a pagar</p>
              <p className="mt-1 text-xl font-bold">{formatCentsBRL(instructions.expectedTotalCents)}</p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#C69B3A]/40 bg-[#FFFDF7] p-5 space-y-4">
            <h3 className="text-base font-bold text-[#5B1422]">Dados para pagamento via Pix</h3>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 text-sm">
                <p>
                  <span className="text-[#7A6267]">Favorecido:</span>{' '}
                  <strong>{instructions.pixBeneficiaryName || 'Não informado'}</strong>
                </p>
                {instructions.pixBankName && (
                  <p>
                    <span className="text-[#7A6267]">Banco:</span> <strong>{instructions.pixBankName}</strong>
                  </p>
                )}
                <p>
                  <span className="text-[#7A6267]">Chave Pix da lotérica:</span>{' '}
                  <strong className="break-all font-mono">{instructions.pixKey || 'Não configurada'}</strong>
                </p>
                <div className="flex flex-wrap gap-2 pt-2">
                  {instructions.pixKey && (
                    <button
                      type="button"
                      onClick={() => handleCopy(instructions.pixKey!, 'pixKey')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B1422] px-4 py-2 text-xs font-semibold text-white hover:bg-[#470E1A]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedField === 'pixKey' ? 'Chave copiada!' : 'Copiar chave Pix'}
                    </button>
                  )}
                  {instructions.pixPayload && (
                    <button
                      type="button"
                      onClick={() => handleCopy(instructions.pixPayload!, 'pixPayload')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#C69B3A] bg-[#FAF3E0] px-4 py-2 text-xs font-semibold text-[#6E4D10]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedField === 'pixPayload' ? 'Código copiado!' : 'Copiar Pix Copia e Cola'}
                    </button>
                  )}
                </div>
              </div>

              {instructions.pixQrCodeDataUrl && (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E8DEC8] bg-white p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={instructions.pixQrCodeDataUrl}
                    alt="QR Code Pix estático para pagamento na lotérica"
                    className="h-44 w-44"
                  />
                  <p className="mt-2 text-center text-[11px] text-[#7A6267]">
                    QR Code estático (não confirma pagamento automaticamente)
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-medium text-amber-950">
              Confira o nome do favorecido antes de transferir. O pagamento será recebido diretamente pela lotérica e
              ficará sujeito à conferência.
            </div>
          </div>

          {instructions.status === 'under_review' ? (
            <div className="flex items-start gap-3 rounded-2xl border border-[#C69B3A]/50 bg-[#FFF9EB] p-4 text-sm text-[#6E4D10]">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              <div>
                <p className="font-semibold">Status: Em conferência</p>
                <p className="mt-0.5">
                  Comprovante recebido. A lotérica verificará o crédito antes de confirmar seu pagamento.
                </p>
              </div>
            </div>
          ) : instructions.status === 'awaiting_payment' || instructions.status === 'divergent_payment' ? (
            <form
              onSubmit={handleReceiptUpload}
              className="rounded-2xl border border-[#E8DEC8] bg-[#FAF7F2] p-5 space-y-4"
            >
              <h3 className="flex items-center gap-2 text-base font-bold text-[#5B1422]">
                <Upload className="h-4 w-4" />
                Enviar comprovante de pagamento
              </h3>
              <div>
                <label className="block text-xs font-medium text-[#5B454A]">
                  Nome do pagador (opcional — preencha se a transferência foi feita por outra pessoa)
                </label>
                <input
                  type="text"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  placeholder="Nome completo do titular da conta pagadora"
                  className="mt-1 w-full rounded-xl border border-[#DDD2BE] bg-white px-3 py-2 text-sm focus:border-[#5B1422] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5B454A]">
                  Arquivo do comprovante (JPG, PNG, WEBP ou PDF — máx. 5 MB)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                  className="mt-1 block w-full text-sm text-[#5B454A] file:mr-3 file:rounded-xl file:border-0 file:bg-[#5B1422] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white"
                  required
                />
              </div>
              {uploadError && <p className="text-xs font-medium text-red-700">{uploadError}</p>}
              <button
                type="submit"
                disabled={uploading}
                className="rounded-xl bg-[#5B1422] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#470E1A] disabled:opacity-60"
              >
                {uploading ? 'Enviando comprovante...' : 'Enviar comprovante para conferência'}
              </button>
            </form>
          ) : null}
        </section>
      ) : (
        /* FORMULÁRIO DE PARTICIPAÇÃO */
        <section className="rounded-3xl border border-[#E8DEC8] bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center justify-between gap-2 border-b border-[#EFE6D5] pb-4">
            <div>
              <h2 className="text-xl font-bold text-[#5B1422]">Solicitar participação</h2>
              <p className="mt-1 text-xs text-[#7A6267]">
                Preencha seus dados para gerar a solicitação e acessar as instruções de pagamento via Pix.
              </p>
            </div>
            {!campaign.acceptingEntries && (
              <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-3 py-1 text-xs font-semibold text-stone-600">
                <Lock className="h-3.5 w-3.5" />
                Inscrições indisponíveis
              </span>
            )}
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-5">
            {/* SELETOR DE COTAS */}
            <div className="rounded-2xl border border-[#C69B3A]/40 bg-[#FFFDF7] p-4 sm:p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <label className="block text-sm font-bold text-[#5B1422]">Quantidade de cotas</label>
                  <p className="text-xs text-[#7A6267]">
                    {formatCentsBRL(campaign.quota_price_cents)} por cota • escolha uma ou mais cotas inteiras
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label="Diminuir quantidade de cotas"
                    onClick={() => setQuotaQuantity((q) => Math.max(1, q - 1))}
                    disabled={!campaign.acceptingEntries || quotaQuantity <= 1}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D9C7A3] bg-white text-[#5B1422] disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    step={1}
                    value={quotaQuantity}
                    disabled={!campaign.acceptingEntries}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      setQuotaQuantity(Number.isFinite(val) && val >= 1 ? Math.min(1000, val) : 1);
                    }}
                    className="h-10 w-20 rounded-xl border border-[#D9C7A3] bg-white text-center text-base font-bold text-[#2A1419]"
                  />
                  <button
                    type="button"
                    aria-label="Aumentar quantidade de cotas"
                    onClick={() => setQuotaQuantity((q) => Math.min(1000, q + 1))}
                    disabled={!campaign.acceptingEntries}
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D9C7A3] bg-white text-[#5B1422] disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#EFE6D5] pt-3">
                <span className="text-xs font-medium text-[#7A6267]">
                  Total ({quotaQuantity} {quotaQuantity === 1 ? 'cota' : 'cotas'} ×{' '}
                  {formatCentsBRL(campaign.quota_price_cents)})
                </span>
                <span className="text-xl font-extrabold text-[#5B1422]">{formatCentsBRL(totalCents)}</span>
              </div>
            </div>

            {/* CAMPOS DO PARTICIPANTE */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#5B454A]">Nome completo *</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  disabled={!campaign.acceptingEntries}
                  placeholder="Seu nome completo"
                  className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3.5 py-2.5 text-sm focus:border-[#5B1422] focus:outline-none disabled:bg-stone-50"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5B454A]">CPF *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={cpf}
                  onChange={(e) => setCpf(formatCpfInput(e.target.value))}
                  disabled={!campaign.acceptingEntries}
                  placeholder="000.000.000-00"
                  className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3.5 py-2.5 text-sm focus:border-[#5B1422] focus:outline-none disabled:bg-stone-50"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5B454A]">Telefone / WhatsApp com DDD *</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(formatPhoneInput(e.target.value))}
                  disabled={!campaign.acceptingEntries}
                  placeholder="(00) 00000-0000"
                  className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3.5 py-2.5 text-sm focus:border-[#5B1422] focus:outline-none disabled:bg-stone-50"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#5B454A]">E-mail *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={!campaign.acceptingEntries}
                  placeholder="seuemail@exemplo.com"
                  className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3.5 py-2.5 text-sm focus:border-[#5B1422] focus:outline-none disabled:bg-stone-50"
                  required
                />
              </div>
            </div>

            {/* DECLARAÇÕES OBRIGATÓRIAS E OPÇÃO DE WHATSAPP */}
            <div className="space-y-3 rounded-2xl bg-[#FAF7F2] p-4 text-xs text-[#4A353A]">
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={isAdultConfirmed}
                  onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                  disabled={!campaign.acceptingEntries}
                  className="mt-0.5 h-4 w-4 accent-[#5B1422]"
                  required
                />
                <span>Declaro ter 18 anos ou mais. *</span>
              </label>

              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={rulesAccepted}
                  onChange={(e) => setRulesAccepted(e.target.checked)}
                  disabled={!campaign.acceptingEntries}
                  className="mt-0.5 h-4 w-4 accent-[#5B1422]"
                  required
                />
                <span>Li e aceito as regras de participação descritas nesta página. *</span>
              </label>

              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={privacyAcknowledged}
                  onChange={(e) => setPrivacyAcknowledged(e.target.checked)}
                  disabled={!campaign.acceptingEntries}
                  className="mt-0.5 h-4 w-4 accent-[#5B1422]"
                  required
                />
                <span>Estou ciente do aviso de privacidade e do tratamento dos meus dados para este bolão. *</span>
              </label>

              <div className="border-t border-[#E8DEC8] pt-3">
                <label className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={whatsappInviteOptIn}
                    onChange={(e) => setWhatsappInviteOptIn(e.target.checked)}
                    disabled={!campaign.acceptingEntries}
                    className="mt-0.5 h-4 w-4 accent-[#5B1422]"
                  />
                  <span>
                    <strong>Opcional:</strong> Desejo receber o convite para o grupo de WhatsApp e estou ciente de que
                    meu número poderá ficar visível aos demais integrantes.
                  </span>
                </label>
              </div>
            </div>

            {formError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={!campaign.acceptingEntries || submitting}
              className="w-full rounded-2xl bg-[#5B1422] px-6 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#470E1A] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Registrando solicitação...' : 'Continuar para pagamento'}
            </button>
          </form>
        </section>
      )}

      {/* ETAPAS DE PARTICIPAÇÃO */}
      <section className="rounded-3xl border border-[#E8DEC8] bg-white p-6 shadow-sm sm:p-8">
        <h2 className="text-lg font-bold text-[#5B1422]">Etapas de participação</h2>
        <ol className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
          {[
            ['1. Cadastro', 'Escolha a quantidade de cotas e informe seus dados.'],
            ['2. Pagamento Pix', 'Transfira diretamente para a chave Pix da casa lotérica parceira.'],
            ['3. Conferência', 'Envie o comprovante e aguarde a conferência do crédito pela lotérica.'],
            ['4. Recibos oficiais', 'Após o encerramento e registro dos jogos, os recibos oficiais CAIXA serão disponibilizados.'],
          ].map(([title, desc]) => (
            <li key={title} className="rounded-2xl bg-[#FAF7F2] p-4">
              <p className="text-sm font-bold text-[#5B1422]">{title}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#6B5459]">{desc}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* REGRAS E AVISO DE PRIVACIDADE */}
      <section className="rounded-3xl border border-[#E8DEC8] bg-white p-6 shadow-sm sm:p-8 space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#5B1422]">
          <FileText className="h-5 w-5 text-[#C69B3A]" />
          Regras de participação e privacidade
        </h2>

        <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-[#4A353A] sm:text-sm">
          <li>A arrecadação encerra em {formatClosingDate(campaign.closing_at, campaign.timezone)}.</li>
          <li>Os jogos serão definidos após o encerramento, conforme o total efetivamente recebido e confirmado.</li>
          <li>A participação corresponde exclusivamente à quantidade de cotas pagas e confirmadas pela lotérica.</li>
          <li>Não há cobrança de tarifa de serviço pela lotérica parceira.</li>
          <li>
            O comprovante bancário e o grupo de WhatsApp <strong>não substituem</strong> o recibo oficial do Bolão
            CAIXA.
          </li>
        </ul>

        <div className="grid grid-cols-1 gap-3 pt-2 text-xs text-[#4A353A]">
          {[
            ['Montagem e registro dos jogos', campaign.rules_assembly_and_registration],
            ['Equivalência entre cotas e recibos oficiais', campaign.rules_quota_equivalence],
            ['Saldo não utilizado', campaign.rules_unused_balance],
            ['Pagamentos fora do prazo', campaign.rules_late_payments],
            ['Cancelamento da campanha', campaign.rules_campaign_cancellation],
            ['Entrega dos recibos oficiais', campaign.rules_receipt_delivery],
            ['Guarda dos originais pela lotérica', campaign.rules_original_custody],
          ]
            .filter(([, text]) => Boolean(text))
            .map(([label, text]) => (
              <div key={String(label)} className="rounded-xl bg-[#FAF7F2] p-3.5">
                <p className="font-semibold text-[#5B1422]">{label}</p>
                <p className="mt-1 whitespace-pre-line leading-relaxed">{text}</p>
              </div>
            ))}
        </div>

        <div className="rounded-2xl border border-[#E8DEC8] bg-[#FAF7F2] p-4 text-xs text-[#4A353A]">
          <p className="font-semibold text-[#5B1422]">Aviso de Privacidade</p>
          <p className="mt-1 whitespace-pre-line leading-relaxed">
            {campaign.privacy_notice ||
              `Seus dados pessoais (nome, CPF, e-mail, WhatsApp e comprovante) são privados, utilizados exclusivamente para organização, conferência e entrega de recibos deste bolão, e mantidos por até ${campaign.data_retention_days} dias após o encerramento.`}
          </p>
          {campaign.support_contact && (
            <p className="mt-2 font-medium text-[#5B1422]">Atendimento: {campaign.support_contact}</p>
          )}
        </div>
      </section>

      {/* FAQ */}
      <section className="rounded-3xl border border-[#E8DEC8] bg-white p-6 shadow-sm sm:p-8">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#5B1422]">
          <HelpCircle className="h-5 w-5 text-[#C69B3A]" />
          Perguntas frequentes
        </h2>
        <div className="mt-4 divide-y divide-[#EFE6D5]">
          {[...DEFAULT_BOLAO_FAQ_ITEMS, ...(campaign.faq_items || [])].map((item, idx) => (
            <div key={`${item.question}-${idx}`} className="py-3.5 first:pt-0 last:pb-0">
              <p className="text-sm font-semibold text-[#2A1419]">{item.question}</p>
              <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#6B5459]">{item.answer}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

