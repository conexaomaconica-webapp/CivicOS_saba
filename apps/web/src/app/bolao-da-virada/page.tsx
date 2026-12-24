import React from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import { getPublicBolaoCampaign } from '@/lib/bolao/bolao-service';
import { BolaoPublicClient } from './bolao-client';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function generateMetadata(): Promise<Metadata> {
  const { campaign } = await getPublicBolaoCampaign();
  const isDraft = !campaign || campaign.status === 'draft';
  const title = 'Bolão Conexão entre Irmãos — Mega da Virada 2026';
  const description =
    'Escolha uma ou mais cotas de R$ 50 e participe com a Trevo Loterias, parceira da Conexão Maçônica. Pagamento via Pix diretamente à lotérica.';
  const shareImage = campaign?.share_image_url || null;
  const canonicalUrl = 'https://www.conexaomaconica.com.br/bolao-da-virada';

  return {
    title: `${title} | Conexão Maçônica`,
    description,
    robots: isDraft ? { index: false, follow: false } : { index: true, follow: true },
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      url: canonicalUrl,
      siteName: 'Conexão Maçônica',
      title,
      description,
      type: 'website',
      locale: 'pt_BR',
      ...(shareImage
        ? {
            images: [
              {
                url: shareImage,
                width: 1200,
                height: 630,
                alt: title,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      ...(shareImage ? { images: [shareImage] } : {}),
    },
  };
}

export default async function BolaoDaViradaPage() {
  const { campaign } = await getPublicBolaoCampaign();

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#2A1419]">
      <div className="w-full border-b border-[#C69B3A]/45 bg-[#3B0B14] py-4 shadow-sm sm:py-5">
        <div className="mx-auto flex max-w-4xl items-center justify-center px-4">
          <Image
            src="/logoconexao_red.png"
            alt="Conexão Maçônica"
            width={280}
            height={112}
            className="h-20 w-auto object-contain sm:h-24"
            priority
          />
        </div>
      </div>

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

