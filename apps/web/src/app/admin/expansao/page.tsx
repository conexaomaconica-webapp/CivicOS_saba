import type { Metadata } from 'next';
import React from 'react';
import { getExpansionAdminOverview } from '@/lib/expansion/admin-expansion-service';
import { ExpansionAdminClient } from '@/components/admin/ExpansionAdminClient';
import { appUrl } from '@/lib/seo/app-url';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin — Expansão Regional | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function AdminExpansaoPage() {
  const overview = await getExpansionAdminOverview();
  const publicBaseUrl = appUrl('').replace(/\/+$/, '');

  return (
    <ExpansionAdminClient
      initialOverview={overview}
      publicBaseUrl={publicBaseUrl || 'https://www.conexaomaconica.com.br'}
    />
  );
}

