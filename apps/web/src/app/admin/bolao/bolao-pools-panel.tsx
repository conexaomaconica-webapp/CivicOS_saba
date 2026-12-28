'use client';

import React, { useState } from 'react';
import {
  formatCentsBRL,
  type BolaoEntrySummary,
  type BolaoPoolIndicators,
} from '@/lib/bolao/bolao-domain';
import { saveAdminBolaoPoolAction, transferAdminBolaoQuotasAction } from '@/lib/bolao/bolao-service';

const inputClass = 'mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs';

function PoolCard({
  pool,
  onSaved,
  onError,
}: {
  pool: BolaoPoolIndicators;
  onSaved: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [capacity, setCapacity] = useState(pool.capacity?.toString() ?? '');
  const [salesOpen, setSalesOpen] = useState(pool.sales_open);
  const [link, setLink] = useState(pool.whatsapp_group_link ?? '');
  const [receiptsIssued, setReceiptsIssued] = useState(Boolean(pool.receipts_issued_at));
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await saveAdminBolaoPoolAction({
        poolId: pool.id,
        capacity: capacity ? Number(capacity) : null,
        salesOpen,
        whatsappGroupLink: link,
        receiptsIssued,
      });
      if (res.success) onSaved(`${pool.name} salvo.`);
      else onError(res.error || 'Erro ao salvar o bolão.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#5B1422]">{pool.name}</h2>
        <span className="text-[11px] font-semibold text-stone-600">
          {pool.capacity == null ? 'Sem capacidade: não vende' : pool.sales_open ? 'Recebe novas cotas' : 'Fechado para compras'}
        </span>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-[11px] text-stone-500">
        {[
          ['Confirmadas', pool.confirmedQuotas],
          ['Em conferência', pool.reviewQuotas],
          ['Reservadas', pool.reservedQuotas],
          ['Disponíveis', pool.freeQuotas ?? '—'],
          ['Capacidade', pool.capacity ?? '—'],
          ['Valor confirmado', formatCentsBRL(pool.confirmedCents)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-stone-50 p-2">
            <dt>{label}</dt>
            <dd className="text-sm font-bold text-stone-900">{value}</dd>
          </div>
        ))}
      </dl>
      <label className="block text-xs font-semibold text-stone-700">
        Capacidade validada pela lotérica (cotas)
        <input type="number" min={1} value={capacity} onChange={(e) => setCapacity(e.target.value)} className={inputClass} />
      </label>
      <label className="block text-xs font-semibold text-stone-700">
        Link do grupo de WhatsApp do {pool.name}
        <input
          type="url"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          placeholder="https://chat.whatsapp.com/..."
          className={inputClass}
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-stone-700">
        <input type="checkbox" checked={salesOpen} onChange={(e) => setSalesOpen(e.target.checked)} />
        Receber novas cotas neste bolão
      </label>
      <label className="flex items-center gap-2 text-xs text-stone-700">
        <input type="checkbox" checked={receiptsIssued} onChange={(e) => setReceiptsIssued(e.target.checked)} />
        Apostas/recibos já emitidos (bloqueia transferências)
      </label>
      <button
        type="submit"
        disabled={saving}
        className="rounded-xl bg-[#5B1422] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
      >
        {saving ? 'Salvando...' : `Salvar ${pool.name}`}
      </button>
    </form>
  );
}

export function BolaoPoolsPanel({
  pools,
  onSaved,
  onError,
}: {
  pools: BolaoPoolIndicators[];
  onSaved: (text: string) => void;
  onError: (text: string) => void;
}) {
  if (pools.length === 0) {
    return (
      <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
        Bolão 1 / Bolão 2 ainda não estão ativos no banco: aplique a migration 292.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {pools.map((pool) => (
        <PoolCard
          // Recarrega os campos quando os dados salvos mudam, sem perder edição durante o alerta sonoro
          key={`${pool.id}:${pool.capacity}:${pool.sales_open}:${pool.whatsapp_group_link}:${pool.receipts_issued_at}`}
          pool={pool}
          onSaved={onSaved}
          onError={onError}
        />
      ))}
    </div>
  );
}

export function BolaoTransferDialog({
  entry,
  pools,
  onClose,
  onDone,
}: {
  entry: BolaoEntrySummary;
  pools: BolaoPoolIndicators[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [fromId, setFromId] = useState(entry.allocations[0]?.pool_id ?? '');
  const [toId, setToId] = useState(pools.find((p) => p.id !== entry.allocations[0]?.pool_id)?.id ?? '');
  const balance = entry.allocations.find((a) => a.pool_id === fromId)?.quotas ?? 0;
  const [quotas, setQuotas] = useState(String(entry.allocations[0]?.quotas ?? 1));
  const [consent, setConsent] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Uma chave por abertura: reenvio da mesma confirmação não transfere duas vezes
  const [requestKey] = useState(() => `${entry.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`);

  const qty = Math.trunc(Number(quotas)) || 0;
  const distribution = (moved: number) =>
    pools
      .map((p) => {
        const current = entry.allocations.find((a) => a.pool_id === p.id)?.quotas ?? 0;
        const next = current + (p.id === toId ? moved : 0) - (p.id === fromId ? moved : 0);
        return next > 0 ? `${next} no ${p.name}` : null;
      })
      .filter(Boolean)
      .join(' + ');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const res = await transferAdminBolaoQuotasAction({
        entryId: entry.id,
        fromPoolId: fromId,
        toPoolId: toId,
        quotas: qty,
        consentNote: consent,
        reason,
        requestKey,
      });
      if (res.success) onDone();
      else setError(res.error || 'Erro ao transferir.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Transferir cotas entre bolões" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <form onSubmit={handleSubmit} className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <h3 className="text-base font-bold text-[#5B1422]">Transferir cotas entre bolões</h3>
        <p className="text-xs text-stone-600">
          {entry.reference_code} — {entry.full_name}. Total comprado e pago não muda.
        </p>
        <div className="grid grid-cols-3 gap-2">
          <label className="text-xs font-semibold text-stone-700">
            De
            <select value={fromId} onChange={(e) => setFromId(e.target.value)} className={inputClass}>
              {pools
                .filter((p) => entry.allocations.some((a) => a.pool_id === p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-stone-700">
            Para
            <select value={toId} onChange={(e) => setToId(e.target.value)} className={inputClass}>
              {pools
                .filter((p) => p.id !== fromId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.freeQuotas ?? 0} livres)
                  </option>
                ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-stone-700">
            Cotas
            <input type="number" min={1} max={balance} value={quotas} onChange={(e) => setQuotas(e.target.value)} className={inputClass} required />
          </label>
        </div>
        <p className="rounded-lg bg-stone-50 p-2 text-xs text-stone-700">
          Antes: <strong>{distribution(0)}</strong>
          <br />
          Depois: <strong>{distribution(qty > 0 && qty <= balance ? qty : 0)}</strong>
        </p>
        <label className="block text-xs font-semibold text-stone-700">
          Aceite do participante (como e quando ele concordou)
          <textarea rows={2} value={consent} onChange={(e) => setConsent(e.target.value)} className={inputClass} required />
        </label>
        <label className="block text-xs font-semibold text-stone-700">
          Motivo
          <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass} required />
        </label>
        {error && <p className="text-xs font-medium text-red-700">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold text-stone-700">
            Cancelar
          </button>
          <button type="submit" disabled={saving} className="rounded-xl bg-[#5B1422] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
            {saving ? 'Transferindo...' : 'Confirmar transferência'}
          </button>
        </div>
      </form>
    </div>
  );
}
