import type { Metadata } from 'next';
import React from 'react';
import { notFound } from 'next/navigation';
import {
  EXPANSION_BAHIA_CONFIG,
  isExpansionDemoEnvironment,
  isExpansionLandingEnabled,
  resolveExpansionRuntimeConfig,
} from '@/lib/expansion/expansion-config';
import { loadExpansionPublicData } from '@/lib/expansion/expansion-data-server';
import { isAdvertiseLandingEnabled } from '@/lib/billing/advertise-landing';
import { appUrl } from '@/lib/seo/app-url';
import { StructuredData } from '@/components/seo/StructuredData';
import { ExpansionPageView } from '@/components/expansao/ExpansionPageView';
import '@/styles/directory-home.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  if (!isExpansionLandingEnabled()) {
    return {
      robots: { index: false, follow: false },
    };
  }

  const canonical = appUrl('/expansao');
  const title = 'Conexão Maçônica | Expansão Nacional — Novas cidades, novas conexões';
  const description =
    'Conheça a Conexão Maçônica, uma plataforma de empresas, profissionais, Lojas Maçônicas, benefícios e oportunidades para a família maçônica em todo o Brasil.';
  return {
    title,
    description,
    robots: { index: false, follow: false },
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: 'Conexão Maçônica',
      locale: 'pt_BR',
      type: 'website',
      images: [
        {
          url: appUrl('/expansao/opengraph-image?v=2'),
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [appUrl('/expansao/opengraph-image?v=2')],
    },
  };
}

export default async function ExpansaoPage() {
  if (!isExpansionLandingEnabled()) {
    notFound();
  }

  const isDemoEnv = isExpansionDemoEnvironment();
  const { plans, partners, editorialOverrides } = await loadExpansionPublicData(isDemoEnv);
  const runtimeConfig = resolveExpansionRuntimeConfig(EXPANSION_BAHIA_CONFIG, editorialOverrides);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: runtimeConfig.initiativeName,
    description:
      'Apresentação institucional do projeto de expansão da Conexão Maçônica.',
    url: appUrl('/expansao'),
    isPartOf: {
      '@type': 'WebSite',
      name: 'Conexão Maçônica',
      url: appUrl('/'),
    },
  };

  return (
    <>
      <StructuredData schema={jsonLd} />
      <ExpansionPageView
        config={runtimeConfig}
        isDemoEnvironment={isDemoEnv}
        advertiseEnabled={isAdvertiseLandingEnabled()}
        plans={plans}
        partners={partners}
      />
    </>
  );
}

