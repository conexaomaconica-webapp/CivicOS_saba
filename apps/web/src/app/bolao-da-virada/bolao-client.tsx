'use client';

import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertCircle,
  ArrowDown,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  HelpCircle,
  Info,
  Lock,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BolaoHeroVisual } from './bolao-hero-visual';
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
  lookupBolaoEntriesByCpfAction,
  optInBolaoWhatsAppInviteAction,
  uploadBolaoReceiptAction,
  type BolaoPaymentInstructionsDTO,
  type PublicBolaoCampaignDTO,
} from '@/lib/bolao/bolao-service';

interface Props {
  campaign: PublicBolaoCampaignDTO;
}

function formatClosingDate(closingAt: string | null): string {
  if (!closingAt) return '28/12/2026 (horário a confirmar)';
  const d = new Date(closingAt);
  if (Number.isNaN(d.getTime())) return '28/12/2026 (horário a confirmar)';
  try {
    return `${new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'America/Bahia',
    }).format(d)} (horário de Brasília)`;
  } catch {
    return '28/12/2026';
  }
}

export function BolaoPublicClient({ campaign }: Props) {
  const prefersReducedMotion = useReducedMotion();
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

  // Aba ativa: 'new' (nova participação) ou 'lookup' (já comprei / enviar comprovante por CPF)
  const [activeTab, setActiveTab] = useState<'new' | 'lookup'>('new');
  const [lookupCpf, setLookupCpf] = useState('');
  const [lookupWhatsappLast4, setLookupWhatsappLast4] = useState('');
  const [lookupResults, setLookupResults] = useState<BolaoPaymentInstructionsDTO[]>([]);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);

  // Envio de comprovante
  const [payerName, setPayerName] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showReceiptSuccessModal, setShowReceiptSuccessModal] = useState(false);
  const [optingInWhatsApp, setOptingInWhatsApp] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  async function handleOptInWhatsApp() {
    if (!instructions) return;
    setOptingInWhatsApp(true);
    try {
      const res = await optInBolaoWhatsAppInviteAction({
        referenceCode: instructions.referenceCode,
        accessToken: instructions.accessToken,
      });
      if (res.success) {
        setInstructions({ ...instructions, whatsappInviteOptIn: true });
      }
    } finally {
      setOptingInWhatsApp(false);
    }
  }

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
      setTimeout(() => {
        document.getElementById('instrucoes-pagamento')?.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'start',
        });
      }, 80);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookupByCpf(e: React.FormEvent) {
    e.preventDefault();
    setLookupError(null);
    setLookupResults([]);
    setLookupLoading(true);
    try {
      const res = await lookupBolaoEntriesByCpfAction({
        cpf: lookupCpf,
        whatsappLast4: lookupWhatsappLast4,
      });
      if (!res.success || !res.data || res.data.length === 0) {
        setLookupError(res.error || 'Nenhuma cota encontrada para este CPF e WhatsApp.');
        return;
      }
      if (res.data.length === 1) {
        setInstructions(res.data[0]!);
      } else {
        setLookupResults(res.data);
      }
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
      setShowReceiptSuccessModal(true);
    } finally {
      setUploading(false);
    }
  }

  const lotteryDisplayName = campaign.lottery_name?.trim() || 'Trevo Loterias';

  function scrollToForm() {
    const el = document.getElementById('formulario-bolao');
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  return (
    <div className="space-y-8 overflow-x-clip">
      {/* HERO EM VERDE ESMERALDA / PROFUNDO COM COMPOSIÇÃO VISUAL E IDENTIDADE CONEXÃO */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-800/40 bg-gradient-to-br from-[#022C22] via-[#064E3B] to-[#043927] p-6 text-white shadow-xl sm:p-10">
        {/* Barra superior do quadro verde (Trevo Loterias + selo Mega da Virada 2026) */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-5">
          <div className="flex flex-wrap items-center gap-3">
            {campaign.lottery_logo_url ? (
              <div className="overflow-hidden rounded-xl border border-white/15 shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={campaign.lottery_logo_url}
                  alt={lotteryDisplayName}
                  className="block h-12 w-auto max-w-[180px] object-contain sm:h-14"
                />
              </div>
            ) : (
              <span className="rounded-xl border border-emerald-300/30 bg-emerald-950/60 px-3.5 py-1.5 text-xs font-semibold text-emerald-100">
                Parceria: {lotteryDisplayName}
              </span>
            )}
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-[#E4C578]/50 bg-[#E4C578]/15 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-[#F3DDA2]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Mega da Virada 2026
          </div>
        </div>

        {/* Composição 2 colunas no desktop / empilhada e compacta no mobile */}
        <div className="mt-6 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Bolão Conexão entre Irmãos
            </h1>
            <p className="mt-1.5 text-base font-semibold text-[#E4C578] sm:text-lg">Mega da Virada 2026</p>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-emerald-50/95 sm:text-base">
              Escolha uma ou mais cotas de {formatCentsBRL(campaign.quota_price_cents)} e participe com a{' '}
              <strong>{lotteryDisplayName}</strong>, parceira da Conexão Maçônica. Pagamento via Pix diretamente à
              lotérica.
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {campaign.acceptingEntries ? (
                <button
                  type="button"
                  onClick={scrollToForm}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#C69B3A] px-6 py-3.5 text-sm font-bold text-[#1F1206] shadow-md transition hover:bg-[#D4AB4C]"
                >
                  Escolher minhas cotas
                  <ArrowDown className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={scrollToForm}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                >
                  <Lock className="h-4 w-4 text-[#E4C578]" />
                  {campaign.status === 'draft'
                    ? 'Inscrições em preparação (Rascunho)'
                    : campaign.status === 'cancelled'
                      ? 'Campanha cancelada'
                      : 'Inscrições encerradas'}
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-5">
            <BolaoHeroVisual />
          </div>
        </div>
      </section>

      {/* DESTAQUE DO CONCURSO (BLOCO SEPARADO) */}
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.2 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="rounded-3xl border border-emerald-900/15 bg-gradient-to-br from-[#FFFDF8] to-[#F3FAF6] p-6 shadow-sm sm:p-8"
      >
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
              <Sparkles className="h-3.5 w-3.5 text-[#C69B3A]" />
              Prêmio estimado do concurso
            </p>
            <p className="mt-1 text-3xl font-extrabold tracking-tight text-[#064E3B] sm:text-4xl">
              Mais de R$ 1 bilhão
            </p>
            <p className="mt-1.5 text-xs font-semibold text-[#5B1422]">Concurso 3100 • 18ª edição</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:min-w-[380px]">
            <div className="rounded-2xl border border-emerald-900/15 bg-white p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                <Calendar className="h-3.5 w-3.5 text-[#C69B3A]" />
                Data do sorteio
              </p>
              <p className="mt-1 text-xs font-bold text-[#1D2D27]">
                01/01/2027 às 11h — horário de Brasília
              </p>
            </div>

            <div className="rounded-2xl border border-[#C69B3A]/40 bg-white p-3.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#5B1422]">
                <Clock className="h-3.5 w-3.5 text-[#C69B3A]" />
                Prazo deste bolão
              </p>
              <p className="mt-1 text-xs font-bold text-[#2A1419]">
                {formatClosingDate(campaign.closing_at)}
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-900/15 bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                Cota deste bolão
              </p>
              <p className="mt-1 text-sm font-extrabold text-[#064E3B]">
                {formatCentsBRL(campaign.quota_price_cents)}
                {!campaign.price_confirmed && (
                  <span className="ml-1.5 text-[11px] font-normal text-amber-700">(a confirmar)</span>
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-900/15 bg-white p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                Lotérica parceira
              </p>
              <p className="mt-1 text-xs font-bold text-[#1D2D27]">{lotteryDisplayName}</p>
              {campaign.lottery_operator_name && (
                <p className="text-[11px] text-[#5B6B64]">Resp.: {campaign.lottery_operator_name}</p>
              )}
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-emerald-900/10 pt-4 text-xs text-[#4A5A54]">
          <p className="max-w-2xl leading-relaxed">
            Estimativa divulgada pela CAIXA, sujeita à atualização. Eventuais prêmios serão compartilhados conforme os
            resultados das apostas e as cotas de participação.
          </p>
          <a
            href="https://caixanoticias.caixa.gov.br/Paginas/Not%C3%ADcias/2026/11-NOVEMBRO/Premio-da-Mega-da-Virada-2026-deve-ultrapassar-R-1-bilhao.aspx"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline decoration-emerald-800/40 hover:text-emerald-950"
          >
            Fonte oficial CAIXA
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </motion.section>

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

      {/* ABAS PRINCIPAIS: NOVA COTA vs JÁ COMPREI / ENVIAR COMPROVANTE */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-[#E8DEC8] bg-white p-2 shadow-xs sm:grid-cols-2">
        <button
          type="button"
          onClick={() => {
            setActiveTab('new');
            setInstructions(null);
            setLookupResults([]);
          }}
          className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition sm:text-sm ${activeTab === 'new' && !instructions
              ? 'bg-[#064E3B] text-white shadow-sm'
              : 'text-[#4A353A] hover:bg-[#FAF7F2]'
            }`}
        >
          <Plus className="h-4 w-4" />
          Solicitar nova cota
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('lookup');
            setInstructions(null);
          }}
          className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition sm:text-sm ${activeTab === 'lookup'
              ? 'bg-[#5B1422] text-white shadow-sm'
              : 'text-[#5B1422] hover:bg-[#FAF7F2]'
            }`}
        >
          <Upload className="h-4 w-4" />
          Já tenho cota — Enviar comprovante
        </button>
      </div>

      {activeTab === 'lookup' && !instructions && (
        <section className="rounded-3xl border border-[#C69B3A]/50 bg-white p-6 shadow-sm sm:p-8 space-y-5">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-[#5B1422]">
              <Search className="h-5 w-5 text-[#C69B3A]" />
              Buscar minha cota pelo CPF e anexar comprovante
            </h2>
            <p className="mt-1 text-xs text-[#6B5459]">
              Informe o CPF usado no cadastro e os 4 últimos dígitos do seu WhatsApp para localizar sua cota, ver os
              dados do Pix ou anexar o comprovante de pagamento.
            </p>
          </div>

          <form onSubmit={handleLookupByCpf} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#5B454A]">CPF cadastrado *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={lookupCpf}
                  onChange={(e) => setLookupCpf(formatCpfInput(e.target.value))}
                  placeholder="000.000.000-00"
                  className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3.5 py-2.5 text-sm focus:border-[#5B1422] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5B454A]">
                  4 últimos dígitos do WhatsApp *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={lookupWhatsappLast4}
                  onChange={(e) => setLookupWhatsappLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="Ex.: 9876"
                  className="mt-1 w-full rounded-xl border border-[#DDD2BE] px-3.5 py-2.5 text-sm focus:border-[#5B1422] focus:outline-none"
                  required
                />
              </div>
            </div>
            {lookupError && <p className="text-xs font-medium text-red-700">{lookupError}</p>}
            <button
              type="submit"
              disabled={lookupLoading}
              className="rounded-xl bg-[#5B1422] px-6 py-3 text-sm font-bold text-white hover:bg-[#470E1A] disabled:opacity-60"
            >
              {lookupLoading ? 'Buscando suas cotas...' : 'Buscar minha cota'}
            </button>
          </form>

          {lookupResults.length > 1 && (
            <div className="space-y-3 border-t border-[#EFE6D5] pt-4">
              <p className="text-xs font-semibold text-[#5B1422]">
                Encontramos {lookupResults.length} solicitações para seu CPF. Selecione qual deseja abrir:
              </p>
              <div className="space-y-2">
                {lookupResults.map((item) => (
                  <div
                    key={item.referenceCode}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8DEC8] bg-[#FAF7F2] p-4"
                  >
                    <div className="text-xs">
                      <p className="font-mono font-bold text-[#5B1422]">{item.referenceCode}</p>
                      <p className="text-[#4A353A]">
                        {item.quotaQuantity} cota(s) • {formatCentsBRL(item.expectedTotalCents)} •{' '}
                        <strong>{BOLAO_ENTRY_STATUS_LABELS[item.status]}</strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInstructions(item)}
                      className="rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-bold text-white hover:bg-[#043927]"
                    >
                      {item.hasReceipt ? 'Ver status' : 'Anexar comprovante'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* INSTRUÇÕES DE PAGAMENTO VIA PIX E ENVIO DE COMPROVANTE */}
      {instructions ? (
        <section
          id="instrucoes-pagamento"
          className="scroll-mt-6 rounded-3xl border-2 border-[#C69B3A] bg-white p-6 shadow-lg sm:p-8 space-y-6"
        >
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

          {(instructions.status === 'payment_confirmed' || instructions.status === 'receipts_available') && (
            <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-5 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" />
                <div>
                  <p className="text-base font-bold text-emerald-950">
                    Pagamento confirmado pela {lotteryDisplayName}!
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-900 sm:text-sm">
                    Sua participação de <strong>{instructions.quotaQuantity} cota(s)</strong> já foi conferida e
                    confirmada. Não é necessário enviar o comprovante novamente.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {instructions.receiptSignedUrl && (
                  <a
                    href={instructions.receiptSignedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-white px-4 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-100/60"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Ver meu comprovante enviado
                  </a>
                )}
                {instructions.whatsappGroupLink && instructions.whatsappInviteOptIn && (
                  <a
                    href={instructions.whatsappGroupLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Acessar grupo oficial do WhatsApp
                  </a>
                )}
              </div>
            </div>
          )}

          {!instructions.whatsappInviteOptIn && (
            <div className="rounded-2xl border border-emerald-900/15 bg-[#F3FAF6] p-4 space-y-2.5">
              <p className="text-sm font-bold text-[#064E3B]">Acompanhe as informações do bolão pelo WhatsApp</p>
              <p className="text-xs leading-relaxed text-[#254238]">
                O grupo será exclusivo para comunicados da organização sobre os jogos, prazos, recibos e resultados.
                Somente os administradores poderão enviar mensagens.
              </p>
              <button
                type="button"
                disabled={optingInWhatsApp}
                onClick={handleOptInWhatsApp}
                className="rounded-xl bg-[#064E3B] px-4 py-2 text-xs font-bold text-white hover:bg-[#043927] disabled:opacity-60"
              >
                {optingInWhatsApp
                  ? 'Registrando...'
                  : 'Quero receber o convite para o grupo de avisos do bolão'}
              </button>
              <p className="text-[11px] leading-relaxed text-[#5B6B64]">
                Participação opcional. Ao entrar no grupo, seu número de telefone ficará visível aos demais
                integrantes. Não participar do grupo não altera suas cotas nem seu direito a eventuais prêmios.
              </p>
            </div>
          )}

          {(instructions.status === 'awaiting_payment' || instructions.status === 'divergent_payment') &&
            activeTab === 'lookup' && (
              <form
                id="anexar-comprovante-topo"
                onSubmit={handleReceiptUpload}
                className="rounded-2xl border-2 border-[#064E3B]/40 bg-[#F3FAF6] p-5 shadow-sm space-y-4"
              >
                <div>
                  <span className="inline-block rounded-full bg-[#064E3B] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F3DDA2]">
                    Já fez o Pix? Envie aqui
                  </span>
                  <h3 className="mt-2 flex items-center gap-2 text-base font-bold text-[#064E3B]">
                    <Upload className="h-4 w-4" />
                    Anexar comprovante de pagamento
                  </h3>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3A2B2E]">
                    Nome do pagador (opcional — preencha se o Pix foi feito por outra pessoa)
                  </label>
                  <input
                    type="text"
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    placeholder="Nome completo do titular da conta pagadora"
                    className="mt-1 w-full rounded-xl border border-[#DDD2BE] bg-white px-3 py-2 text-sm focus:border-[#064E3B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#3A2B2E]">
                    Arquivo do comprovante (JPG, PNG, WEBP ou PDF — máx. 5 MB)
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                    className="mt-1 block w-full text-sm text-[#3A2B2E] file:mr-3 file:rounded-xl file:border-0 file:bg-[#064E3B] file:px-4 py-2 file:text-xs file:font-semibold file:text-white"
                    required
                  />
                </div>
                {uploadError && <p className="text-xs font-medium text-red-700">{uploadError}</p>}
                <button
                  type="submit"
                  disabled={uploading}
                  className="w-full rounded-xl bg-[#064E3B] px-5 py-3 text-sm font-bold text-white hover:bg-[#043927] disabled:opacity-60 sm:w-auto"
                >
                  {uploading ? 'Enviando comprovante...' : 'Enviar comprovante para conferência'}
                </button>
              </form>
            )}

          {(instructions.status === 'awaiting_payment' || instructions.status === 'divergent_payment') &&
            activeTab !== 'lookup' && (
              <div className="flex flex-col gap-3 rounded-2xl border-2 border-[#5B1422]/30 bg-[#FDF2F4] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#5B1422]" />
                  <div className="text-xs leading-relaxed text-[#4A0F1B] sm:text-sm">
                    <p className="font-bold">Atenção: não esqueça de anexar o comprovante logo abaixo!</p>
                    <p className="mt-0.5">
                      Após fazer o Pix com os dados desta tela, <strong>envie o comprovante no campo logo abaixo</strong>{' '}
                      para que a lotérica possa conferir e confirmar sua cota.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    document.getElementById('anexar-comprovante')?.scrollIntoView({
                      behavior: prefersReducedMotion ? 'auto' : 'smooth',
                      block: 'center',
                    })
                  }
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#5B1422] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#470E1A]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Anexar comprovante
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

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

          {instructions.status !== 'payment_confirmed' && instructions.status !== 'receipts_available' && (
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
          )}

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
          ) : (instructions.status === 'awaiting_payment' || instructions.status === 'divergent_payment') &&
            activeTab !== 'lookup' ? (
            <form
              id="anexar-comprovante"
              onSubmit={handleReceiptUpload}
              className="scroll-mt-6 rounded-2xl border-2 border-[#5B1422]/40 bg-[#FFFDF7] p-5 shadow-sm space-y-4"
            >
              <div>
                <span className="inline-block rounded-full bg-[#5B1422] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#F3DDA2]">
                  Passo 2 • Obrigatório para conferência
                </span>
                <h3 className="mt-2 flex items-center gap-2 text-base font-bold text-[#5B1422]">
                  <Upload className="h-4 w-4" />
                  Vincular comprovante de pagamento Pix
                </h3>
              </div>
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
      ) : activeTab === 'new' ? (
        /* FORMULÁRIO DE PARTICIPAÇÃO */
        <section
          id="formulario-bolao"
          className="scroll-mt-6 rounded-3xl border border-[#E8DEC8] bg-white p-6 shadow-sm sm:p-8"
        >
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

              <div className="mt-2 rounded-2xl border border-emerald-900/15 bg-[#F3FAF6] p-4 space-y-2.5">
                <div>
                  <p className="text-sm font-bold text-[#064E3B]">
                    Acompanhe as informações do bolão pelo WhatsApp
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#254238]">
                    O grupo será exclusivo para comunicados da organização sobre os jogos, prazos, recibos e
                    resultados. Somente os administradores poderão enviar mensagens.
                  </p>
                </div>

                <label className="flex items-start gap-2.5 rounded-xl border border-emerald-800/20 bg-white p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={whatsappInviteOptIn}
                    onChange={(e) => setWhatsappInviteOptIn(e.target.checked)}
                    disabled={!campaign.acceptingEntries}
                    className="mt-0.5 h-4 w-4 accent-[#064E3B]"
                  />
                  <span className="text-xs font-semibold text-[#1D2D27]">
                    Quero receber o convite para o grupo de avisos do bolão após a confirmação do meu pagamento.
                  </span>
                </label>

                <p className="text-[11px] leading-relaxed text-[#5B6B64]">
                  Participação opcional. Ao entrar no grupo, seu número de telefone ficará visível aos demais
                  integrantes. Não participar do grupo não altera suas cotas nem seu direito a eventuais prêmios.
                </p>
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
      ) : null}

      {/* COMO FUNCIONA (5 ETAPAS CURTAS) */}
      <motion.section
        initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: false, amount: 0.15 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="rounded-3xl border border-[#E8DEC8] bg-white p-6 shadow-sm sm:p-8"
      >
        <h2 className="text-lg font-bold text-[#064E3B]">Como funciona</h2>
        <ol className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ['1', 'Escolha a quantidade de cotas e preencha o cadastro.'],
            ['2', 'Faça o Pix diretamente à lotérica.'],
            ['3', 'Envie o comprovante e aguarde a conferência.'],
            ['4', 'Após a confirmação, receba o convite do WhatsApp, conforme sua opção.'],
            ['5', 'Após o encerramento e registro dos jogos, receba os recibos oficiais.'],
          ].map(([step, desc]) => (
            <li key={step} className="rounded-2xl border border-emerald-900/10 bg-[#FAF7F2] p-4">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#064E3B] text-xs font-bold text-[#F3DDA2]">
                {step}
              </span>
              <p className="mt-2 text-xs leading-relaxed text-[#3A2B2E]">{desc}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 rounded-2xl border border-emerald-900/10 bg-[#F3FAF6] p-4 text-xs leading-relaxed text-[#254238]">
          No bolão, os participantes dividem o custo das apostas e compartilham eventuais prêmios proporcionalmente às
          cotas adquiridas. A quantidade de jogos e de dezenas será definida após o encerramento, conforme o total
          efetivamente recebido.
        </p>
      </motion.section>

      {/* REGRAS E AVISO DE PRIVACIDADE */}
      <section className="rounded-3xl border border-[#E8DEC8] bg-white p-6 shadow-sm sm:p-8 space-y-4">
        <h2 className="flex items-center gap-2 text-lg font-bold text-[#5B1422]">
          <FileText className="h-5 w-5 text-[#C69B3A]" />
          Regras de participação e privacidade
        </h2>

        <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-[#4A353A] sm:text-sm">
          <li>A arrecadação encerra em {formatClosingDate(campaign.closing_at)}.</li>
          <li>Os jogos serão definidos após o encerramento, conforme o total efetivamente recebido e confirmado.</li>
          <li>A participação corresponde exclusivamente à quantidade de cotas pagas e confirmadas pela lotérica.</li>
          <li>
            <strong>Mais de uma cota:</strong> todos os participantes concorrem no mesmo conjunto de jogos montados
            com o total arrecadado (adquirir várias cotas <strong>não</strong> significa jogos separados exclusivos).
            Cada cota confirmada corresponde a uma fração igual do bolão: quem adquire 2 cotas recebe 2 frações de
            eventuais prêmios, quem adquire 3 cotas recebe 3 frações (3× o valor de 1 cota), e assim sucessivamente,
            recebendo os recibos oficiais correspondentes à quantidade total de cotas confirmadas.
          </li>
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
          {(Array.isArray(campaign.faq_items) && campaign.faq_items.length > 0
            ? campaign.faq_items
            : DEFAULT_BOLAO_FAQ_ITEMS
          )
            .filter((item) => item && typeof item.question === 'string' && typeof item.answer === 'string')
            .map((item, idx) => (
              <div key={`${item.question}-${idx}`} className="py-3.5 first:pt-0 last:pb-0">
                <p className="text-sm font-semibold text-[#2A1419]">{item.question}</p>
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-[#6B5459]">{item.answer}</p>
              </div>
            ))}
        </div>
      </section>
      {/* MODAL DE CONFIRMAÇÃO APÓS ENVIO DO COMPROVANTE */}
      {showReceiptSuccessModal && instructions && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="bolao-receipt-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-emerald-900/20 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h3 id="bolao-receipt-modal-title" className="text-base font-bold text-[#064E3B]">
                  Comprovante recebido!
                </h3>
                <p className="text-xs font-mono text-[#7A6267]">{instructions.referenceCode}</p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-[#3A2B2E]">
              Sua participação foi registrada e o comprovante foi enviado para <strong>conferência</strong> pela{' '}
              <strong>{lotteryDisplayName}</strong>.
            </p>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs leading-relaxed text-emerald-950">
              Assim que a lotérica confirmar o pagamento da sua cota, enviaremos o{' '}
              <strong>link de participação do grupo no WhatsApp</strong> para você acompanhar maiores informações e os
              detalhes dos jogos.
            </div>

            <button
              type="button"
              onClick={() => setShowReceiptSuccessModal(false)}
              className="w-full rounded-xl bg-[#064E3B] px-4 py-3 text-xs font-bold text-white hover:bg-[#043927]"
            >
              Entendi — ver detalhes da solicitação
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

