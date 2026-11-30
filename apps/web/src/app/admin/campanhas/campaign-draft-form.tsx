'use client';

import { useActionState } from 'react';
import { createCampaignDraftAction } from '@/app/actions/commercial-campaigns';

const fields = [
  { name: 'name', label: 'Nome da campanha', type: 'text', maxLength: 100 },
  { name: 'payInFull', label: 'Preço à vista (R$)', type: 'text', inputMode: 'decimal' },
  { name: 'installmentTotal', label: 'Total parcelado (R$)', type: 'text', inputMode: 'decimal' },
  { name: 'installments', label: 'Número de parcelas', type: 'number', min: 1 },
  { name: 'durationMonths', label: 'Vigência contratual (meses)', type: 'number', min: 1 },
  { name: 'maxRedemptions', label: 'Limite de adesões', type: 'number', min: 1 },
  { name: 'startsAt', label: 'Início previsto', type: 'date' },
  { name: 'endsAt', label: 'Fim previsto', type: 'date' },
] as const;

export function CampaignDraftForm() {
  const [state, action, pending] = useActionState(createCampaignDraftAction, { success: false, message: '' });
  const inputClass = 'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm';
  return (
    <details className="rounded-2xl border border-stone-200 bg-white p-5">
      <summary className="cursor-pointer font-semibold text-[#3B0B14]">Nova campanha</summary>
      <form action={action} className="mt-4 space-y-4">
        <p className="text-sm text-stone-600">O rascunho fica visível apenas na administração e não aceita adesões. As datas seguem o horário de Brasília.</p>
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Plano
            <select className={inputClass} name="planCode" required defaultValue="">
              <option value="" disabled>Selecione um plano</option>
              <option value="esquadro">Esquadro</option>
              <option value="compasso">Compasso</option>
              <option value="acacia">Acácia</option>
            </select>
          </label>
          {fields.map(({ name, label, ...input }) => (
            <label key={name} className="text-sm font-medium">
              {label}
              <input {...input} className={inputClass} name={name} required />
            </label>
          ))}
          <label className="text-sm font-medium">
            Descrição opcional
            <textarea className={inputClass} name="description" maxLength={500} />
          </label>
        </fieldset>
        <button type="submit" disabled={pending} className="rounded-lg bg-[#4B161B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? 'Salvando…' : 'Criar rascunho'}
        </button>
        {state.message && <p role={state.success ? 'status' : 'alert'} className="text-sm">{state.message}</p>}
      </form>
    </details>
  );
}
