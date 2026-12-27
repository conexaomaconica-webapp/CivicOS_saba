'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { Calendar, Clock, RefreshCw } from 'lucide-react';
import {
  AGENDA_ITEM_TYPE_LABELS,
  AGENDA_STATUS_LABELS,
  resolveAgendaDisplayStatus,
} from '@/lib/commercial/agenda-dashboard-domain';
import {
  cancelAgendaItemAction,
  listCommercialAgendaAction,
  type AgendaItemRecord,
} from '@/lib/commercial/agenda-dashboard-service';

interface Props {
  initialItems: AgendaItemRecord[];
  initialError: string | null;
}

export function CommercialAgendaClient({ initialItems, initialError }: Props) {
  const [items, setItems] = useState<AgendaItemRecord[]>(initialItems);
  const [error, setError] = useState<string | null>(initialError);
  const [scope, setScope] = useState<'mine' | 'shared'>('mine');
  const [statusFilter, setStatusFilter] = useState<'all' | 'planned' | 'completed' | 'cancelled'>('all');
  const [isPending, startTransition] = useTransition();

  function reload(nextScope = scope, nextStatus = statusFilter) {
    setError(null);
    startTransition(async () => {
      const res = await listCommercialAgendaAction({ scope: nextScope, status: nextStatus });
      if (!res.success || !res.items) {
        setError(res.error || 'Erro ao consultar agenda.');
        return;
      }
      setItems(res.items);
    });
  }

  async function handleCancel(itemId: string) {
    const reason = window.prompt('Informe a justificativa para cancelar este compromisso:');
    if (!reason) return;
    const res = await cancelAgendaItemAction({ itemId, reason });
    if (!res.success) {
      setError(res.error || 'Erro ao cancelar compromisso.');
      return;
    }
    reload(scope, statusFilter);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-[#5B1422]">
            <Calendar className="h-5 w-5 text-[#C69B3A]" />
            Agenda Comercial
          </h1>
          <p className="text-xs text-stone-600">
            Compromissos planejados, retornos e visitas. Agendamentos não geram proteção automática.
          </p>
        </div>
        <nav className="flex flex-wrap gap-2 text-xs font-semibold">
          <Link href="/comercial/painel" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-700">
            Visão Geral
          </Link>
          <Link href="/comercial/carteira" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-stone-700">
            Carteira
          </Link>
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-white p-3">
        <select
          value={scope}
          onChange={(e) => {
            const v = e.target.value as 'mine' | 'shared';
            setScope(v);
            reload(v, statusFilter);
          }}
          className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
        >
          <option value="mine">Minha agenda</option>
          <option value="shared">Agenda compartilhada</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            const v = e.target.value as 'all' | 'planned' | 'completed' | 'cancelled';
            setStatusFilter(v);
            reload(scope, v);
          }}
          className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
        >
          <option value="all">Todos os status</option>
          <option value="planned">Planejados / Atrasados</option>
          <option value="completed">Realizados</option>
          <option value="cancelled">Cancelados</option>
        </select>
        <button
          type="button"
          disabled={isPending}
          onClick={() => reload(scope, statusFilter)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#5B1422] px-3 py-1.5 text-xs font-semibold text-white"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Atualizar
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-xs text-stone-500">
          Nenhum compromisso comercial encontrado para os filtros atuais.
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const displayStatus = resolveAgendaDisplayStatus(item.status, item.scheduled_at);
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#5B1422]">{item.title}</span>
                    <span className="rounded-full bg-[#FAF3E0] px-2 py-0.5 text-[11px] font-semibold text-[#6E4D10]">
                      {AGENDA_ITEM_TYPE_LABELS[item.item_type]}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        displayStatus === 'overdue'
                          ? 'bg-red-100 text-red-800'
                          : displayStatus === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {AGENDA_STATUS_LABELS[displayStatus]}
                    </span>
                  </div>
                  <p className="flex items-center gap-1 text-xs text-stone-500">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(item.scheduled_at).toLocaleString('pt-BR', { timeZone: 'America/Bahia' })}
                  </p>
                  {item.notes && <p className="text-xs text-stone-600">{item.notes}</p>}
                </div>

                {item.status === 'planned' && (
                  <button
                    type="button"
                    onClick={() => handleCancel(item.id)}
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700"
                  >
                    Cancelar
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

