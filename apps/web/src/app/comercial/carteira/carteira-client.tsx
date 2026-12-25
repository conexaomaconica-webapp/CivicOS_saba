'use client';

import React, { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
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

  const kanbanGroups = useMemo(() => groupPortfolioByKanban(data?.items || []), [data?.items]);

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
    try {
      const res = await getCommercialLeadDetailAction(leadId);
      if (!res.success || !res.data) {
        setError(res.error || 'Não foi possível abrir a ficha da oportunidade.');
        return;
      }
      setSelectedDetail(res.data);
    } finally {
      setLoadingDetail(false);
    }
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
            onClick={handleExportCsv}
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
                      {[item.city, item.state].filter(Boolean).join('/') || '—'}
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
                        onClick={() => openDetail(item.id)}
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
                    onClick={() => openDetail(item.id)}
                    className="w-full rounded-xl border border-stone-200 bg-white p-3 text-left shadow-xs hover:border-[#C69B3A]"
                  >
                    <p className="text-xs font-bold text-stone-900">{item.company_name}</p>
                    <p className="mt-0.5 text-[11px] text-stone-500">
                      {[item.city, item.state].filter(Boolean).join('/') || 'Sem cidade'} • {item.assigned_label}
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
                {String(selectedDetail.lead.company_name || 'Oportunidade')}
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
                <strong>{String(selectedDetail.lead.contact_name || '—')}</strong>
              </div>
              <div>
                <span className="text-stone-500">Telefone:</span>{' '}
                <strong>{String(selectedDetail.lead.contact_phone || '—')}</strong>
              </div>
              <div>
                <span className="text-stone-500">Cidade/UF:</span>{' '}
                <strong>
                  {[selectedDetail.lead.city, selectedDetail.lead.state].filter(Boolean).join('/') || '—'}
                </strong>
              </div>
              <div>
                <span className="text-stone-500">Doc. Fiscal:</span>{' '}
                <strong className="font-mono">{String(selectedDetail.lead.tax_id_normalized || '—')}</strong>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-[#5B1422]">Histórico de importação / visitas anteriores</h4>
              {selectedDetail.importHistory.length === 0 ? (
                <p className="mt-1 text-xs text-stone-500">Sem registros de importação vinculados.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedDetail.importHistory.map((h) => (
                    <li key={String(h.id)} className="rounded-xl border border-stone-200 p-2.5">
                      <span className="font-semibold">Linha {String(h.row_number)}</span> • Decisão:{' '}
                      <code>{String(h.decision)}</code> • Visita histórica:{' '}
                      <code>{String(h.historical_visit_status)}</code>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold text-[#5B1422]">Atividades comerciais registradas</h4>
              {selectedDetail.activities.length === 0 ? (
                <p className="mt-1 text-xs text-stone-500">Nenhuma atividade registrada ainda.</p>
              ) : (
                <ul className="mt-2 space-y-2 text-xs">
                  {selectedDetail.activities.map((a) => (
                    <li key={String(a.id)} className="rounded-xl border border-stone-200 p-2.5">
                      <p className="font-semibold">{String(a.activity_type || 'Atividade')}</p>
                      {Boolean(a.notes) && <p className="text-stone-600">{String(a.notes)}</p>}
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

