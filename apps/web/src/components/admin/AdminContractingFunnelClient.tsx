'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, FileSignature, ShieldAlert, Search } from 'lucide-react';
import type { AdminContractingFunnelDTO } from '@/lib/admin/admin-contracting-funnel-service';

export function AdminContractingFunnelClient({ data }: { data: AdminContractingFunnelDTO }) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const filtered = data.items.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (
        !item.businessName.toLowerCase().includes(q) &&
        !(item.city || '').toLowerCase().includes(q) &&
        !item.planName.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const cards = [
    { key: 'pending_review', label: 'Propostas em análise', value: data.counts.pendingReview, icon: Clock },
    { key: 'pending_contract', label: 'Contratos em preparação', value: data.counts.pendingContract, icon: FileSignature },
    { key: 'pending_signature', label: 'Aguardando assinatura', value: data.counts.pendingSignature, icon: FileSignature },
    { key: 'pending_payment', label: 'Aguardando pagamento', value: data.counts.pendingPayment, icon: Clock },
    { key: 'active', label: 'Contratações concluídas', value: data.counts.active, icon: CheckCircle2 },
    { key: 'attention', label: 'Pendências / bloqueios', value: data.counts.attention, icon: ShieldAlert },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#96751E]">
            Administração · Funil Comercial
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#4B161B]">
            Contratações do Portal do Anunciante
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Acompanhamento unificado de vínculo maçônico, contrato digital e pagamento por empresa.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/aprovacoes"
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50"
          >
            Fila de aprovações
          </Link>
          <Link
            href="/admin/juridico/contratos"
            className="rounded-xl bg-[#4B161B] px-4 py-2 text-xs font-bold text-white hover:bg-[#301015]"
          >
            Central de Contratos
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                if (c.key === 'attention') setStatusFilter('all');
                else setStatusFilter((prev) => (prev === c.key ? 'all' : c.key));
              }}
              className={`rounded-2xl border p-4 text-left transition-colors cursor-pointer ${
                statusFilter === c.key
                  ? 'border-[#C9A227] bg-[#FDFBF7] shadow-sm'
                  : 'border-stone-200 bg-white hover:border-stone-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-stone-500">
                <span className="text-[11px] font-semibold leading-tight">{c.label}</span>
                <Icon className="w-3.5 h-3.5 text-[#96751E] shrink-0" aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-2xl font-bold text-[#4B161B]">{c.value}</p>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 bg-white p-4 rounded-2xl border border-stone-200">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar empresa, cidade ou plano..."
            className="w-full rounded-xl border border-stone-300 pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          aria-label="Filtrar por status da contratação"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-stone-300 px-3 py-2 text-xs font-semibold text-[#4B161B]"
        >
          <option value="all">Todos os status ({data.items.length})</option>
          <option value="pending_review">Em análise</option>
          <option value="correction_required">Correção solicitada</option>
          <option value="pending_contract">Contrato em preparação</option>
          <option value="pending_signature">Aguardando assinatura</option>
          <option value="pending_payment">Aguardando pagamento</option>
          <option value="payment_processing">Pagamento em processamento</option>
          <option value="active">Ativo</option>
          <option value="rejected">Não aprovada</option>
          <option value="expired">Expirada</option>
          <option value="suspended">Suspenso</option>
          <option value="cancelled">Cancelada</option>
        </select>
      </div>

      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-xs text-stone-500">
            Nenhuma contratação encontrada para os filtros selecionados.
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.businessId}
              className="rounded-2xl border border-stone-200 bg-white p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-serif font-bold text-[#4B161B]">{item.businessName}</span>
                  <span className="rounded-full border border-[#C9A227]/40 bg-[#F8F5EF] px-2.5 py-0.5 text-[11px] font-bold text-[#5D1523]">
                    {item.statusLabel}
                  </span>
                  <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold text-stone-700">
                    {item.planName}
                  </span>
                </div>
                <p className="text-xs text-stone-600">
                  {item.city || 'Cidade não informada'} · Vínculo: <strong>{item.masonicStatus}</strong> ·
                  Contrato: <strong>{item.hasSignedContract ? 'Assinado' : 'Pendente'}</strong> ·
                  Financeiro: <strong>{item.billingStatus}</strong>
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href={`/admin/empresas/${item.businessId}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 px-3 py-2 text-xs font-bold text-[#4B161B] hover:bg-stone-50"
                >
                  <span>Abrir Prontuário 360</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

