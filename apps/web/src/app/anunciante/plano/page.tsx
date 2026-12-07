import React from 'react';
import { redirect } from 'next/navigation';
import { createServerSideClient } from '@/lib/supabase/server';
import { getAdvertiserPlanBillingDTOAction } from '@/lib/advertiser/advertiser-billing-service';
import { getAdvertiserFeaturesAction } from '@/lib/advertiser/advertiser-entitlements';
import { getPublicSupportContact } from '@/lib/directory/support-contact-server';
import AdvertiserPlanClient from './plan-client';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Meu Plano & Assinatura · Portal do Anunciante | Conexão Maçônica',
};

export default async function AdvertiserPlanPage({
  searchParams,
}: {
  searchParams?: Promise<{ businessId?: string }>;
}) {
  let isUserAuthenticated: boolean;

  try {
    const supabase = await createServerSideClient();
    const { data } = await supabase.auth.getUser();
    isUserAuthenticated = Boolean(data?.user);
  } catch {
    isUserAuthenticated = false;
  }

  if (!isUserAuthenticated) {
    redirect('/login?redirect=%2Fanunciante%2Fplano');
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const businessId = resolvedParams?.businessId;

  const [dto, support] = await Promise.all([
    getAdvertiserPlanBillingDTOAction(businessId),
    getPublicSupportContact(),
  ]);
  const features = dto.plan && dto.business ? await getAdvertiserFeaturesAction(dto.business.id) : null;

  return <AdvertiserPlanClient data={dto} supportWhatsapp={support.whatsapp} limits={features?.limits ?? null} />;
}
