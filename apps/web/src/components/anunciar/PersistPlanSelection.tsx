'use client';

import { useEffect } from 'react';
import {
  ADVERTISE_CAMPAIGN_COOKIE_NAME,
  ADVERTISE_PLAN_COOKIE_NAME,
  encodeScopedCampaignCookie,
  encodeScopedPlanCookie,
  normalizeSelectedCampaignId,
  normalizeSelectedPlanTier,
} from '@/lib/billing/advertise-landing';

/**
 * Persiste o plano (e campanha pública opcional) validado em cookies de caminho /anunciar, isolados por tenant.
 * Se o visitante iniciar um novo cadastro direto em /anunciar/passo-1 sem ?plan= ou ?campaign=,
 * limpa seleções residuais anteriores para evitar contaminação entre cadastros.
 */
export function PersistPlanSelection({
  planParam,
  campaignParam,
  tenantId,
}: {
  planParam?: string | null;
  campaignParam?: string | null;
  tenantId?: string | null;
}) {
  useEffect(() => {
    const tier = normalizeSelectedPlanTier(planParam);
    if (!tier) {
      document.cookie = `${ADVERTISE_PLAN_COOKIE_NAME}=; Path=/anunciar; Max-Age=0; SameSite=Lax`;
    } else {
      const value = encodeURIComponent(encodeScopedPlanCookie(tenantId, tier));
      document.cookie = `${ADVERTISE_PLAN_COOKIE_NAME}=${value}; Path=/anunciar; Max-Age=86400; SameSite=Lax`;
    }

    const campaignId = normalizeSelectedCampaignId(campaignParam);
    if (!campaignId) {
      document.cookie = `${ADVERTISE_CAMPAIGN_COOKIE_NAME}=; Path=/anunciar; Max-Age=0; SameSite=Lax`;
    } else {
      const value = encodeURIComponent(encodeScopedCampaignCookie(tenantId, campaignId));
      document.cookie = `${ADVERTISE_CAMPAIGN_COOKIE_NAME}=${value}; Path=/anunciar; Max-Age=86400; SameSite=Lax`;
    }
  }, [planParam, campaignParam, tenantId]);

  return null;
}
