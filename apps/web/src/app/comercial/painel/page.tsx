import { notFound } from 'next/navigation';
import { requireCrmPilotActor } from '@/lib/commercial/crm-pilot-access';
import type { Metadata } from 'next';
import {
  getCommercialDashboardMetricsAction,
  listCommercialAlertsAction,
} from '@/lib/commercial/agenda-dashboard-service';
import { listPendingProtectionExtensionsAction } from '@/lib/commercial/protection-service';
import { CommercialDashboardClient } from './painel-client';

export const metadata: Metadata = {
  title: 'Painel Comercial | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function CommercialDashboardPage() {
  try { await requireCrmPilotActor(); } catch { notFound(); }
  const [metricsRes, alertsRes, extRes] = await Promise.all([
    getCommercialDashboardMetricsAction({ scope: 'consolidated' }),
    listCommercialAlertsAction(),
    listPendingProtectionExtensionsAction(),
  ]);

  return (
    <CommercialDashboardClient
      initialMetrics={metricsRes.success ? metricsRes.data || null : null}
      initialAlerts={alertsRes.success ? alertsRes.alerts || [] : []}
      initialExtensions={extRes.success ? extRes.items || [] : []}
      initialError={!metricsRes.success ? metricsRes.error || 'Erro ao carregar painel comercial.' : null}
    />
  );
}

