'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { crmText, crmRequiredText, crmNullableText, crmProtectionState } from '@/lib/commercial/crm-read-values';
import {
  Building2,
  Download,
  Eye,
  Kanban,
  RefreshCw,
  Search,
  Table2,
  Upload,
} from 'lucide-react';
import {
  AVAILABILITY_LABELS,
  FUNNEL_STAGE_LABELS,
  groupPortfolioByKanban,
  KANBAN_STAGES,
  type PortfolioLeadItem,
} from '@/lib/commercial/portfolio-domain';
import {
  exportCommercialPortfolioCsvAction,
  getCommercialLeadDetailAction,
  queryCommercialPortfolioAction,
  type PortfolioQueryResponse,
} from '@/lib/commercial/portfolio-service';
import {
  executeBulkLeadAssignmentAction,
  executeLeadAssignmentAction,
  listActiveCommercialAssigneesAction,
} from '@/lib/commercial/assignments-service';
import {
  ACTIVITY_OUTCOME_LABELS,
  ACTIVITY_TYPE_LABELS,
  type ComActivityOutcome,
  type ComActivityType,
} from '@/lib/commercial/activities-domain';
import {
  registerCommercialActivityAction,
  reviewHistoricalImportVisitAction,
} from '@/lib/commercial/activities-service';
import {
  computeEffectiveProtectionStatus,
  PROTECTION_STATE_LABELS,
} from '@/lib/commercial/protection-domain';
import {
  releaseLeadProtectionManuallyAction,
  requestProtectionExtensionAction,
  reserveCommercialLeadAction,
} from '@/lib/commercial/protection-service';

interface Props {
  initialData: PortfolioQueryResponse | null;
  initialError: string | null;
}

export function CommercialPortfolioClient({ initialData, initialError }: Props) {
  const [data, setData] = useState<PortfolioQueryResponse | null>(initialData);
  const [error, setError] = useState<string | null>(initialError);
  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [isPending, startTransition] = useTransition();

  // Filtros
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [funnelStage, setFunnelStage] = useState('all');
  const [availability, setAvailability] = useState('all');
  const [assignedFilter, setAssignedFilter] = useState<'all' | 'unassigned' | 'assigned'>('all');
  const [page, setPage] = useState(1);

  // Ficha individual
  const [selectedDetail, setSelectedDetail] = useState<{
    lead: Record<string, unknown>;
    activities: Array<Record<string, unknown>>;
    importHistory: Array<Record<string, unknown>>;
  } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // COM-2C: Seleção e Atribuições
  const [selectedLeadIds, setSelectedLeadIds] = useState<string[]>([]);
  const [assignees, setAssignees] = useState<Array<{ id: string; legal_name: string }>>([]);
  const [targetAssigneeId, setTargetAssigneeId] = useState('');
  const [assignmentReason, setAssignmentReason] = useState('');
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  // COM-2D: Registro de atividade comercial
  const [activityType, setActivityType] = useState<ComActivityType>('in_person_visit');
  const [activityOutcome, setActivityOutcome] = useState<ComActivityOutcome>('qualified_interest');
  const [activityQualified, setActivityQualified] = useState(true);
  const [activityNote, setActivityNote] = useState('');
  const [activityNextAction, setActivityNextAction] = useState('');
  const [activityFollowUp, setActivityFollowUp] = useState('');
  const [activityFilterType, setActivityFilterType] = useState('all');
  const [submittingActivity, setSubmittingActivity] = useState(false);

  const kanbanGroups = useMemo(() => groupPortfolioByKanban(data?.items || []), [data?.items]);

  // React event handlers return void; rejected server actions still surface to the operator.
  function runAction(action: () => Promise<void>) {
    Promise.resolve().then(action).catch((err: unknown) => {
      const message = err instanceof Error ? err.message : 'Não foi possível concluir a operação comercial.';
      setError(message);
      setActionFeedback(message);
    });
  }

  function runQuery(nextPage = 1) {
    setError(null);
    setPage(nextPage);
    startTransition(async () => {
      const res = await queryCommercialPortfolioAction({
        search,
        city,
        funnelStage,
        availability,
        assignedFilter,
        page: nextPage,
        pageSize: 25,
      });
      if (!res.success || !res.data) {
        setError(res.error || 'Erro ao consultar carteira.');
        return;
      }
      setData(res.data);
    });
  }

  async function openDetail(leadId: string) {
    setLoadingDetail(true);
    setError(null);
    setActionFeedback(null);
    try {
      const [res, assigneesRes] = await Promise.all([
        getCommercialLeadDetailAction(leadId),
        assignees.length === 0 ? listActiveCommercialAssigneesAction() : Promise.resolve(null),
      ]);
      if (assigneesRes?.success && assigneesRes.data) {
        setAssignees(assigneesRes.data);
      }
      if (!res.success || !res.data) {
        setError(res.error || 'Não foi possível abrir a ficha da oportunidade.');
        return;
      }
      setSelectedDetail(res.data);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function handleSingleAssignment(
    leadId: string,
    operationType: 'assign' | 'claim' | 'transfer' | 'return_to_pool'
  ) {
    setActionFeedback(null);
    const res = await executeLeadAssignmentAction({
      leadId,
      operationType,
      targetRepresentativeId:
        operationType === 'assign' || operationType === 'transfer' ? targetAssigneeId || null : null,
      reason: assignmentReason || null,
      idempotencyKey: `ui_${operationType}_${leadId}_${Date.now()}`,
    });
    if (!res.success) {
      setActionFeedback(res.error || 'Não foi possível atualizar a atribuição.');
      return;
    }
    setActionFeedback('Atribuição atualizada com sucesso.');
    setAssignmentReason('');
    await openDetail(leadId);
    runQuery(page);
  }

  async function handleBulkAssign() {
    if (selectedLeadIds.length === 0 || !targetAssigneeId) return;
    setActionFeedback(null);
    const res = await executeBulkLeadAssignmentAction({
      leadIds: selectedLeadIds,
      operationType: 'assign',
      targetRepresentativeId: targetAssigneeId,
      reason: assignmentReason || 'Distribuição em massa pela Central de Prospecção',
    });
    if (!res.success) {
      setActionFeedback(res.error || 'Erro na atribuição em massa.');
      return;
    }
    const okCount = (res.results || []).filter((r) => r.success).length;
    setActionFeedback(`Atribuição em massa concluída: ${okCount}/${selectedLeadIds.length} atualizadas.`);
    setSelectedLeadIds([]);
    runQuery(page);
  }

  async function handleRegisterActivity() {
    if (!selectedDetail) return;
    const leadId = crmRequiredText(selectedDetail.lead.id, 'lead_id');
    setSubmittingActivity(true);
    setActionFeedback(null);
    try {
      const res = await registerCommercialActivityAction({
        leadId,
        activityType,
        outcome: activityOutcome,
        isQualifiedContact: activityQualified,
        note: activityNote,
        nextAction: activityNextAction || null,
        nextFollowUpAt: activityFollowUp ? new Date(activityFollowUp).toISOString() : null,
        idempotencyKey: `act_${leadId}_${Date.now()}`,
      });
      if (!res.success) {
        setActionFeedback(res.error || 'Erro ao registrar atividade.');
        return;
      }
      setActivityNote('');
      setActivityNextAction('');
      setActivityFollowUp('');
      setActionFeedback('Atividade comercial registrada com sucesso.');
      await openDetail(leadId);
    } finally {
      setSubmittingActivity(false);
    }
  }

  async function handleReviewHistoricalVisit(importRowId: string, decision: 'validate' | 'reject') {
    if (!selectedDetail) return;
    setActionFeedback(null);
    const res = await reviewHistoricalImportVisitAction({
      importRowId,
      decision,
      reviewNote:
        decision === 'validate'
          ? 'Validado via Central de Prospecção (COM-2D)'
          : 'Rejeitado via Central de Prospecção (COM-2D)',
    });
    if (!res.success) {
      setActionFeedback(res.error || 'Erro ao revisar visita histórica.');
      return;
    }
    setActionFeedback(
      decision === 'validate' ? 'Visita histórica validada e registrada.' : 'Visita histórica rejeitada.'
    );
    await openDetail(crmRequiredText(selectedDetail.lead.id, 'lead_id'));
  }

  async function handleReserveVisit(leadId: string) {
    setActionFeedback(null);
    const res = await reserveCommercialLeadAction({
      leadId,
      idempotencyKey: `ui_reserve_${leadId}_${Date.now()}`,
    });
    if (!res.success) {
      setActionFeedback(res.error || 'Não foi possível reservar para visita.');
      return;
    }
    setActionFeedback('Oportunidade reservada para visita (7 dias).');
    await openDetail(leadId);
    runQuery(page);
  }

  async function handleRequestExtension(leadId: string) {
    setActionFeedback(null);
    const res = await requestProtectionExtensionAction({
      leadId,
      requestedDays: 15,
      justification: assignmentReason || 'Negociação em andamento com necessidade de prazo adicional.',
    });
    if (!res.success) {
      setActionFeedback(res.error || 'Não foi possível solicitar prorrogação.');
      return;
    }
    setActionFeedback('Solicitação de prorrogação enviada para análise administrativa.');
    await openDetail(leadId);
  }

  async function handleManualRelease(leadId: string) {
    setActionFeedback(null);
    const res = await releaseLeadProtectionManuallyAction({
      leadId,
      reason: assignmentReason || 'Liberação manual pela gestão comercial',
    });
    if (!res.success) {
      setActionFeedback(res.error || 'Não foi possível liberar manualmente.');
      return;
    }
    setActionFeedback('Oportunidade liberada para prospecção.');
    await openDetail(leadId);
    runQuery(page);
  }

  async function handleExportCsv() {
    setError(null);
    const res = await exportCommercialPortfolioCsvAction({
      search,
      city,
      funnelStage,
      availability,
      assignedFilter,
    });
    if (!res.success || !res.csv) {
      setError(res.error || 'Erro ao exportar carteira.');
      return;
    }
    const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `carteira-comercial-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#5B1422]">Carteira Comercial Compartilhada</h1>
          <p className="text-xs text-stone-600">
            Central de prospecção com etapas do funil, disponibilidade comercial separada e histórico preservado.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/comercial/importacao"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C69B3A]/60 bg-[#FAF3E0] px-3.5 py-2 text-xs font-semibold text-[#6E4D10] hover:bg-[#F3E5C2]"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar planilha
          </Link>
          <button
            type="button"
            onClick={() => runAction(handleExportCsv)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={() => runQuery(page)}
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B1422] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#470E1A]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-900">
          {error}
        </div>
      )}

      {/* INDICADORES RESUMIDOS */}
      {data && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-[11px] font-medium text-stone-500">Total na carteira</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">{data.kpis.totalInScope}</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-[11px] font-medium text-stone-500">Não atribuídas (pág.)</p>
            <p className="mt-1 text-2xl font-bold text-[#5B1422]">{data.kpis.unassignedCount}</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
            <p className="text-[11px] font-medium text-amber-900">Visitas pendentes validação</p>
            <p className="mt-1 text-2xl font-bold text-amber-950">{data.kpis.pendingHistoricalVisitsCount}</p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <p className="text-[11px] font-medium text-emerald-900">Anunciantes existentes</p>
            <p className="mt-1 text-2xl font-bold text-emerald-950">{data.kpis.existingAdvertisersCount}</p>
          </div>
          <div className="rounded-2xl border border-stone-200 bg-white p-4 col-span-2 lg:col-span-1">
            <p className="text-[11px] font-medium text-stone-500">Revisão duplicidade</p>
            <p className="mt-1 text-2xl font-bold text-stone-900">{data.kpis.pendingDedupReviewCount}</p>
          </div>
        </div>
      )}

      {/* FILTROS E SELETOR TABELA / KANBAN */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-white p-4 lg:grid-cols-7">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-stone-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Empresa, responsável, documento ou telefone"
            className="w-full rounded-xl border border-stone-300 py-2 pl-8 pr-3 text-xs"
          />
        </div>
        <input
          type="text"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Cidade"
          className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
        />
        <select
          value={funnelStage}
          onChange={(e) => setFunnelStage(e.target.value)}
          className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
        >
          <option value="all">Todas as etapas</option>
          {Object.entries(FUNNEL_STAGE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={availability}
          onChange={(e) => setAvailability(e.target.value)}
          className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
        >
          <option value="all">Disponibilidade</option>
          {Object.entries(AVAILABILITY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select
          value={assignedFilter}
          onChange={(e) => setAssignedFilter(e.target.value as 'all' | 'unassigned' | 'assigned')}
          className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
        >
          <option value="all">Atribuição: todas</option>
          <option value="unassigned">Não atribuídas</option>
          <option value="assigned">Atribuídas</option>
        </select>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => runQuery(1)}
            className="flex-1 rounded-xl bg-[#5B1422] px-3 py-2 text-xs font-semibold text-white hover:bg-[#470E1A]"
          >
            Filtrar
          </button>
          <button
            type="button"
            aria-label="Alternar visualização Tabela/Kanban"
            onClick={() => setViewMode((m) => (m === 'table' ? 'kanban' : 'table'))}
            className="rounded-xl border border-stone-300 p-2 text-stone-700 hover:bg-stone-50"
          >
            {viewMode === 'table' ? <Kanban className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* VISUALIZAÇÃO TABELA */}
      {viewMode === 'table' ? (
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
          <table className="min-w-full divide-y divide-stone-200 text-left text-xs">
            <thead className="bg-stone-50 text-[11px] uppercase text-stone-600">
              <tr>
                <th className="px-3 py-3">Empresa</th>
                <th className="px-3 py-3">Cidade / UF</th>
                <th className="px-3 py-3">Etapa do Funil</th>
                <th className="px-3 py-3">Disponibilidade</th>
                <th className="px-3 py-3">Responsável</th>
                <th className="px-3 py-3">Sinalizações</th>
                <th className="px-3 py-3">Ficha</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {!data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-stone-500">
                    Nenhuma oportunidade encontrada para os filtros aplicados.
                  </td>
                </tr>
              ) : (
                data.items.map((item: PortfolioLeadItem) => (
                  <tr key={item.id} className="hover:bg-stone-50/70">
                    <td className="px-3 py-3">
                      <div className="font-semibold text-stone-900">{item.company_name}</div>
                      {item.contact_name && <div className="text-[11px] text-stone-500">{item.contact_name}</div>}
                    </td>
                    <td className="px-3 py-3">
                      {[item.city, item.state].map(value => crmText(value)).filter(Boolean).join('/') || '—'}
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold">
                        {FUNNEL_STAGE_LABELS[item.funnel_stage] || item.funnel_stage}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-full bg-[#FAF3E0] px-2.5 py-0.5 text-[11px] font-semibold text-[#6E4D10]">
                        {AVAILABILITY_LABELS[item.availability_state]}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-stone-600">{item.assigned_label}</td>
                    <td className="px-3 py-3 space-x-1">
                      {item.is_existing_advertiser && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                          Anunciante
                        </span>
                      )}
                      {item.has_pending_historical_visit && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          Visita p/ validar
                        </span>
                      )}
                      {item.has_pending_dedup_review && (
                        <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-900">
                          Revisar dup.
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => runAction(() => openDetail(item.id))}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 px-2.5 py-1 text-[11px] font-semibold text-[#5B1422] hover:bg-stone-50"
                      >
                        <Eye className="h-3 w-3" />
                        Ver ficha
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* VISUALIZAÇÃO KANBAN */
        <div className="flex gap-4 overflow-x-auto pb-4">
          {KANBAN_STAGES.map((stage) => (
            <div
              key={stage}
              className="w-72 shrink-0 rounded-2xl border border-stone-200 bg-stone-50 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-2">
                <h3 className="text-xs font-bold text-[#5B1422]">{FUNNEL_STAGE_LABELS[stage]}</h3>
                <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-stone-700">
                  {kanbanGroups[stage]?.length ?? 0}
                </span>
              </div>
              <div className="space-y-2">
                {(kanbanGroups[stage] || []).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => runAction(() => openDetail(item.id))}
                    className="w-full rounded-xl border border-stone-200 bg-white p-3 text-left shadow-xs hover:border-[#C69B3A]"
                  >
                    <p className="text-xs font-bold text-stone-900">{item.company_name}</p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {[item.city, item.state].map(value => crmText(value)).filter(Boolean).join('/') || 'Sem cidade'} • {item.assigned_label}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <span className="rounded bg-[#FAF3E0] px-1.5 py-0.5 text-[10px] font-semibold text-[#6E4D10]">
                        {AVAILABILITY_LABELS[item.availability_state]}
                      </span>
                      {item.is_existing_advertiser && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-900">
                          Anunciante
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* PAGINAÇÃO SERVER-SIDE */}
      {data && totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-stone-600">
          <span>
            Página <strong>{page}</strong> de <strong>{totalPages}</strong> ({data.total} registros)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1 || isPending}
              onClick={() => runQuery(page - 1)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              disabled={page >= totalPages || isPending}
              onClick={() => runQuery(page + 1)}
              className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40"
            >
              Próxima
            </button>
          </div>
        </div>
      )}

      {/* MODAL FICHA INDIVIDUAL */}
      {selectedDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="flex items-center gap-2 text-base font-bold text-[#5B1422]">
                <Building2 className="h-4 w-4 text-[#C69B3A]" />
                {crmText(selectedDetail.lead.company_name, 'Oportunidade')}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="text-xs font-semibold text-stone-500 hover:text-stone-800"
              >
                Fechar
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-stone-50 p-3 text-xs">
              <div>
                <span className="text-stone-500">Contato:</span>{' '}
                <strong>{crmText(selectedDetail.lead.contact_name, '—')}</strong>
              </div>
              <div>
                <span className="text-stone-500">Telefone:</span>{' '}
                <strong>{crmText(selectedDetail.lead.contact_phone, '—')}</strong>
              </div>
              <div>
                <span className="text-stone-500">Cidade/UF:</span>{' '}
                <strong>
                  {[selectedDetail.lead.city, selectedDetail.lead.state].map(value => crmText(value)).filter(Boolean).join('/') || '—'}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Doc. Fiscal:</span>{' '}
                <strong className="font-mono">{crmText(selectedDetail.lead.tax_id_normalized, '—')}</strong>
              </div>
              {[
                ['Segmento', selectedDetail.lead.segment],
                ['Razão social', selectedDetail.lead.legal_name],
                ['Nome fantasia', selectedDetail.lead.trade_name],
                ['WhatsApp', selectedDetail.lead.contact_whatsapp],
                ['E-mail', selectedDetail.lead.contact_email],
                ['Endereço', [selectedDetail.lead.address, selectedDetail.lead.neighborhood, selectedDetail.lead.postal_code].map(value => crmText(value)).filter(Boolean).join(' · ')],
                ['Website', selectedDetail.lead.website],
                ['Redes sociais', selectedDetail.lead.social_links],
              ].map(([label, value]) => (
                <div key={crmText(label)}>
                  <span className="text-stone-500">{crmText(label)}:</span>{' '}
                  <strong className="break-words">{crmText(value, '—')}</strong>
                </div>
              ))}
            </div>

            {actionFeedback && (
              <div className="rounded-xl border border-[#C69B3A]/40 bg-[#FAF3E0] px-3 py-2 text-xs font-medium text-[#5B1422]">
                {actionFeedback}
              </div>
            )}

            {/* COM-2E: RESERVA, PROTEÇÃO E LIBERAÇÃO */}
            {(() => {
              const eff = computeEffectiveProtectionStatus({
                state: crmProtectionState(selectedDetail.lead.protection_state),
                expiresAt: crmNullableText(selectedDetail.lead.protection_expires_at),
              });
              return (
                <div className="rounded-xl border border-[#C69B3A]/40 bg-[#FAF3E0]/50 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-[#5B1422]">
                      Disponibilidade e proteção comercial (COM-2E)
                    </h4>
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#5B1422] border border-[#C69B3A]/40">
                      {PROTECTION_STATE_LABELS[eff.displayState]}
                      {eff.remainingDays !== null ? ` • ${eff.remainingDays}d restantes` : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => runAction(() => handleReserveVisit(crmRequiredText(selectedDetail.lead.id, 'lead_id')))}
                      className="rounded-lg bg-[#5B1422] px-2.5 py-1.5 text-xs font-semibold text-white"
                    >
                      Reservar visita (7d)
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => handleRequestExtension(crmRequiredText(selectedDetail.lead.id, 'lead_id')))}
                      className="rounded-lg border border-[#C69B3A] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5B1422]"
                    >
                      Solicitar prorrogação
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => handleManualRelease(crmRequiredText(selectedDetail.lead.id, 'lead_id')))}
                      className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700"
                    >
                      Liberar manualmente
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* COM-2C: AÇÕES DE ATRIBUIÇÃO */}
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 space-y-2">
              <h4 className="text-xs font-bold text-[#5B1422]">Atribuição e distribuição (COM-2C)</h4>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={targetAssigneeId}
                  onChange={(e) => setTargetAssigneeId(e.target.value)}
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="">Selecionar responsável ativo...</option>
                  {assignees.map((rep) => (
                    <option key={rep.id} value={rep.id}>
                      {rep.legal_name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={assignmentReason}
                  onChange={(e) => setAssignmentReason(e.target.value)}
                  placeholder="Motivo (opcional)"
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={!targetAssigneeId}
                  onClick={() => runAction(() => handleSingleAssignment(crmRequiredText(selectedDetail.lead.id, 'lead_id'), 'assign'))}
                  className="rounded-lg bg-[#5B1422] px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Atribuir / Transferir
                </button>
                <button
                  type="button"
                  onClick={() => runAction(() => handleSingleAssignment(crmRequiredText(selectedDetail.lead.id, 'lead_id'), 'return_to_pool'))}
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700"
                >
                  Devolver à carteira
                </button>
              </div>
              {selectedLeadIds.length > 0 && (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={!targetAssigneeId}
                    onClick={() => runAction(handleBulkAssign)}
                    className="rounded-lg bg-[#C69B3A] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    Atribuir {selectedLeadIds.length} selecionadas em massa
                  </button>
                </div>
              )}
            </div>

            {/* COM-2D: REGISTRO RÁPIDO DE ATIVIDADE */}
            <form onSubmit={(event) => { event.preventDefault(); runAction(handleRegisterActivity); }} className="rounded-xl border border-stone-200 bg-white p-3 space-y-2.5">
              <h4 className="text-xs font-bold text-[#5B1422]">Registrar visita / atividade comercial (COM-2D)</h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={activityType}
                  onChange={(e) => setActivityType(e.target.value as ComActivityType)}
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {(
                    [
                      'in_person_visit',
                      'phone_call',
                      'whatsapp',
                      'online_meeting',
                      'commercial_presentation',
                      'proposal_sent',
                      'commercial_return',
                      'admin_note',
                    ] as ComActivityType[]
                  ).map((t) => (
                    <option key={t} value={t}>
                      {ACTIVITY_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
                <select
                  value={activityOutcome}
                  onChange={(e) => setActivityOutcome(e.target.value as ComActivityOutcome)}
                  className="rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs"
                >
                  {(Object.keys(ACTIVITY_OUTCOME_LABELS) as ComActivityOutcome[]).map((o) => (
                    <option key={o} value={o}>
                      {ACTIVITY_OUTCOME_LABELS[o]}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={2}
                value={activityNote}
                onChange={(e) => setActivityNote(e.target.value)}
                placeholder="Resumo da visita ou contato..."
                className="w-full rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={activityNextAction}
                  onChange={(e) => setActivityNextAction(e.target.value)}
                  placeholder="Próxima ação comercial"
                  className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
                />
                <input
                  type="datetime-local"
                  value={activityFollowUp}
                  onChange={(e) => setActivityFollowUp(e.target.value)}
                  className="rounded-lg border border-stone-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs text-stone-700">
                  <input
                    type="checkbox"
                    checked={activityQualified}
                    onChange={(e) => setActivityQualified(e.target.checked)}
                  />
                  Contato qualificado
                </label>
                <button
                  type="submit"
                  disabled={submittingActivity}
                  className="rounded-lg bg-[#5B1422] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {submittingActivity ? 'Registrando...' : 'Registrar atividade'}
                </button>
              </div>
            </form>

            <div>
              <h4 className="text-xs font-bold text-[#5B1422]">Histórico de importação / visitas anteriores</h4>
              {selectedDetail.importHistory.length === 0 ? (
                <p className="mt-1 text-xs text-stone-500">Sem registros de importação vinculados.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedDetail.importHistory.map((h) => (
                    <li key={crmText(h.id)} className="rounded-xl border border-stone-200 p-2.5 space-y-1.5">
                      <div>
                        <span className="font-semibold">Linha {crmText(h.row_number)}</span> • Decisão:{' '}
                        <code>{crmText(h.decision)}</code> • Visita histórica:{' '}
                        <code>{crmText(h.historical_visit_status)}</code>
                      </div>
                      {crmText(h.historical_visit_status) === 'pending_validation' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => runAction(() => handleReviewHistoricalVisit(crmRequiredText(h.id, 'import_row_id'), 'validate'))}
                            className="rounded-md bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white"
                          >
                            Validar visita histórica
                          </button>
                          <button
                            type="button"
                            onClick={() => runAction(() => handleReviewHistoricalVisit(crmRequiredText(h.id, 'import_row_id'), 'reject'))}
                            className="rounded-md border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700"
                          >
                            Rejeitar
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-[#5B1422]">Atividades comerciais registradas</h4>
                <select
                  value={activityFilterType}
                  onChange={(e) => setActivityFilterType(e.target.value)}
                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px]"
                >
                  <option value="all">Todos os tipos</option>
                  {Object.entries(ACTIVITY_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {selectedDetail.activities.length === 0 ? (
                <p className="mt-1 text-xs text-stone-500">Nenhuma atividade registrada ainda.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedDetail.activities
                    .filter((a) => activityFilterType === 'all' || crmText(a.activity_type) === activityFilterType)
                    .map((a) => (
                      <li key={crmText(a.id)} className="rounded-xl border border-stone-200 p-2.5 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-semibold text-[#5B1422]">
                            {ACTIVITY_TYPE_LABELS[crmText(a.activity_type)] || crmText(a.activity_type, 'Atividade')}
                          </span>
                          <span className="text-[11px] text-stone-500">
                            {a.source_origin ? `Origem: ${crmText(a.source_origin)}` : ''}
                          </span>
                        </div>
                        {Boolean(a.note || a.notes) && (
                          <p className="text-stone-700">{(crmText(a.note) || crmText(a.notes))}</p>
                        )}
                        {Boolean(a.next_action) && (
                          <p className="text-[11px] text-stone-500">Próxima ação: {crmText(a.next_action)}</p>
                        )}
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {loadingDetail && (
        <div className="fixed bottom-4 right-4 rounded-xl bg-[#5B1422] px-4 py-2 text-xs font-semibold text-white shadow-lg">
          Carregando ficha...
        </div>
      )}
    </div>
  );
}

