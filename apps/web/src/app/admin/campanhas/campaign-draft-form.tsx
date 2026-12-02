'use client';

import { useActionState } from 'react';
import { createCampaignDraftAction, publishCampaignDraftAction, type listCampaignDraftsAction } from '@/app/actions/commercial-campaigns';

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

type CampaignDraft = Awaited<ReturnType<typeof listCampaignDraftsAction>>['drafts'][number];

function draftDate(value: string | null) {
  return value ? new Date(Date.parse(value) - 3 * 60 * 60 * 1000).toISOString().slice(0, 10) : '';
}

export function CampaignDraftForm({ draft, readOnly = false }: { draft?: CampaignDraft; readOnly?: boolean }) {
  const [state, action, pending] = useActionState(createCampaignDraftAction, { success: false, message: '' });
  const [publication, publish, publishing] = useActionState(publishCampaignDraftAction, { success: false, message: '' });
  const inputClass = 'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm';
  const defaults = draft && {
    name: draft.name,
    payInFull: (draft.pay_in_full_cents / 100).toFixed(2).replace('.', ','),
    installmentTotal: (draft.installment_total_cents / 100).toFixed(2).replace('.', ','),
    installments: draft.installments_max,
    durationMonths: draft.contract_duration_months,
    maxRedemptions: draft.max_redemptions ?? '',
    startsAt: draftDate(draft.starts_at),
    endsAt: draftDate(draft.ends_at),
  };
  return (
    <details className="rounded-2xl border border-stone-200 bg-white p-5">
      <summary className="cursor-pointer font-semibold text-[#3B0B14]">{draft ? draft.name : 'Nova campanha'}</summary>
      <form action={action} className="mt-4 space-y-4">
        {draft && <input type="hidden" name="draftId" value={draft.id} />}
        <p className="text-sm text-stone-600">
          {draft && draft.status !== 'draft'
            ? 'Condições registradas na publicação. As datas seguem o horário de Brasília.'
            : 'O rascunho fica visível apenas na administração. As datas seguem o horário de Brasília.'}
        </p>
        <fieldset disabled={pending || readOnly} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Plano
            <select className={inputClass} name="planCode" required defaultValue={draft?.plan_code ?? ''}>
              <option value="" disabled>Selecione um plano</option>
              <option value="esquadro">Esquadro</option>
              <option value="compasso">Compasso</option>
              <option value="acacia">Acácia</option>
            </select>
          </label>
          {fields.map(({ name, label, ...input }) => (
            <label key={name} className="text-sm font-medium">
              {label}
              <input {...input} className={inputClass} name={name} defaultValue={defaults?.[name]} required />
            </label>
          ))}
          <label className="text-sm font-medium">
            Descrição opcional
            <textarea className={inputClass} name="description" maxLength={500} defaultValue={draft?.description ?? ''} />
          </label>
        </fieldset>
        {!readOnly && (
          <button type="submit" disabled={pending} className="rounded-lg bg-[#4B161B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {pending ? 'Salvando…' : draft ? 'Salvar alterações' : 'Criar rascunho'}
          </button>
        )}
        {state.message && <p role={state.success ? 'status' : 'alert'} className="text-sm">{state.message}</p>}
      </form>
      {draft?.status === 'draft' && !readOnly && (
        <form action={publish} className="mt-5 space-y-3 border-t border-stone-200 pt-4">
          <input type="hidden" name="draftId" value={draft.id} />
          <label className="block text-sm font-medium">
            Canal de publicação
            <select name="visibility" className={inputClass} required defaultValue="">
              <option value="" disabled>Selecione um canal</option>
              <option value="public">Pública no Anunciar</option>
              <option value="private_link">Restrita ao link de convite</option>
            </select>
          </label>
          <p className="text-sm text-stone-600">A publicação registra o canal e libera a oferta com os dados já salvos (preço, parcelas, vigência e vagas).</p>
          <button type="submit" disabled={pending || publishing} className="rounded-lg bg-[#4B161B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {publishing ? 'Publicando…' : 'Publicar campanha'}
          </button>
          {publication.message && <p role={publication.success ? 'status' : 'alert'} className="text-sm">{publication.message}</p>}
        </form>
      )}
    </details>
  );
}
