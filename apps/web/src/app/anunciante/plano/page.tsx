import React from 'react';
import { redirect } from 'next/navigation';
import { createServerSideClient } from '@/lib/supabase/server';
import { getAdvertiserPlanBillingDTOAction } from '@/lib/advertiser/advertiser-billing-service';
import { getAdvertiserFeaturesAction } from '@/lib/advertiser/advertiser-entitlements';
import { resolveAdvertiserPortalContext } from '@/lib/advertiser/advertiser-access';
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
  let currentUserId: string | null = null;
  const supabase = await createServerSideClient();
  try {
    const { data } = await supabase.auth.getUser();
    currentUserId = data?.user?.id ?? null;
  } catch {
    currentUserId = null;
  }

  if (!currentUserId) {
    redirect('/login?redirect=%2Fanunciante%2Fplano');
  }

  const resolvedParams = searchParams ? await searchParams : undefined;
  const businessId = resolvedParams?.businessId;

  const [dto, ctx] = await Promise.all([
    getAdvertiserPlanBillingDTOAction(businessId),
    resolveAdvertiserPortalContext(supabase, currentUserId, businessId),
  ]);
  const [support, features] = await Promise.all([
    getPublicSupportContact(ctx.business?.tenant_id ?? null),
    dto.plan && dto.business ? getAdvertiserFeaturesAction(dto.business.id) : Promise.resolve(null),
  ]);

  return <AdvertiserPlanClient data={dto} supportWhatsapp={support.whatsapp} limits={features?.limits ?? null} />;
}
