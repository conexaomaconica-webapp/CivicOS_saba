import { Award } from 'lucide-react';
import type {
  CampaignExceptionRecord,
  CommercialCampaignSummary,
} from '@/lib/commercial/campaign-availability-service';

interface PedraCampaignControlCardProps {
  initialCampaign: CommercialCampaignSummary;
  initialExceptions: CampaignExceptionRecord[];
}

const STATUS_LABEL: Record<CommercialCampaignSummary['status'], string> = {
  draft: 'Rascunho',
  scheduled: 'Agendada',
  active: 'Ativa',
  paused: 'Pausada',
  ended: 'Encerrada',
  archived: 'Arquivada',
};

export function PedraCampaignControlCard({
  initialCampaign: campaign,
  initialExceptions: exceptions,
}: PedraCampaignControlCardProps) {
  const confirmed = campaign.source === 'database';
  return (
    <section className="space-y-4 rounded-2xl border border-amber-900/25 bg-[#faf6ed] p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3B0B14] text-[#C9A227]">
          <Award className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-[#3B0B14]">{campaign.name}</h2>
            <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
              {confirmed ? STATUS_LABEL[campaign.status] ?? 'Estado indisponível' : 'Estado indisponível'}
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-600">
            {confirmed
              ? 'Esta tela permite consultar a campanha. Alterações e novas exceções estão indisponíveis por aqui.'
              : 'Não foi possível confirmar o estado da campanha. Tente atualizar a página.'}
          </p>
        </div>
      </div>
      {confirmed && (
        <div className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
          <h3 className="text-xs font-bold text-stone-700">Exceções recentes ({exceptions.length})</h3>
          {exceptions.length > 0 && (
            <ul className="space-y-2 text-xs text-stone-700">
              {exceptions.map((item) => (
                <li key={item.id}>
                  {item.targetEmail || item.targetDocument || 'Vínculo administrativo'} · {item.status}
                  <p>{item.justification}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
