'use client';

import React, { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  Settings,
  Users,
  History,
} from 'lucide-react';
import {
  BOLAO_CAMPAIGN_STATUS_LABELS,
  BOLAO_ENTRY_STATUS_LABELS,
  buildWhatsAppInviteUrl,
  DEFAULT_BOLAO_FAQ_ITEMS,
  formatCentsBRL,
  getBolaoSalesState,
  isEntryExpired,
  type BolaoCampaign,
  type BolaoCampaignStatus,
  type BolaoEntryStatus,
  type BolaoEntrySummary,
} from '@/lib/bolao/bolao-domain';
import {
  exportAdminBolaoFullCpfMapAction,
  getAdminBolaoOverviewAction,
  getAdminBolaoReceiptSignedUrlAction,
  markWhatsAppInviteSentAction,
  reviewAdminBolaoEntryAction,
  saveAdminBolaoCampaignAction,
  uploadAdminBolaoLotteryLogoAction,
  uploadAdminBolaoReceiptAction,
  uploadAdminBolaoShareImageAction,
  type AdminBolaoOverviewDTO,
} from '@/lib/bolao/bolao-service';
import { BolaoEndedDialog } from '@/app/bolao-da-virada/bolao-ended-dialog';
import { BolaoPoolsConfig, BolaoPoolsPanel, BolaoTransferDialog } from './bolao-pools-panel';

interface Props {
  initialData: AdminBolaoOverviewDTO;
}

/** Converte ISO UTC do banco para YYYY-MM-DDTHH:mm no horário da Bahia/Brasília (UTC-3). */
function isoToBahiaDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const bahiaMs = d.getTime() - 3 * 60 * 60 * 1000;
  return new Date(bahiaMs).toISOString().slice(0, 16);
}

/** Converte YYYY-MM-DDTHH:mm (horário da Bahia/Brasília, UTC-3) para ISO com offset explícito. */
function bahiaDatetimeLocalToIso(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const normalized = trimmed.length === 16 ? `${trimmed}:00-03:00` : `${trimmed}-03:00`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function BolaoAdminClient({ initialData }: Props) {
  const [data, setData] = useState<AdminBolaoOverviewDTO>(initialData);
  const [activeTab, setActiveTab] = useState<'entries' | 'config' | 'audit'>('entries');
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [previewEnded, setPreviewEnded] = useState(false);

  // Mantém a preferência de som entre visitas
  useEffect(() => {
    try {
      if (localStorage.getItem('bolao-admin:som') === '1') setSoundEnabled(true);
    } catch {
      // Sem armazenamento, o alerta começa desativado
    }
  }, []);
  const prevCountsRef = useRef({
    totalEntries: initialData.indicators.totalEntries,
    awaitingReviewCount: initialData.indicators.awaitingReviewCount,
  });

  function playNotificationChime() {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      // Chime suave de 2 notas (Dó5 -> Sol5)
      [523.25, 783.99].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.14);
        gain.gain.setValueAtTime(0.0001, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.22, now + i * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.35);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.38);
      });
    } catch {
      // Ignora silenciosamente se o navegador bloquear áudio
    }
  }

  // Filtros
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [poolFilter, setPoolFilter] = useState('all');
  const [transferEntry, setTransferEntry] = useState<BolaoEntrySummary | null>(null);
  const poolName = (id: string) => data.pools.find((p) => p.id === id)?.name ?? '—';
  const allocationText = (entry: BolaoEntrySummary) =>
    entry.allocations.map((a) => `${a.quotas} no ${poolName(a.pool_id)}`).join(' + ');

  useEffect(() => {
    if (!soundEnabled) return;
    const interval = setInterval(async () => {
      const res = await getAdminBolaoOverviewAction({
        search,
        status: statusFilter,
        dateFrom,
        dateTo,
        poolId: poolFilter,
      });
      if (res.success && res.data) {
        const prev = prevCountsRef.current;
        const nextTotal = res.data.indicators.totalEntries;
        const nextReview = res.data.indicators.awaitingReviewCount;
        if (nextTotal > prev.totalEntries || nextReview > prev.awaitingReviewCount) {
          playNotificationChime();
          setFeedback({
            type: 'success',
            text: 'Nova venda de cota ou comprovante recebido! Listagem atualizada.',
          });
        }
        prevCountsRef.current = { totalEntries: nextTotal, awaitingReviewCount: nextReview };
        setData(res.data);
      }
    }, 30_000);
    return () => clearInterval(interval);
  }, [soundEnabled, search, statusFilter, dateFrom, dateTo, poolFilter]);

  // Modal de conferência
  const [selectedEntry, setSelectedEntry] = useState<BolaoEntrySummary | null>(null);
  const [reviewStatus, setReviewStatus] = useState<BolaoEntryStatus>('payment_confirmed');
  const [receivedReais, setReceivedReais] = useState('');
  const [creditAt, setCreditAt] = useState('');
  const [bankTxId, setBankTxId] = useState('');
  const [reviewerName, setReviewerName] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [reviewReceiptUrl, setReviewReceiptUrl] = useState<string | null>(null);
  const [reviewReceiptLoading, setReviewReceiptLoading] = useState(false);
  const [uploadingAdminReceipt, setUploadingAdminReceipt] = useState(false);

  async function handleAdminReceiptUpload(file: File | null) {
    if (!file || !selectedEntry) return;
    setFeedback(null);
    setUploadingAdminReceipt(true);
    try {
      const fd = new FormData();
      fd.set('entryId', selectedEntry.id);
      fd.set('receipt', file);
      const res = await uploadAdminBolaoReceiptAction(fd);
      if (!res.success) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao anexar comprovante.' });
        return;
      }
      setSelectedEntry({ ...selectedEntry, has_receipt: true });
      if (res.signedUrl) setReviewReceiptUrl(res.signedUrl);
      setFeedback({ type: 'success', text: 'Comprovante anexado com sucesso.' });
      refreshData();
    } finally {
      setUploadingAdminReceipt(false);
    }
  }

  // Form da campanha (inicializa FAQ com as perguntas padrão editáveis se ainda não houver FAQ salvo)
  const [campaignForm, setCampaignForm] = useState<BolaoCampaign>(() => ({
    ...initialData.campaign,
    faq_items:
      initialData.campaign.faq_items && initialData.campaign.faq_items.length > 0
        ? initialData.campaign.faq_items
        : DEFAULT_BOLAO_FAQ_ITEMS,
  }));
  const [quotaPriceReais, setQuotaPriceReais] = useState((initialData.campaign.quota_price_cents / 100).toFixed(2));
  const [closingAtLocal, setClosingAtLocal] = useState(() => isoToBahiaDatetimeLocal(initialData.campaign.closing_at));
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingShareImage, setUploadingShareImage] = useState(false);

  async function handleShareImageUpload(file: File | null) {
    if (!file) return;
    setFeedback(null);
    setUploadingShareImage(true);
    try {
      const fd = new FormData();
      fd.set('shareImage', file);
      const res = await uploadAdminBolaoShareImageAction(fd);
      if (!res.success || !res.url) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao enviar imagem do card.' });
        return;
      }
      setCampaignForm((prev) => ({ ...prev, share_image_url: res.url! }));
      setFeedback({ type: 'success', text: 'Card de compartilhamento (WhatsApp) enviado com sucesso.' });
      refreshData();
    } finally {
      setUploadingShareImage(false);
    }
  }

  async function handleLogoUpload(file: File | null) {
    if (!file) return;
    setFeedback(null);
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.set('logo', file);
      const res = await uploadAdminBolaoLotteryLogoAction(fd);
      if (!res.success || !res.url) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao enviar logomarca.' });
        return;
      }
      setCampaignForm((prev) => ({ ...prev, lottery_logo_url: res.url! }));
      setFeedback({ type: 'success', text: 'Logomarca da lotérica enviada com sucesso.' });
      refreshData();
    } finally {
      setUploadingLogo(false);
    }
  }

  function refreshData(nextFilters?: {
    search?: string;
    status?: string;
    dateFrom?: string;
    dateTo?: string;
    poolId?: string;
  }) {
    startTransition(async () => {
      const res = await getAdminBolaoOverviewAction(
        nextFilters ?? { search, status: statusFilter, dateFrom, dateTo, poolId: poolFilter },
      );
      if (res.success && res.data) {
        setData(res.data);
        setCampaignForm({
          ...res.data.campaign,
          faq_items:
            res.data.campaign.faq_items && res.data.campaign.faq_items.length > 0
              ? res.data.campaign.faq_items
              : DEFAULT_BOLAO_FAQ_ITEMS,
        });
        setQuotaPriceReais((res.data.campaign.quota_price_cents / 100).toFixed(2));
        setClosingAtLocal(isoToBahiaDatetimeLocal(res.data.campaign.closing_at));
      }
    });
  }

  function openReview(entry: BolaoEntrySummary) {
    setSelectedEntry(entry);
    setReviewStatus(entry.status === 'under_review' ? 'payment_confirmed' : entry.status);
    const defaultCents = entry.received_amount_cents ?? entry.expected_total_cents;
    setReceivedReais((defaultCents / 100).toFixed(2));
    setCreditAt(entry.payment_credit_at ? entry.payment_credit_at.slice(0, 16) : '');
    setBankTxId(entry.bank_transaction_id || '');
    setReviewerName(entry.reviewed_by_name || '');
    setInternalNotes(entry.internal_notes || '');
    setReviewReceiptUrl(null);
    if (entry.has_receipt) {
      setReviewReceiptLoading(true);
      void getAdminBolaoReceiptSignedUrlAction(entry.id).then((res) => {
        if (res.success && res.url) {
          setReviewReceiptUrl(res.url);
        }
        setReviewReceiptLoading(false);
      });
    } else {
      setReviewReceiptLoading(false);
    }
  }

  async function handleSaveReview(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedEntry) return;
    setFeedback(null);

    const parsedReais = Number(receivedReais.replace(',', '.'));
    const receivedAmountCents = Number.isFinite(parsedReais) ? Math.round(parsedReais * 100) : null;

    const res = await reviewAdminBolaoEntryAction({
      entryId: selectedEntry.id,
      status: reviewStatus,
      receivedAmountCents,
      paymentCreditAt: creditAt ? new Date(creditAt).toISOString() : null,
      bankTransactionId: bankTxId || null,
      reviewedByName: reviewerName || null,
      internalNotes: internalNotes || null,
    });

    if (!res.success) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao salvar conferência.' });
      return;
    }

    setSelectedEntry(null);
    setFeedback({ type: 'success', text: 'Conferência registrada com sucesso.' });
    refreshData();
  }

  async function handleViewReceipt(entryId: string) {
    setFeedback(null);
    const res = await getAdminBolaoReceiptSignedUrlAction(entryId);
    if (!res.success || !res.url) {
      setFeedback({ type: 'error', text: res.error || 'Não foi possível abrir o comprovante.' });
      return;
    }
    window.open(res.url, '_blank', 'noopener,noreferrer');
  }

  async function handleMarkInviteSent(entryId: string) {
    setFeedback(null);
    const res = await markWhatsAppInviteSentAction(entryId);
    if (!res.success) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao marcar convite.' });
      return;
    }
    setFeedback({ type: 'success', text: 'Convite de WhatsApp marcado como enviado.' });
    refreshData();
  }

  async function handleSaveCampaign(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const parsedPrice = Number(quotaPriceReais.replace(',', '.'));
    const quotaPriceCents = Number.isFinite(parsedPrice) ? Math.round(parsedPrice * 100) : campaignForm.quota_price_cents;

    const res = await saveAdminBolaoCampaignAction({
      ...campaignForm,
      quota_price_cents: quotaPriceCents,
      closing_at: bahiaDatetimeLocalToIso(closingAtLocal),
      timezone: 'America/Bahia',
    });

    if (!res.success) {
      setFeedback({ type: 'error', text: res.error || 'Erro ao salvar campanha.' });
      return;
    }

    setFeedback({ type: 'success', text: 'Configurações do bolão salvas com sucesso.' });
    refreshData();
  }

  async function handleExportExcel() {
    const cpfRes = await exportAdminBolaoFullCpfMapAction(data.campaign.id);
    if (!cpfRes.success || !cpfRes.cpfByEntryId) {
      setFeedback({ type: 'error', text: cpfRes.error || 'Não foi possível carregar os CPFs para exportação.' });
      return;
    }
    const cpfMap = cpfRes.cpfByEntryId;

    const rows = data.entries.map((entry) => ({
      Identificador: entry.reference_code,
      'Data Cadastro': new Date(entry.created_at).toLocaleString('pt-BR'),
      Nome: entry.full_name,
      CPF: cpfMap[entry.id] || entry.cpf_masked,
      'E-mail': entry.email,
      WhatsApp: entry.whatsapp_digits,
      Cotas: entry.quota_quantity,
      'Bolão': allocationText(entry),
      'Valor Esperado (R$)': Number((entry.expected_total_cents / 100).toFixed(2)),
      'Valor Recebido (R$)':
        entry.received_amount_cents != null ? Number((entry.received_amount_cents / 100).toFixed(2)) : '',
      Status: BOLAO_ENTRY_STATUS_LABELS[entry.status],
      'Comprovante Anexado': entry.has_receipt ? 'Sim' : 'Não',
      Pagador: entry.payer_name || '',
      'ID Transação Bancária': entry.bank_transaction_id || '',
      'Responsável Conferência': entry.reviewed_by_name || '',
      'Data Confirmação': entry.confirmed_at ? new Date(entry.confirmed_at).toLocaleString('pt-BR') : '',
      'Fora do Prazo': entry.is_late_payment ? 'Sim' : 'Não',
      'Optou Grupo WhatsApp': entry.whatsapp_invite_opt_in ? 'Sim' : 'Não',
      'Convite WhatsApp Enviado': entry.whatsapp_invite_sent_at
        ? new Date(entry.whatsapp_invite_sent_at).toLocaleString('pt-BR')
        : 'Não',
      'Observações Internas': entry.internal_notes || '',
    }));

    const summaryRows = [
      { Indicador: 'Campanha', Valor: data.campaign.name },
      { Indicador: 'Cotas solicitadas', Valor: data.indicators.requestedQuotas },
      { Indicador: 'Cotas confirmadas', Valor: data.indicators.confirmedQuotas },
      { Indicador: 'Valor esperado (R$)', Valor: Number((data.indicators.expectedTotalCents / 100).toFixed(2)) },
      {
        Indicador: 'Valor efetivamente confirmado (R$)',
        Valor: Number((data.indicators.confirmedTotalCents / 100).toFixed(2)),
      },
      { Indicador: 'Solicitações aguardando conferência', Valor: data.indicators.awaitingReviewCount },
      { Indicador: 'Exportado em', Valor: new Date().toLocaleString('pt-BR') },
    ];

    const wb = XLSX.utils.book_new();
    const wsEntries = XLSX.utils.json_to_sheet(rows);
    const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
    XLSX.utils.book_append_sheet(wb, wsEntries, 'Participacoes');
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumo');
    if (data.pools.length > 0) {
      // Uma linha por bolão de cada compra, sem repetir o valor total da compra
      const allocationRows = data.entries.flatMap((entry) =>
        entry.allocations.map((a) => ({
          'Bolão': poolName(a.pool_id),
          Identificador: entry.reference_code,
          Nome: entry.full_name,
          CPF: cpfMap[entry.id] || entry.cpf_masked,
          Cotas: a.quotas,
          'Valor das cotas (R$)': Number(((a.quotas * entry.unit_price_cents) / 100).toFixed(2)),
          Status: BOLAO_ENTRY_STATUS_LABELS[entry.status],
        })),
      );
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(allocationRows), 'Por bolao');
    }

    const dateTag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `bolao-conferencia-${dateTag}.xlsx`);
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#5B1422]">Bolão Conexão entre Irmãos — Mega da Virada</h1>
          <p className="text-xs text-stone-600">
            Estado atual:{' '}
            <strong className="uppercase text-[#5B1422]">
              {BOLAO_CAMPAIGN_STATUS_LABELS[data.campaign.status]}
            </strong>
            {' • '}Vendas:{' '}
            <strong className="text-[#5B1422]">
              {{ open: 'abertas', paused: 'pausadas', ended: 'encerradas' }[getBolaoSalesState(data.campaign)]}
            </strong>
            {data.campaign.closing_at &&
              ` • Prazo: ${new Date(data.campaign.closing_at).toLocaleString('pt-BR', { timeZone: 'America/Bahia' })} (Bahia)`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              try {
                localStorage.setItem('bolao-admin:som', next ? '1' : '0');
              } catch {
                // Preferência vale apenas nesta visita
              }
              if (next) {
                playNotificationChime();
                setFeedback({
                  type: 'success',
                  text: 'Alerta sonoro ativado! O painel verificará novas vendas/comprovantes a cada 30 segundos.',
                });
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              soundEnabled
                ? 'border-amber-400 bg-amber-50 text-amber-900'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
            }`}
          >
            {soundEnabled ? <Bell className="h-3.5 w-3.5 text-amber-600" /> : <BellOff className="h-3.5 w-3.5" />}
            {soundEnabled ? 'Alerta sonoro: Ativo' : 'Ativar alerta sonoro'}
          </button>
          <button
            type="button"
            onClick={() => setPreviewEnded(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <Eye className="h-3.5 w-3.5" />
            Prévia do encerramento
          </button>
          <BolaoEndedDialog
            open={previewEnded}
            onClose={() => setPreviewEnded(false)}
            onConsult={() => setPreviewEnded(false)}
          />
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar Excel (.xlsx)
          </button>
          <Link
            href="/bolao-da-virada"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Ver página pública
          </Link>
          <button
            type="button"
            onClick={() => refreshData()}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B1422] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#470E1A]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* INDICADORES SEPARADOS */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-[11px] font-medium text-stone-500">Cotas solicitadas</p>
          <p className="mt-1 text-2xl font-bold text-stone-900">{data.indicators.requestedQuotas}</p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          <p className="text-[11px] font-medium text-emerald-800">Cotas confirmadas</p>
          <p className="mt-1 text-2xl font-bold text-emerald-900">{data.indicators.confirmedQuotas}</p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-[11px] font-medium text-stone-500">Valor esperado</p>
          <p className="mt-1 text-xl font-bold text-stone-900">
            {formatCentsBRL(data.indicators.expectedTotalCents)}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
          <p className="text-[11px] font-medium text-emerald-800">Valor efetivamente confirmado</p>
          <p className="mt-1 text-xl font-bold text-emerald-900">
            {formatCentsBRL(data.indicators.confirmedTotalCents)}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 col-span-2 lg:col-span-1">
          <p className="text-[11px] font-medium text-amber-800">Aguardando conferência</p>
          <p className="mt-1 text-2xl font-bold text-amber-900">{data.indicators.awaitingReviewCount}</p>
        </div>
      </div>

      <BolaoPoolsPanel pools={data.pools} />

      {transferEntry && (
        <BolaoTransferDialog
          entry={transferEntry}
          pools={data.pools}
          onClose={() => setTransferEntry(null)}
          onDone={() => {
            setTransferEntry(null);
            setFeedback({ type: 'success', text: 'Cotas transferidas. Ajuste os grupos de WhatsApp, se necessário.' });
            refreshData();
          }}
        />
      )}

      {/* ABAS */}
      <div className="flex gap-2 border-b border-stone-200">
        {[
          { id: 'entries', label: 'Participações e Conferência', icon: Users },
          { id: 'config', label: 'Configuração da Campanha', icon: Settings },
          { id: 'audit', label: 'Auditoria', icon: History },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id as 'entries' | 'config' | 'audit')}
            className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition ${
              activeTab === id
                ? 'border-[#5B1422] text-[#5B1422]'
                : 'border-transparent text-stone-500 hover:text-stone-800'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* ABA 1: PARTICIPAÇÕES */}
      {activeTab === 'entries' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-7">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, código ou e-mail"
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs sm:col-span-2"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
            >
              <option value="all">Todos os status</option>
              {Object.entries(BOLAO_ENTRY_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Bolão"
              value={poolFilter}
              onChange={(e) => setPoolFilter(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
            >
              <option value="all">Todos os bolões</option>
              {data.pools.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Data inicial"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
            <input
              type="date"
              aria-label="Data final"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={() => refreshData({ search, status: statusFilter, dateFrom, dateTo, poolId: poolFilter })}
              className="rounded-xl bg-[#5B1422] px-4 py-2 text-xs font-semibold text-white hover:bg-[#470E1A]"
            >
              Filtrar
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
            <table className="min-w-full divide-y divide-stone-200 text-left text-xs">
              <thead className="bg-stone-50 text-[11px] uppercase text-stone-600">
                <tr>
                  <th className="px-3 py-3">Identificador</th>
                  <th className="px-3 py-3">Participante</th>
                  <th className="px-3 py-3">CPF</th>
                  <th className="px-3 py-3">Cotas / Esperado</th>
                  <th className="px-3 py-3">Recebido</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Comprovante</th>
                  <th className="px-3 py-3">WhatsApp</th>
                  <th className="px-3 py-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.entries.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-stone-500">
                      Nenhuma solicitação encontrada para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  data.entries.map((entry) => {
                    const waUrl = buildWhatsAppInviteUrl(
                      entry,
                      data.campaign.whatsapp_group_link,
                      entry.allocations.map((a) => {
                        const pool = data.pools.find((p) => p.id === a.pool_id);
                        return {
                          name: pool?.name ?? '',
                          quotas: a.quotas,
                          link:
                            pool?.whatsapp_group_link ||
                            (pool?.number === 1 ? data.campaign.whatsapp_group_link : null),
                        };
                      }),
                    );
                    return (
                      <tr key={entry.id} className="hover:bg-stone-50/70">
                        <td className="px-3 py-3 font-mono font-semibold text-[#5B1422]">
                          {entry.reference_code}
                          <div className="text-[10px] font-normal text-stone-400">
                            {new Date(entry.created_at).toLocaleString('pt-BR')}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-stone-900">{entry.full_name}</div>
                          <div className="text-[11px] text-stone-500">{entry.email}</div>
                          <div className="text-[11px] text-stone-500">{entry.whatsapp_digits}</div>
                        </td>
                        <td className="px-3 py-3 font-mono">{entry.cpf_masked}</td>
                        <td className="px-3 py-3">
                          <div className="font-semibold">{entry.quota_quantity} cota(s)</div>
                          <div className="text-stone-600">{formatCentsBRL(entry.expected_total_cents)}</div>
                          {entry.allocations.length > 0 && (
                            <div className="text-[11px] font-semibold text-emerald-800">{allocationText(entry)}</div>
                          )}
                          {isEntryExpired(entry) && (
                            <div className="text-[10px] font-semibold text-amber-700">Pix expirado</div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {entry.received_amount_cents != null
                            ? formatCentsBRL(entry.received_amount_cents)
                            : '—'}
                          {entry.is_late_payment && (
                            <div className="text-[10px] font-semibold text-amber-700">Fora do prazo</div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <span className="inline-block rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-800">
                            {BOLAO_ENTRY_STATUS_LABELS[entry.status]}
                          </span>
                          {entry.reviewed_by_name && (
                            <div className="mt-0.5 text-[10px] text-stone-400">
                              Por: {entry.reviewed_by_name}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {entry.has_receipt ? (
                            <button
                              type="button"
                              onClick={() => handleViewReceipt(entry.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-semibold text-[#5B1422] hover:bg-stone-50"
                            >
                              <Eye className="h-3 w-3" />
                              Abrir
                            </button>
                          ) : (
                            <span className="text-stone-400">Não enviado</span>
                          )}
                        </td>
                        <td className="px-3 py-3 space-y-1">
                          {!entry.whatsapp_invite_opt_in ? (
                            <span className="text-stone-400">Não optou</span>
                          ) : entry.whatsapp_invite_sent_at ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Enviado
                            </span>
                          ) : waUrl ? (
                            <div className="flex flex-col gap-1">
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <MessageCircle className="h-3 w-3" />
                                Abrir WhatsApp
                              </a>
                              <button
                                type="button"
                                onClick={() => handleMarkInviteSent(entry.id)}
                                className="rounded-lg border border-emerald-300 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-50"
                              >
                                Marcar enviado
                              </button>
                            </div>
                          ) : (
                            <span className="text-stone-400">Aguardando confirmação</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => openReview(entry)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#5B1422] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#470E1A]"
                          >
                            <FileCheck2 className="h-3.5 w-3.5" />
                            Conferir
                          </button>
                          {entry.allocations.length > 0 && data.pools.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setTransferEntry(entry)}
                              className="mt-1 block rounded-lg border border-[#5B1422] px-3 py-1 text-[11px] font-semibold text-[#5B1422]"
                            >
                              Transferir
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 2: CONFIGURAÇÃO DA CAMPANHA */}
      {activeTab === 'config' && (
        <>
        <BolaoPoolsConfig
          pools={data.pools}
          campaignGroupLink={data.campaign.whatsapp_group_link}
          onSaved={(text) => {
            setFeedback({ type: 'success', text });
            refreshData();
          }}
          onError={(text) => setFeedback({ type: 'error', text })}
        />
        <form onSubmit={handleSaveCampaign} className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6">
          {data.missingToOpen.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4" />
                Pendências obrigatórias para abrir as inscrições:
              </p>
              <ul className="mt-2 list-disc space-y-0.5 pl-5">
                {data.missingToOpen.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-stone-700">Nome da campanha</label>
              <input
                type="text"
                value={campaignForm.name}
                onChange={(e) => setCampaignForm({ ...campaignForm, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700">Estado da campanha</label>
              <select
                value={campaignForm.status}
                onChange={(e) =>
                  setCampaignForm({ ...campaignForm, status: e.target.value as BolaoCampaignStatus })
                }
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              >
                {Object.entries(BOLAO_CAMPAIGN_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-stone-700">
                Valor unitário da cota (R$)
                {data.hasEntries && <Lock className="h-3.5 w-3.5 text-amber-700" />}
              </label>
              <input
                type="text"
                value={quotaPriceReais}
                onChange={(e) => setQuotaPriceReais(e.target.value)}
                disabled={data.hasEntries}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs disabled:bg-stone-100"
              />
              {data.hasEntries && (
                <p className="mt-1 text-[11px] text-amber-800">
                  Preço bloqueado porque já existem solicitações registradas.
                </p>
              )}
            </div>

            <div className="flex items-end">
              <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={campaignForm.price_confirmed}
                  onChange={(e) => setCampaignForm({ ...campaignForm, price_confirmed: e.target.checked })}
                  className="h-4 w-4 accent-[#5B1422]"
                />
                Valor unitário confirmado para abertura
              </label>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700">
                Data e horário de encerramento (Horário de Brasília / Bahia — UTC-3)
              </label>
              <input
                type="datetime-local"
                value={closingAtLocal}
                onChange={(e) => setClosingAtLocal(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs sm:max-w-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700">
                Prazo individual para pagar o Pix (minutos — em branco, vale só o encerramento geral)
              </label>
              <input
                type="number"
                min={5}
                value={campaignForm.pix_expiration_minutes ?? ''}
                onChange={(e) =>
                  setCampaignForm({
                    ...campaignForm,
                    pix_expiration_minutes: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs sm:max-w-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700">Nome da casa lotérica parceira</label>
              <input
                type="text"
                value={campaignForm.lottery_name || ''}
                onChange={(e) => setCampaignForm({ ...campaignForm, lottery_name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700">
                Logomarca da casa lotérica (PNG, JPG, WEBP ou SVG — máx. 2 MB)
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                {campaignForm.lottery_logo_url && (
                  <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={campaignForm.lottery_logo_url}
                      alt="Prévia da logomarca da lotérica"
                      className="h-10 w-auto max-w-[120px] object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => setCampaignForm({ ...campaignForm, lottery_logo_url: null })}
                      className="text-[11px] font-semibold text-red-700 hover:underline px-1"
                    >
                      Remover
                    </button>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  disabled={uploadingLogo}
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    void handleLogoUpload(file);
                    e.target.value = '';
                  }}
                  className="block text-xs text-stone-600 file:mr-3 file:rounded-xl file:border-0 file:bg-[#5B1422] file:px-3.5 py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#470E1A]"
                />
                {uploadingLogo && <span className="text-[11px] text-stone-500">Enviando...</span>}
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700">
                Card de compartilhamento no WhatsApp / Redes Sociais (PNG, JPG ou WEBP — ideal 1200×630px, máx. 4 MB)
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                {campaignForm.share_image_url && (
                  <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50 p-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={campaignForm.share_image_url}
                      alt="Prévia do card de compartilhamento"
                      className="h-14 w-auto max-w-[200px] rounded object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setCampaignForm({ ...campaignForm, share_image_url: null })}
                      className="px-1 text-[11px] font-semibold text-red-700 hover:underline"
                    >
                      Remover
                    </button>
                  </div>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={uploadingShareImage}
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    void handleShareImageUpload(file);
                    e.target.value = '';
                  }}
                  className="block text-xs text-stone-600 file:mr-3 file:rounded-xl file:border-0 file:bg-[#5B1422] file:px-3.5 py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-[#470E1A]"
                />
                {uploadingShareImage && <span className="text-[11px] text-stone-500">Enviando...</span>}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700">Responsável operacional da lotérica</label>
              <input
                type="text"
                value={campaignForm.lottery_operator_name || ''}
                onChange={(e) => setCampaignForm({ ...campaignForm, lottery_operator_name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700">Chave Pix da lotérica</label>
              <input
                type="text"
                value={campaignForm.pix_key || ''}
                onChange={(e) => setCampaignForm({ ...campaignForm, pix_key: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700">Nome empresarial do favorecido</label>
              <input
                type="text"
                value={campaignForm.pix_beneficiary_name || ''}
                onChange={(e) => setCampaignForm({ ...campaignForm, pix_beneficiary_name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700">Banco (opcional)</label>
              <input
                type="text"
                value={campaignForm.pix_bank_name || ''}
                onChange={(e) => setCampaignForm({ ...campaignForm, pix_bank_name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700">Contato de atendimento</label>
              <input
                type="text"
                value={campaignForm.support_contact || ''}
                onChange={(e) => setCampaignForm({ ...campaignForm, support_contact: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>

            {data.pools.length === 0 && (
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-700">Link do grupo de WhatsApp</label>
              <input
                type="url"
                value={campaignForm.whatsapp_group_link || ''}
                onChange={(e) => setCampaignForm({ ...campaignForm, whatsapp_group_link: e.target.value })}
                placeholder="https://chat.whatsapp.com/..."
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
            </div>
            )}
          </div>

          <div className="space-y-3 border-t border-stone-200 pt-4">
            <h3 className="text-sm font-bold text-[#5B1422]">
              Regras e textos informativos (deixe em branco qualquer item que não desejar exibir)
            </h3>
            {(
              [
                ['rules_assembly_and_registration', 'Critério de montagem e registro dos jogos'],
                ['rules_quota_equivalence', 'Equivalência entre cotas adquiridas e recibos oficiais (inclusive vários bolões)'],
                ['rules_unused_balance', 'Destinação ou devolução de saldo não utilizado'],
                ['rules_late_payments', 'Pagamentos recebidos fora do prazo'],
                ['rules_campaign_cancellation', 'Cancelamento da campanha'],
                ['rules_receipt_delivery', 'Entrega dos recibos oficiais'],
                ['rules_original_custody', 'Eventual guarda dos originais pela lotérica mediante autorização expressa'],
                ['privacy_notice', 'Aviso de privacidade (incluindo prazo de retenção dos dados)'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <label className="block text-xs font-semibold text-stone-700">{label}</label>
                <textarea
                  rows={2}
                  value={campaignForm[field] || ''}
                  onChange={(e) => setCampaignForm({ ...campaignForm, [field]: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-stone-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#5B1422]">Perguntas frequentes (FAQ) — editáveis</h3>
              <button
                type="button"
                onClick={() =>
                  setCampaignForm({
                    ...campaignForm,
                    faq_items: [...(campaignForm.faq_items || []), { question: '', answer: '' }],
                  })
                }
                className="rounded-lg border border-[#5B1422] px-3 py-1 text-xs font-semibold text-[#5B1422] hover:bg-[#5B1422]/5"
              >
                + Adicionar pergunta
              </button>
            </div>
            {(campaignForm.faq_items || []).length === 0 ? (
              <p className="text-xs text-stone-500">
                Nenhuma pergunta configurada. Clique em &ldquo;+ Adicionar pergunta&rdquo; para incluir itens no FAQ.
              </p>
            ) : (
              <div className="space-y-3">
                {(campaignForm.faq_items || []).map((item, index) => (
                  <div key={index} className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-600">Pergunta #{index + 1}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setCampaignForm({
                            ...campaignForm,
                            faq_items: (campaignForm.faq_items || []).filter((_, i) => i !== index),
                          })
                        }
                        className="text-[11px] font-semibold text-red-700 hover:underline"
                      >
                        Remover
                      </button>
                    </div>
                    <input
                      type="text"
                      value={item.question}
                      onChange={(e) => {
                        const next = [...(campaignForm.faq_items || [])];
                        next[index] = { ...item, question: e.target.value };
                        setCampaignForm({ ...campaignForm, faq_items: next });
                      }}
                      placeholder="Digite a pergunta"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <textarea
                      rows={2}
                      value={item.answer}
                      onChange={(e) => {
                        const next = [...(campaignForm.faq_items || [])];
                        next[index] = { ...item, answer: e.target.value };
                        setCampaignForm({ ...campaignForm, faq_items: next });
                      }}
                      placeholder="Digite a resposta"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#5B1422] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#470E1A]"
          >
            <Save className="h-4 w-4" />
            Salvar configurações da campanha
          </button>
        </form>
        </>
      )}

      {/* ABA 3: AUDITORIA */}
      {activeTab === 'audit' && (
        <div className="rounded-2xl border border-stone-200 bg-white p-5">
          <h2 className="text-sm font-bold text-[#5B1422]">Histórico de auditoria</h2>
          <div className="mt-3 divide-y divide-stone-100 text-xs">
            {data.auditLogs.length === 0 ? (
              <p className="py-4 text-stone-500">Nenhum evento de auditoria registrado.</p>
            ) : (
              data.auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <span className="font-mono font-semibold text-[#5B1422]">{log.action}</span>
                    {log.reason && <p className="text-stone-600">{log.reason}</p>}
                  </div>
                  <div className="text-right text-[11px] text-stone-400">
                    <div>{log.actor_email || 'admin'}</div>
                    <div>{new Date(log.created_at).toLocaleString('pt-BR')}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* MODAL DE CONFERÊNCIA */}
      {selectedEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveReview}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#5B1422]">
                Conferência — {selectedEntry.reference_code}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="text-xs font-semibold text-stone-500 hover:text-stone-800"
              >
                Fechar
              </button>
            </div>

            <div className="rounded-xl bg-stone-50 p-3 text-xs text-stone-700 space-y-1">
              <p>
                <strong>{selectedEntry.full_name}</strong> ({selectedEntry.cpf_masked})
              </p>
              <p>
                Esperado: <strong>{formatCentsBRL(selectedEntry.expected_total_cents)}</strong> (
                {selectedEntry.quota_quantity} cota(s))
              </p>
              {selectedEntry.payer_name && <p>Pagador informado: {selectedEntry.payer_name}</p>}
            </div>

            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-800">
                  {selectedEntry.has_receipt ? 'Comprovante anexado' : 'Nenhum comprovante anexado ainda'}
                </span>
                {reviewReceiptUrl && (
                  <a
                    href={reviewReceiptUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-[#5B1422] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#470E1A]"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Abrir em nova aba
                  </a>
                )}
              </div>

              {selectedEntry.has_receipt && (
                reviewReceiptLoading ? (
                  <p className="text-xs text-stone-500">Carregando comprovante...</p>
                ) : reviewReceiptUrl ? (
                  reviewReceiptUrl.toLowerCase().includes('.pdf') ? (
                    <p className="text-xs text-stone-700">
                      Arquivo PDF pronto — clique em <strong>Abrir em nova aba</strong> acima para visualizar.
                    </p>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={reviewReceiptUrl}
                      alt="Comprovante enviado"
                      className="max-h-56 w-full rounded-lg border border-stone-200 bg-white object-contain"
                    />
                  )
                ) : null
              )}

              <div className="pt-1">
                <label className="block text-[11px] font-semibold text-stone-600">
                  {selectedEntry.has_receipt ? 'Substituir comprovante pelo admin:' : 'Anexar comprovante pelo admin (JPG, PNG, WEBP ou PDF):'}
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  disabled={uploadingAdminReceipt}
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    void handleAdminReceiptUpload(file);
                    e.target.value = '';
                  }}
                  className="mt-1 block w-full text-xs text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#5B1422] file:px-3 py-1.5 file:text-[11px] file:font-semibold file:text-white hover:file:bg-[#470E1A]"
                />
                {uploadingAdminReceipt && <p className="mt-1 text-[11px] text-stone-500">Enviando comprovante...</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-stone-700">Novo status</label>
                <select
                  value={reviewStatus}
                  onChange={(e) => setReviewStatus(e.target.value as BolaoEntryStatus)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                >
                  {Object.entries(BOLAO_ENTRY_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700">Valor efetivamente recebido (R$)</label>
                <input
                  type="text"
                  value={receivedReais}
                  onChange={(e) => setReceivedReais(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700">Data/hora do crédito</label>
                <input
                  type="datetime-local"
                  value={creditAt}
                  onChange={(e) => setCreditAt(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700">ID bancário da transação</label>
                <input
                  type="text"
                  value={bankTxId}
                  onChange={(e) => setBankTxId(e.target.value)}
                  placeholder="E2E / ID único do Pix"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-700">Responsável pela conferência</label>
                <input
                  type="text"
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-stone-700">Observações internas</label>
                <textarea
                  rows={2}
                  value={internalNotes}
                  onChange={(e) => setInternalNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#5B1422] px-4 py-2 text-xs font-semibold text-white hover:bg-[#470E1A]"
              >
                Salvar conferência
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
