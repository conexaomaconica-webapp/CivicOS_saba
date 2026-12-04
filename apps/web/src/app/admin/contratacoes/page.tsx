import type { Metadata } from 'next';
import React from 'react';
import { getAdminContractingFunnel } from '@/lib/admin/admin-contracting-funnel-service';
import { AdminContractingFunnelClient } from '@/components/admin/AdminContractingFunnelClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin — Contratações | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function AdminContratacoesPage() {
  const data = await getAdminContractingFunnel();
  return <AdminContractingFunnelClient data={data} />;
}

