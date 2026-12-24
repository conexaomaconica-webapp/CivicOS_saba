import React from 'react';
import type { Metadata } from 'next';
import { getPublicBolaoCampaign } from '@/lib/bolao/bolao-service';
import { BolaoPublicClient } from './bolao-client';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata(): Promise<Metadata> {
  const { campaign } = await getPublicBolaoCampaign();
  const isDraft = !campaign || campaign.status === 'draft';
  return {
    title: 'Bolão Conexão entre Irmãos — Mega da Virada | Conexão Maçônica',
    description:
      'Um convite aos irmãos para participar de um bolão organizado com a lotérica parceira da Conexão Maçônica.',
    robots: isDraft ? { index: false, follow: false } : { index: true, follow: true },
  };
}

export default async function BolaoDaViradaPage() {
  const { campaign } = await getPublicBolaoCampaign();

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#2A1419]">
      <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        {!campaign ? (
          <div className="rounded-2xl border border-[#E8DEC8] bg-white p-8 text-center shadow-sm">
            <h1 className="text-2xl font-bold text-[#5B1422]">Bolão Conexão entre Irmãos</h1>
            <p className="mt-2 text-sm text-[#6B5459]">
              As informações desta campanha ainda estão sendo preparadas. Volte em breve.
            </p>
          </div>
        ) : (
          <BolaoPublicClient campaign={campaign} />
        )}
      </main>

      <footer className="mt-12 border-t border-[#E8DEC8] bg-white py-6 text-center text-xs text-[#7A6267]">
        <div className="mx-auto max-w-4xl px-4">
          <p>
            Conexão Maçônica — Página informativa e de cadastro. Pagamentos recebidos diretamente pela casa lotérica
            parceira, responsável pela conferência e pelo registro oficial das apostas.
          </p>
        </div>
      </footer>
    </div>
  );
}

