import React from 'react';
import type { Metadata } from 'next';
import { getAdminSmartRotationOverviewAction } from '@/lib/directory/smart-rotation-service';
import { VisibilidadeClient } from './visibilidade-client';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Visibilidade e Impulsionamento · Administração | Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function AdminVisibilidadePage() {
  const result = await getAdminSmartRotationOverviewAction();

  if (!result.success || !result.data) {
    return (
      <div className="p-8 max-w-4xl mx-auto">
        <div className="p-6 rounded-3xl bg-rose-50 border border-rose-200 text-rose-950 space-y-3">
          <h2 className="text-lg font-bold">Acesso restrito a Visibilidade e Impulsionamento</h2>
          <p className="text-sm text-rose-800">{result.error || 'Acesso não autorizado.'}</p>
        </div>
      </div>
    );
  }

  return <VisibilidadeClient initialOverview={result.data} />;
}

