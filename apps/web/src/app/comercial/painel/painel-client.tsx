'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { Bell, RefreshCw, ShieldAlert } from 'lucide-react';
import type { CommercialDashboardMetrics } from '@/lib/commercial/agenda-dashboard-domain';
import {
  getCommercialDashboardMetricsAction,
  runCommercialExpirationJobAction,
} from '@/lib/commercial/agenda-dashboard-service';
import { reviewProtectionExtensionAction } from '@/lib/commercial/protection-service';

interface PendingExtensionItem {
  id: string;
  lead_id: string;
  requested_by: string;
  requested_days: number;
  justification: string;
  status: string;
  created_at: string;
}

interface Props {
  initialMetrics: CommercialDashboardMetrics | null;
  initialAlerts: Array<{
    id: string;
    alert_type: string;
    title: string;
    message: string;
    read_at: string | null;
    created_at: string;
  }>;
  initialExtensions: PendingExtensionItem[];
  initialError: string | null;
}

export function CommercialDashboardClient({
  initialMetrics,
  initialAlerts,
  initialExtensions,
  initialError,
}: Props) {
  const [metrics, setMetrics] = useState<CommercialDashboardMetrics | null>(initialMetrics);
  const [extensions, setExtensions] = useState<PendingExtensionItem[]>(initialExtensions);
  const [error, setError] = useState<string | null>(initialError);
  const [scope, setScope] = useState<'consolidated' | 'mine'>('consolidated');
  const [city, setCity] = useState('');
  const [jobMessage, setJobMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function refresh(nextScope = scope) {
    setError(null);
    startTransition(async () => {
      const res = await getCommercialDashboardMetricsAction({ scope: nextScope, city });
      if (!res.success || !res.data) {
        setError(res.error || 'Erro ao atualizar indicadores.');
        return;
      }
      setMetrics(res.data);
    });
  }

  async function handleRunExpirationJob() {
    setJobMessage(null);
    const res = await runCommercialExpirationJobAction();
    if (!res.success) {
      setJobMessage(res.error || 'Não foi possível executar a rotina.');
      return;
    }
    setJobMessage(`Rotina executada: ${res.processedCount ?? 0} oportunidade(s) expirada(s) e liberada(s).`);
    refresh(scope);
  }

  async function handleReviewExtension(extensionId: string, decision: 'approved' | 'rejected') {
    setJobMessage(null);
    const res = await reviewProtectionExtensionAction({
      extensionId,
      decision,
      decisionNote:
        decision === 'approved'
          ? 'Aprovado pelo gestor comercial no Painel'
          : 'Rejeitado pelo gestor comercial no Painel',
    });
    if (!res.success) {
      setJobMessage(res.error || 'Não foi possível revisar a prorrogação.');
      return;
    }
    setExtensions((prev) => prev.filter((item) => item.id !== extensionId));
    setJobMessage(
      decision === 'approved'
        ? 'Prorrogação excepcional aprovada e prazo atualizado.'
        : 'Prorrogação excepcional rejeitada.'
    );
    refresh(scope);
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#5B1422]">Visão Geral — Gestão Comercial</h1>
          <p className="text-xs text-stone-600">
            Indicadores reais de carteira, visitas, proteções e vencimentos.
          </p>
        </div>
        <nav className="flex flex-wrap gap-2 text-xs font-semibold">
          <Link href="/comercial/carteira" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-700">
            Carteira
          </Link>
          <Link href="/comercial/agenda" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-700">
            Agenda
          </Link>
          <Link href="/comercial/importacao" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-700">
            Importação
          </Link>
        </nav>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-white p-3">
        <select
          value={scope}
          onChange={(e) => {
            const v = e.target.value as 'consolidated' | 'mine';
            setScope(v);
            refresh(v);
          }}
          className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
        >
          <option value="consolidated">Visão consolidada</option>
          <option value="mine">Minha produtividade</option>
        </select>
        <input
          type="text"
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Filtrar por cidade..."
          className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs"
        />
        <button
          type="button"
          disabled={isPending}
          onClick={() => refresh(scope)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B1422] px-3 py-1.5 text-xs font-semibold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Atualizar
        </button>
        <button
          type="button"
          onClick={handleRunExpirationJob}
          className="ml-auto rounded-xl border border-[#C69B3A] bg-[#FAF3E0] px-3 py-1.5 text-xs font-semibold text-[#5B1422]"
        >
          Processar expirações pendentes
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>
      )}
      {jobMessage && (
        <div className="rounded-xl border border-[#C69B3A]/40 bg-[#FAF3E0] p-3 text-xs text-[#5B1422]">
          {jobMessage}
        </div>
      )}

      {metrics && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricCard label="Empresas na carteira" value={metrics.totalPortfolioLeads} sub={`${metrics.uniqueCompaniesCount} únicas`} />
            <MetricCard label="Disponíveis" value={metrics.availableLeads} />
            <MetricCard label="Atribuídas" value={metrics.assignedLeads} />
            <MetricCard label="Reservas ativas (7d)" value={metrics.activeReservations} />
            <MetricCard label="Visitas realizadas" value={metrics.completedVisits} sub={`${metrics.plannedVisits} planejadas`} />
            <MetricCard label="Contatos qualificados" value={metrics.qualifiedContacts} sub={`${metrics.qualifiedOverVisitsRatePct}% s/ visitas`} />
            <MetricCard label="Proteções ativas (30d)" value={metrics.activeProtections} sub={`${metrics.expiringSoonProtections} vencendo`} />
            <MetricCard label="Vendas concluídas" value={metrics.closedSalesWon} sub={`${metrics.wonOverQualifiedRatePct}% s/ qualif.`} />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#5B1422]">
                <ShieldAlert className="h-4 w-4 text-[#C69B3A]" />
                Vencimentos e Retornos
              </h2>
              <ul className="space-y-1 text-xs text-stone-700">
                <li>Proteções próximas do vencimento: <strong>{metrics.expiringSoonProtections}</strong></li>
                <li>Proteções vencidas: <strong>{metrics.expiredProtections}</strong></li>
                <li>Liberadas recentemente: <strong>{metrics.recentlyReleasedLeads}</strong></li>
                <li>Retornos pendentes: <strong>{metrics.pendingReturns}</strong></li>
                <li>Retornos atrasados: <strong className="text-red-700">{metrics.overdueReturns}</strong></li>
              </ul>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#5B1422]">
                <Bell className="h-4 w-4 text-[#C69B3A]" />
                Alertas Comerciais Recentes
              </h2>
              {initialAlerts.length === 0 ? (
                <p className="text-xs text-stone-500">Nenhum alerta comercial pendente.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {initialAlerts.slice(0, 6).map((a) => (
                    <li key={a.id} className="rounded-xl border border-stone-200 p-2.5">
                      <p className="font-semibold text-[#5B1422]">{a.title}</p>
                      <p className="text-stone-600">{a.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Aprovação / Rejeição de Prorrogações Excepcionais (COM-2E / COM-MVP-03) */}
          <div className="rounded-2xl border border-stone-200 bg-white p-4 space-y-3">
            <h2 className="text-sm font-bold text-[#5B1422]">
              Prorrogações Excepcionais Pendentes ({extensions.length})
            </h2>
            {extensions.length === 0 ? (
              <p className="text-xs text-stone-500">Nenhuma solicitação de prorrogação aguardando análise.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {extensions.map((ext) => (
                  <li
                    key={ext.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 p-3"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-[#5B1422]">
                        +{ext.requested_days} dias • Oportunidade <code>{ext.lead_id.slice(0, 8)}</code>
                      </p>
                      <p className="text-stone-600">{ext.justification}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleReviewExtension(ext.id, 'approved')}
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white"
                      >
                        Aprovar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewExtension(ext.id, 'rejected')}
                        className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 font-semibold text-red-700"
                      >
                        Rejeitar
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
      <p className="text-[11px] font-medium text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-[#5B1422]">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-stone-500">{sub}</p>}
    </div>
  );
}

