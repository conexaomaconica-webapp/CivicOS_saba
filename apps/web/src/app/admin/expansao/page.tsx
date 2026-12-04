import type { Metadata } from 'next';
import React from 'react';
import { redirect } from 'next/navigation';
import { getExpansionAdminOverview } from '@/lib/expansion/admin-expansion-service';
import { ExpansionAdminClient } from '@/components/admin/ExpansionAdminClient';
import { appUrl } from '@/lib/seo/app-url';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Admin — Expansão Regional | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function AdminExpansaoPage() {
  let overview;
  try {
    overview = await getExpansionAdminOverview();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro desconhecido';
    if (message.startsWith('UNAUTHORIZED:')) {
      redirect('/login?next=/admin/expansao');
    }
    return (
      <div className="mx-auto max-w-2xl my-12 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900 space-y-2">
        <h1 className="font-serif text-lg font-bold">Não foi possível carregar Admin — Expansão Regional</h1>
        <p className="text-xs text-rose-800">{message}</p>
      </div>
    );
  }

  const publicBaseUrl = appUrl('').replace(/\/+$/, '');

  return (
    <ExpansionAdminClient
      initialOverview={overview}
      publicBaseUrl={publicBaseUrl || 'https://www.conexaomaconica.com.br'}
    />
  );
}

