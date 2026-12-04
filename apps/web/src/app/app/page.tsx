import type { Metadata } from 'next';
import React from 'react';
import { appUrl } from '@/lib/seo/app-url';
import { StructuredData } from '@/components/seo/StructuredData';
import { APP_OFFICIAL_LINKS } from '@/lib/apps/app-download-config';
import { AppDownloadView } from '@/components/apps/AppDownloadView';
import '@/styles/directory-home.css';

const CANONICAL_URL = appUrl(APP_OFFICIAL_LINKS.canonicalPath);

export const metadata: Metadata = {
  title: 'Baixe o App Conexão Maçônica | Android e iOS',
  description:
    'Baixe o aplicativo Conexão Maçônica e encontre empresas, profissionais, benefícios, eventos e novas oportunidades.',
  alternates: {
    canonical: CANONICAL_URL,
  },
  openGraph: {
    title: 'Baixe o App Conexão Maçônica | Android e iOS',
    description:
      'Baixe o aplicativo Conexão Maçônica e encontre empresas, profissionais, benefícios, eventos e novas oportunidades.',
    url: CANONICAL_URL,
    siteName: 'Conexão Maçônica',
    locale: 'pt_BR',
    type: 'website',
    images: [
      {
        url: appUrl('/app/opengraph-image'),
        width: 1200,
        height: 630,
        alt: 'Baixe o App Conexão Maçônica — Android e iOS',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Baixe o App Conexão Maçônica | Android e iOS',
    description:
      'Baixe o aplicativo Conexão Maçônica e encontre empresas, profissionais, benefícios, eventos e novas oportunidades.',
    images: [appUrl('/app/opengraph-image')],
  },
};

export default function AppDownloadLandingPage() {
  const softwareAppsSchema = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Conexão Maçônica',
      operatingSystem: 'ANDROID',
      applicationCategory: 'BusinessApplication',
      downloadUrl: APP_OFFICIAL_LINKS.androidUrl,
      url: CANONICAL_URL,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'BRL',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Conexão Maçônica',
      operatingSystem: 'IOS',
      applicationCategory: 'BusinessApplication',
      downloadUrl: APP_OFFICIAL_LINKS.iosUrl,
      url: CANONICAL_URL,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'BRL',
      },
    },
  ];

  return (
    <>
      <StructuredData schema={softwareAppsSchema} />
      <AppDownloadView canonicalUrl={CANONICAL_URL} />
    </>
  );
}

