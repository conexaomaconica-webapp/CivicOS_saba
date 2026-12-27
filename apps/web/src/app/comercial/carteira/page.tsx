import { notFound } from 'next/navigation';
import { requireCrmPilotActor } from '@/lib/commercial/crm-pilot-access';
import React from 'react';
import type { Metadata } from 'next';
import { isComCrmPortfolioEnvEnabled } from '@/lib/commercial/feature-flag';
import { queryCommercialPortfolioAction } from '@/lib/commercial/portfolio-service';
import { CommercialPortfolioClient } from './carteira-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Carteira Comercial Compartilhada | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function CommercialPortfolioPage() {
  try { await requireCrmPilotActor(); } catch { notFound(); }
  if (!isComCrmPortfolioEnvEnabled()) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
          <h1 className="text-base font-bold text-[#5B1422]">Carteira Comercial Compartilhada (COM-2B)</h1>
          <p className="mt-2">
            Esta funcionalidade encontra-se desativada por padrão (`FEATURE_COM_CRM_PORTFOLIO_ENABLED=false`) até
            homologação e liberação operacional.
          </p>
        </div>
      </div>
    );
  }

  const initial = await queryCommercialPortfolioAction({ page: 1, pageSize: 25 });
  return <CommercialPortfolioClient initialData={initial.data || null} initialError={initial.error || null} />;
}

