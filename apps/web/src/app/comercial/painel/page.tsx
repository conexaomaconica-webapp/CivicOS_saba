import type { Metadata } from 'next';
import {
  getCommercialDashboardMetricsAction,
  listCommercialAlertsAction,
} from '@/lib/commercial/agenda-dashboard-service';
import { CommercialDashboardClient } from './painel-client';

export const metadata: Metadata = {
  title: 'Painel Comercial | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function CommercialDashboardPage() {
  const [metricsRes, alertsRes] = await Promise.all([
    getCommercialDashboardMetricsAction({ scope: 'consolidated' }),
    listCommercialAlertsAction(),
  ]);

  return (
    <CommercialDashboardClient
      initialMetrics={metricsRes.success ? metricsRes.data || null : null}
      initialAlerts={alertsRes.success ? alertsRes.alerts || [] : []}
      initialError={!metricsRes.success ? metricsRes.error || 'Erro ao carregar painel comercial.' : null}
    />
  );
}

