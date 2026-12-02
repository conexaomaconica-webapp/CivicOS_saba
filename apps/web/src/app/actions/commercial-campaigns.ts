'use server';

import { randomUUID } from 'node:crypto';
import { parseCampaignDraft } from '@/lib/commercial/campaign-draft';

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

    if (current.status !== input.status && (input.status === 'active' || input.status === 'ended') && input.confirmed !== true) {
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
type CampaignDraftState = { success: boolean; message: string };

export async function listCampaignDraftsAction() {
  try {
    const { supabase, tenantId } = await requirePlatformAdmin();
    const { data, error } = await supabase.from('commercial_campaigns')
      .select('id,name,plan_code,description,pay_in_full_cents,installment_total_cents,installments_max,contract_duration_months,max_redemptions,starts_at,ends_at,status,visibility').eq('tenant_id', tenantId)
      .in('status', ['draft', 'scheduled', 'active'])
      .neq('code', PEDRA_FUNDAMENTAL_CAMPAIGN_CODE).order('created_at', { ascending: false }).limit(50);
    return { drafts: data ?? [], error: error ? 'Não foi possível carregar os rascunhos.' : null };
  } catch {
    return { drafts: [], error: 'Não foi possível carregar os rascunhos.' };
  }
}

export async function publishCampaignDraftAction(
  _previous: CampaignDraftState, form: FormData,
): Promise<CampaignDraftState> {
  const id = form.get('draftId');
  const visibility = form.get('visibility');
  if (typeof id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)
    || (visibility !== 'public' && visibility !== 'private_link')) {
    return { success: false, message: 'Selecione o canal de publicação da campanha.' };
  }
  try {
    const { supabase, user, tenantId } = await requirePlatformAdmin();
    if (!canWriteCampaignControls() || !(await isCampaignCutoverReady(supabase))) {
      return { success: false, message: 'Publicação de campanhas indisponível neste ambiente.' };
    }
    const { data: draft, error: readError } = await supabase.from('commercial_campaigns')
      .select('starts_at,ends_at,updated_at,pay_in_full_cents,installment_total_cents,max_redemptions,redeemed_count')
      .eq('tenant_id', tenantId).eq('id', id).eq('status', 'draft')
      .neq('code', PEDRA_FUNDAMENTAL_CAMPAIGN_CODE).maybeSingle();
    if (readError || !draft) return { success: false, message: 'Rascunho indisponível para publicação.' };

    const now = new Date();
    const starts = Date.parse(draft.starts_at);
    const ends = Date.parse(draft.ends_at ?? '');
    if (!Number.isFinite(starts) || !Number.isFinite(ends) || ends <= now.getTime() || ends < starts) {
      return { success: false, message: 'Salve um período válido com fim no futuro antes de publicar.' };
    }
    if (draft.pay_in_full_cents <= 0 || draft.installment_total_cents <= 0) {
      return { success: false, message: 'Informe valores maiores que zero antes de publicar.' };
    }
    if (draft.max_redemptions !== null && draft.redeemed_count >= draft.max_redemptions) {
      return { success: false, message: 'A campanha precisa ter vagas disponíveis para publicação.' };
    }
    const { data: updated, error } = await supabase.from('commercial_campaigns')
      .update({ status: 'active', visibility, updated_by: user.id, updated_at: now.toISOString() })
      .eq('tenant_id', tenantId).eq('id', id).eq('status', 'draft')
      .eq('updated_at', draft.updated_at).neq('code', PEDRA_FUNDAMENTAL_CAMPAIGN_CODE)
      .gt('ends_at', now.toISOString()).select('id').maybeSingle();
    if (error || !updated) return { success: false, message: 'Não foi possível publicar. Atualize a página e confira o rascunho.' };

    revalidatePath('/admin/campanhas');
    revalidatePath('/anunciar');
    return { success: true, message: starts > now.getTime() ? 'Publicação agendada.' : 'Campanha publicada.' };
  } catch {
    return { success: false, message: 'Não foi possível publicar o rascunho.' };
  }
}

export async function createCampaignDraftAction(
  _previous: CampaignDraftState, data: FormData,
): Promise<CampaignDraftState> {
  try {
    const { supabase, user, tenantId } = await requirePlatformAdmin();
    if (!canWriteCampaignControls() || !(await isCampaignCutoverReady(supabase))) {
      return { success: false, message: 'Cadastro de campanhas indisponível neste ambiente.' };
    }
    const draft = parseCampaignDraft(data);
    if (!draft) {
      return { success: false, message: 'Confira o plano, os valores, o limite e as datas informadas.' };
    }
    const values = {
      name: draft.name,
      description: draft.description || null,
      plan_code: draft.planCode,
      pay_in_full_cents: draft.payInFull,
      installment_total_cents: draft.installmentTotal,
      installments_max: draft.installments,
      contract_duration_months: draft.durationMonths,
      max_redemptions: draft.maxRedemptions,
      starts_at: draft.startsAt + 'T00:00:00-03:00',
      ends_at: draft.endsAt + 'T23:59:59.999-03:00',
      updated_by: user.id,
    };
    const id = data.get('draftId');
    if (id !== null) {
      if (typeof id !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
        return { success: false, message: 'Rascunho inválido.' };
      }
      const { data: updated, error } = await supabase.from('commercial_campaigns')
        .update({ ...values, updated_at: new Date().toISOString() })
        .eq('tenant_id', tenantId).eq('id', id).eq('status', 'draft')
        .neq('code', PEDRA_FUNDAMENTAL_CAMPAIGN_CODE)
        .select('id').maybeSingle();
      if (error || !updated) return { success: false, message: 'Não foi possível salvar o rascunho.' };
      revalidatePath('/admin/campanhas');
      return { success: true, message: 'Rascunho atualizado.' };
    }
    const { error } = await supabase.from('commercial_campaigns').insert({
      ...values,
      tenant_id: tenantId,
      code: 'CAMPANHA_' + randomUUID().toUpperCase(),
      status: 'draft',
      visibility: 'admin_only',
      recognition_key: null,
      allow_pending_completion: false,
      allow_admin_exception: false,
      created_by: user.id,
    });
    if (error) return { success: false, message: 'Não foi possível criar o rascunho.' };
    revalidatePath('/admin/campanhas');
    return { success: true, message: 'Campanha criada em rascunho.' };
  } catch {
    return { success: false, message: 'Não foi possível criar o rascunho.' };
  }
}
