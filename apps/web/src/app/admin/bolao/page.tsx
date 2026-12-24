import React from 'react';
import type { Metadata } from 'next';
import { getAdminBolaoOverviewAction } from '@/lib/bolao/bolao-service';
import { BolaoAdminClient } from './bolao-admin-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Bolão da Virada — Admin | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function AdminBolaoPage() {
  const res = await getAdminBolaoOverviewAction();

  if (!res.success || !res.data) {
    return (
      <div className="p-6">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          <p className="font-bold">Não foi possível carregar o painel do Bolão</p>
          <p className="mt-1">{res.error || 'Verifique se a migration 278_bolao_da_virada.sql foi aplicada.'}</p>
        </div>
      </div>
    );
  }

  return <BolaoAdminClient initialData={res.data} />;
}

