'use server';

import { canWriteCampaignControls, isCampaignAdminEnabled, isCampaignCutoverReady } from '@/lib/commercial/campaign-controls';
import { revalidatePath } from 'next/cache';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { resolveCanonicalAdminTenant } from '@/lib/admin/admin-tenant-context';
import {
  getCommercialCampaignByCode,
  listCampaignExceptions,
  PEDRA_FUNDAMENTAL_CAMPAIGN_CODE,
  type CampaignExceptionRecord,
  type CommercialCampaignStatus,
  type CommercialCampaignSummary,
} from '@/lib/commercial/campaign-availability-service';

async function requirePlatformAdmin() {
  const { user, tenantId } = await resolveCanonicalAdminTenant();
  const supabase = createServiceRoleClient();
  if (!supabase) throw new Error('Cliente de campanhas indisponível.');
  return { supabase, user, tenantId };
}

export async function getPedraFundamentalCampaignAdminStateAction(): Promise<{
  success: boolean;
  campaign?: CommercialCampaignSummary;
  exceptions?: CampaignExceptionRecord[];
  controlsWritable?: boolean;
  error?: string;
}> {
  try {
    const { supabase, tenantId } = await requirePlatformAdmin();
    const [campaign, exceptions, controlsWritable] = await Promise.all([
      getCommercialCampaignByCode(supabase, tenantId, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE),
      isCampaignAdminEnabled() ? listCampaignExceptions(supabase, tenantId, PEDRA_FUNDAMENTAL_CAMPAIGN_CODE) : [],
      canWriteCampaignControls() && isCampaignCutoverReady(supabase),
    ]);
    return { success: true, campaign, exceptions, controlsWritable };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Falha ao carregar campanha.' };
  }
}

export async function updateCampaignStatusAdminAction(input: {
  campaignCode?: string;
  status: Extract<CommercialCampaignStatus, 'active' | 'paused' | 'ended'>;
  reason?: string;
  confirmed?: boolean;
}): Promise<{ success: boolean; campaign?: CommercialCampaignSummary; error?: string }> {
  try {
    if (!canWriteCampaignControls()) return { success: false, error: 'Controles administrativos de campanha desativados.' };
    const { supabase, user, tenantId } = await requirePlatformAdmin();
    if (!(await isCampaignCutoverReady(supabase))) return { success: false, error: 'Transição de campanha em andamento.' };
    const code = input.campaignCode || PEDRA_FUNDAMENTAL_CAMPAIGN_CODE;
    if (code !== PEDRA_FUNDAMENTAL_CAMPAIGN_CODE) return { success: false, error: 'Campanha inválida.' };
    if (!['active', 'paused', 'ended'].includes(input.status)) {
      return { success: false, error: 'Status inválido.' };
    }

    const current = await getCommercialCampaignByCode(supabase, tenantId, code);
    if (!current.id) {
      return { success: false, error: 'Tabela commercial_campaigns não inicializada neste ambiente.' };
    }

    if ((current.status === 'ended' || input.status === 'ended') && current.status !== input.status && input.confirmed !== true) {
      return { success: false, error: 'Confirme a alteração da campanha.' };
    }
    if (current.status === 'ended' && input.status === 'active' && (input.reason?.trim().length ?? 0) < 10) {
      return { success: false, error: 'Justifique a reativação com pelo menos 10 caracteres.' };
    }
    const { error } = await supabase.rpc('set_pedra_campaign_status', {
      p_tenant_id: tenantId, p_campaign_id: current.id, p_actor_id: user.id,
      p_expected: current.status, p_status: input.status, p_confirmed: input.confirmed === true,
      p_reason: input.reason?.trim() || null,
    });
    if (error) return { success: false, error: 'Não foi possível alterar a campanha. Atualize a página e confira o status.' };

    revalidatePath('/admin/planos');
    revalidatePath('/admin/campanhas');
    revalidatePath('/admin/empresas/nova');
    const updated = await getCommercialCampaignByCode(supabase, tenantId, code);
    return { success: true, campaign: updated };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Falha ao atualizar status da campanha.' };
  }
}

export async function grantCampaignExceptionAdminAction(input: {
  campaignCode?: string;
  businessId?: string | null;
  leadId?: string | null;
  targetDocument?: string | null;
  targetEmail?: string | null;
  justification: string;
  expiresInDays?: number;
}): Promise<{ success: boolean; exceptionId?: string; error?: string }> {
  try {
    if (!canWriteCampaignControls()) return { success: false, error: 'Controles administrativos de campanha desativados.' };
    const { supabase, user, tenantId } = await requirePlatformAdmin();
    if (!(await isCampaignCutoverReady(supabase))) return { success: false, error: 'Transição de campanha em andamento.' };
    const justification = String(input.justification || '').trim();
    if (justification.length < 10) {
      return { success: false, error: 'Informe uma justificativa com pelo menos 10 caracteres.' };
    }

    const doc = String(input.targetDocument || '').replace(/\D/g, '') || null;
    const email = String(input.targetEmail || '').trim().toLowerCase() || null;
    const businessId = input.businessId?.trim() || null;
    const leadId = input.leadId?.trim() || null;
    if (doc && ![11,14].includes(doc.length)) return { success: false, error: 'Informe um CPF ou CNPJ com tamanho válido.' };
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { success: false, error: 'Informe um e-mail válido.' };


    if (!businessId && !leadId && !doc && !email) {
      return { success: false, error: 'Vincule a exceção a uma empresa, lead, CPF/CNPJ ou e-mail específico.' };
    }

    const code = input.campaignCode || PEDRA_FUNDAMENTAL_CAMPAIGN_CODE;
    if (code !== PEDRA_FUNDAMENTAL_CAMPAIGN_CODE) return { success: false, error: 'Campanha inválida.' };
    const campaign = await getCommercialCampaignByCode(supabase, tenantId, code);
    if (!campaign.id) {
      return { success: false, error: 'Campanha não encontrada no banco.' };
    }

    const expiresAt =
      input.expiresInDays && input.expiresInDays > 0
        ? new Date(Date.now() + input.expiresInDays * 86400_000).toISOString()
        : null;

    const { data: inserted, error } = await (supabase as any)
      .from('commercial_campaign_exceptions')
      .insert({
        tenant_id: tenantId,
        campaign_id: campaign.id,
        business_id: businessId,
        lead_id: leadId,
        target_document: doc,
        target_email: email,
        justification,
        status: 'authorized',
        authorized_by: user.id,
        expires_at: expiresAt,
      })
      .select('id')
      .single();

    if (error || !inserted) {
      return { success: false, error: error?.message || 'Erro ao registrar exceção.' };
    }

    revalidatePath('/admin/planos');
    revalidatePath('/admin/campanhas');
    revalidatePath('/admin/empresas/nova');
    return { success: true, exceptionId: inserted.id };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Falha ao autorizar exceção.' };
  }
}

export async function revokeCampaignExceptionAdminAction(
  exceptionId: string,
  _reason?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    if (!canWriteCampaignControls()) return { success: false, error: 'Controles administrativos de campanha desativados.' };
    const { supabase, user, tenantId } = await requirePlatformAdmin();
    if (!(await isCampaignCutoverReady(supabase))) return { success: false, error: 'Transição de campanha em andamento.' };
    const { data, error } = await (supabase as any)
      .from('commercial_campaign_exceptions')
      .update({
        status: 'revoked',
        revoked_by: user.id,
        revoked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', exceptionId)
      .eq('tenant_id', tenantId)
      .eq('status', 'authorized').select('id').maybeSingle();

    if (error || !data) return { success: false, error: 'Autorização não encontrada ou já indisponível.' };

    revalidatePath('/admin/planos');
    revalidatePath('/admin/campanhas');
    revalidatePath('/admin/empresas/nova');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Falha ao revogar exceção.' };
  }
}

