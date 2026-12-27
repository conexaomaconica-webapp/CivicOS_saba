import { notFound } from 'next/navigation';
import { requireCrmPilotActor } from '@/lib/commercial/crm-pilot-access';
import type { Metadata } from 'next';
import { listCommercialAgendaAction } from '@/lib/commercial/agenda-dashboard-service';
import { CommercialAgendaClient } from './agenda-client';

export const metadata: Metadata = {
  title: 'Agenda Comercial | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function CommercialAgendaPage() {
  try { await requireCrmPilotActor(); } catch { notFound(); }
  const res = await listCommercialAgendaAction({ scope: 'mine', status: 'all' });

  return (
    <CommercialAgendaClient
      initialItems={res.success ? res.items || [] : []}
      initialError={!res.success ? res.error || 'Erro ao carregar agenda comercial.' : null}
    />
  );
}

