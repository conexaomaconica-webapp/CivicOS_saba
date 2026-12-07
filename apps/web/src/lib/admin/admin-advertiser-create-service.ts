'use server';

import { canWriteCampaignControls, isCampaignCutoverReady, isCampaignPreviewReadOnly } from '@/lib/commercial/campaign-controls';

import { createClient } from '@supabase/supabase-js';
import { revalidatePath } from 'next/cache';
import { resolveCanonicalAdminTenant } from './admin-tenant-context';
import { validateEmail, validateName, validatePassword } from '@/lib/auth/validation';
import { sanitizeCnpj, validatePhone } from '@/lib/onboarding/onboarding-validation';
import type { AppDatabase } from '@/types/database-extensions';
import { findInternalProfileByEmail } from '@/lib/member/profile-access-service';
import {
  provisionAuthorizedMembership,
  type AuthorizedMembershipSource,
} from './authorized-membership-provisioning';
import {
  PEDRA_FUNDAMENTAL_CAMPAIGN_CODE,
  validateCampaignEnrollment,
  validateGeneralCampaignForChannel,
  type CampaignVisibility,
} from '@/lib/commercial/campaign-availability-service';

function validateAdminDocument(document: string): string | null {
  const digits = sanitizeCnpj(document);
  if (!digits) {
    return 'Informe o CNPJ ou CPF da empresa/responsável.';
  }
  if (digits.length !== 11 && digits.length !== 14) {
    return 'Documento deve conter 11 dígitos (CPF) ou 14 dígitos (CNPJ).';
  }
  return null;
}

export interface CreateAdminAdvertiserInput {
  tenantId: string;
  responsibleName: string;
  responsibleEmail: string;
  temporaryPassword: string;
  tradingName: string;
  legalName: string;
  cnpj: string;
  phone: string;
  categoryId: string;
  planCode: string;
  campaignId?: string | null;
  expectedCampaignVisibility?: CampaignVisibility;
  paymentCondition?: 'avista_1200' | 'parcelado_4x325' | 'avista' | 'parcelado' | string;
  closingNotes?: string;
}

export interface CreateAdminAdvertiserResult {
  success: boolean;
  businessId?: string;
  temporaryPasswordCreated?: boolean;
  isLaunchPromo?: boolean;
  campaignId?: string;
  error?: string;
}

export async function createAdminAdvertiserAction(
  input: CreateAdminAdvertiserInput,
  context: { membershipSource?: AuthorizedMembershipSource } = {},
): Promise<CreateAdminAdvertiserResult> {
  try {
    if (isCampaignPreviewReadOnly()) return { success: false, error: 'Cadastro indisponível no modo somente leitura.' };
    const { supabase, user: admin, tenantId } = await resolveCanonicalAdminTenant();

    // 1. Resolve primeiro o tenant público canônico do domínio. O perfil de um
    // administrador de plataforma pode pertencer ao tenant global e não deve
    // deslocar novos anunciantes para fora do diretório público.
    const responsibleName = input.responsibleName.trim();
    const responsibleEmail = input.responsibleEmail.trim().toLowerCase();
    const temporaryPassword = input.temporaryPassword;
    const tradingName = input.tradingName.trim();
    const legalName = input.legalName.trim();
    const cnpj = sanitizeCnpj(input.cnpj);
    const phone = input.phone.trim();
    const categoryId = input.categoryId.trim();

    // Reconhece a condição especial de lançamento dos 50 primeiros anunciantes ou campanha geral vinculada
    const rawPlanCode = input.planCode.trim().toLowerCase();
    const isLaunchPromo = rawPlanCode === 'acacia_pedra_fundamental';
    const campaignId = input.campaignId?.trim() || (rawPlanCode.startsWith('campaign:') ? input.planCode.trim().slice('campaign:'.length) : null);
    if (isLaunchPromo && campaignId) {
      return { success: false, error: 'Não é possível combinar Pedra Fundamental com outra campanha.' };
    }
    if (isLaunchPromo && !canWriteCampaignControls()) {
      return { success: false, error: 'Novas adesões à Pedra Fundamental estão indisponíveis. Selecione o Plano Acácia regular.' };
    }

    // Mapeamento canônico estrito dos planos vigentes do Conexão Maçônica
    const CANONICAL_PLAN_MAP: Record<string, string> = {
      bronze: 'esquadro',
      prata: 'compasso',
      ouro: 'acacia',
      esquadro: 'esquadro',
      compasso: 'compasso',
      acacia: 'acacia',
      acacia_pedra_fundamental: 'acacia',
    };
    let planCode = CANONICAL_PLAN_MAP[rawPlanCode] || rawPlanCode;

    const validationError = validateName(responsibleName)
      ?? validateEmail(responsibleEmail)
      ?? validatePassword(temporaryPassword)
      ?? validateName(tradingName)
      ?? validateName(legalName)
      ?? validateAdminDocument(cnpj)
      ?? (phone ? validatePhone(phone) : null);
    if (validationError) return { success: false, error: validationError };
    if (!tenantId || !categoryId || !planCode) {
      return { success: false, error: 'Tenant, categoria e plano são obrigatórios.' };
    }

    const [{ data: tenant }, { data: category }, { data: plan }, { data: duplicate }] = await Promise.all([
      (supabase as any).from('tenants').select('id').eq('id', tenantId).maybeSingle(),
      (supabase as any).from('categories').select('id, name').eq('id', categoryId).eq('is_active', true).maybeSingle(),
      (supabase as any).from('plan_payment_rules').select('plan_code').or(`plan_code.eq.${planCode},plan_code.eq.${rawPlanCode}`).maybeSingle(),
      (supabase as any)
        .from('businesses')
        .select('id, owner_id, publication_status, commercial_status, plan_tier')
        .eq('tenant_id', tenantId)
        .eq('cnpj', cnpj)
        .maybeSingle(),
    ]);
    if (!tenant) return { success: false, error: 'Tenant inválido.' };
    if (!category) return { success: false, error: 'Categoria inválida ou inativa.' };
    if (!plan && !['esquadro', 'compasso', 'acacia'].includes(planCode)) {
      return { success: false, error: 'Plano não disponível.' };
    }
    if (duplicate && (!isLaunchPromo && !campaignId || duplicate.publication_status !== 'draft' || duplicate.commercial_status !== 'pre_cadastro')) return { success: false, error: 'Este documento (CNPJ/CPF) já está cadastrado neste tenant.' };
    if (duplicate && isLaunchPromo && duplicate.plan_tier !== 'acacia') return { success: false, error: 'Este documento (CNPJ/CPF) já está cadastrado neste tenant.' };

    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!serviceRoleKey || !supabaseUrl) {
      return { success: false, error: 'Configuração segura do Supabase indisponível no servidor.' };
    }
    const adminClient = createClient<AppDatabase>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (isLaunchPromo && !(await isCampaignCutoverReady(adminClient))) {
      return { success: false, error: 'Novas adesões promocionais temporariamente indisponíveis.' };
    }

    const condition = input.paymentCondition ?? (campaignId ? 'avista' : 'avista_1200');
    if (isLaunchPromo && !['avista_1200','parcelado_4x325'].includes(condition)) {
      return { success: false, error: 'Condição de campanha inválida.' };
    }
    if (campaignId && !['avista', 'parcelado'].includes(condition)) {
      return { success: false, error: 'Condição de pagamento da campanha inválida.' };
    }
    if (campaignId) {
      const check = await validateGeneralCampaignForChannel(adminClient, {
        tenantId,
        campaignId,
        expectedVisibility: input.expectedCampaignVisibility,
      });
      if (!check.allowed || !check.campaign) {
        return { success: false, error: check.error || 'Campanha promocional indisponível.' };
      }
      planCode = CANONICAL_PLAN_MAP[check.campaign.planCode.toLowerCase()] || check.campaign.planCode;
    }
    if (duplicate) {
      const previous = await adminClient.auth.admin.getUserById(duplicate.owner_id);
      if (previous.error || previous.data.user?.email?.trim().toLowerCase() !== responsibleEmail) {
        return { success: false, error: 'Já existe um cadastro para este documento.' };
      }
    }
    if (isLaunchPromo && !duplicate) {
      const enrollment = await validateCampaignEnrollment(adminClient, {
        tenantId,
        campaignCode: PEDRA_FUNDAMENTAL_CAMPAIGN_CODE,
        targetDocument: cnpj,
        targetEmail: responsibleEmail,
      });
      if (!enrollment.allowed || !enrollment.campaign.id) {
        return { success: false, error: enrollment.error || 'Campanha indisponível para esta empresa.' };
      }
    }

    const existingProfile = await findInternalProfileByEmail(adminClient, responsibleEmail);

    let ownerId = duplicate?.owner_id ?? existingProfile?.id ?? null;
    let temporaryPasswordCreated = false;
    if (!ownerId) {
      const { data: createdAccount, error: accountError } = await adminClient.auth.admin.createUser({
        email: responsibleEmail,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: {
          name: responsibleName,
          full_name: responsibleName,
          must_change_password: true,
        },
      });
      if (accountError || !createdAccount.user) {
        return { success: false, error: accountError?.message ?? 'Não foi possível criar a conta do responsável.' };
      }
      ownerId = createdAccount.user.id;
      temporaryPasswordCreated = true;
    }

    const insertPayload: any = {
      tenant_id: tenantId,
      owner_id: ownerId,
      name: tradingName,
      legal_name: legalName,
      cnpj,
      category: category.name,
      phone: phone || null,
      plan_tier: planCode,
      publication_status: 'draft',
      commercial_status: 'pre_cadastro',
      is_active: true,
    };

    const { data: business, error: businessError } = duplicate ? { data: duplicate, error: null } : await (adminClient as any)
      .from('businesses')
      .insert(insertPayload)
      .select('id')
      .single();

    // Se o banco ainda estiver com a restrição legada que aceita apenas 14 dígitos (CNPJ) e o input for CPF (11 dígitos):
    if (businessError && (businessError.message?.includes('chk_businesses_cnpj_digits') || businessError.code === '23514')) {
      if (temporaryPasswordCreated && ownerId) await adminClient.auth.admin.deleteUser(ownerId);
      return {
        success: false,
        error: 'O banco de dados ainda requer a aplicação da migração 136 (136_allow_cpf_or_cnpj_in_businesses.sql) para cadastrar CPF (11 dígitos).',
      };
    }

    if (businessError || !business) {
      if (temporaryPasswordCreated && ownerId) await adminClient.auth.admin.deleteUser(ownerId);
      return { success: false, error: businessError?.message ?? 'Não foi possível criar a empresa.' };
    }

    // Registra o responsável real da empresa em business_responsibles (separado do admin criador)
    try {
      await (adminClient as any).from('business_responsibles').insert({
        tenant_id: tenantId,
        business_id: business.id,
        name: responsibleName,
        email: responsibleEmail,
        phone: phone || null,
        is_primary: true,
      });
    } catch (_respErr) {
      console.warn('[admin-advertiser-create] Falha não impeditiva ao registrar business_responsibles.');
    }

    // Registra o responsável real da empresa em business_responsibles (separado do admin criador)
    try {
      await (adminClient as any).from('business_responsibles').insert({
        tenant_id: tenantId,
        business_id: business.id,
        name: responsibleName,
        email: responsibleEmail,
        phone: phone || null,
        is_primary: true,
      });
    } catch (_respErr) {
      console.warn('[admin-advertiser-create] Falha não impeditiva ao registrar business_responsibles.');
    }

    // Registra o responsável real da empresa em business_responsibles (separado do admin criador)
    try {
      await (adminClient as any).from('business_responsibles').insert({
        tenant_id: tenantId,
        business_id: business.id,
        name: responsibleName,
        email: responsibleEmail,
        phone: phone || null,
        is_primary: true,
      });
    } catch (_respErr) {
      console.warn('[admin-advertiser-create] Falha não impeditiva ao registrar business_responsibles.');
    }

    // Registra o responsável real da empresa em business_responsibles (separado do admin criador)
    try {
      await (adminClient as any).from('business_responsibles').insert({
        tenant_id: tenantId,
        business_id: business.id,
        name: responsibleName,
        email: responsibleEmail,
        phone: phone || null,
        is_primary: true,
      });
    } catch (_respErr) {
      console.warn('[admin-advertiser-create] Falha não impeditiva ao registrar business_responsibles.');
    }

    // Vincula a categoria principal na tabela relacional business_categories
    try {
      await (adminClient as any).from('business_categories').upsert({
        tenant_id: tenantId,
        business_id: business.id,
        category_id: category.id,
        is_primary: true,
      }, { onConflict: 'business_id,category_id' }).throwOnError();
    } catch (_catErr) {
      console.warn('[admin-advertiser-create] Falha não impeditiva ao vincular categoria principal.');
    }

    try {
      await provisionAuthorizedMembership(adminClient, {
        userId: ownerId,
        tenantId,
        profileRole: 'anunciante',
        membershipRole: 'member',
        source: context.membershipSource ?? 'admin_advertiser_creation',
        createdBy: admin.id,
      });
    } catch (provisioningError) {
      if (!duplicate) await (adminClient as any).from('businesses').delete().eq('id', business.id).throwOnError();
      if (temporaryPasswordCreated) await adminClient.auth.admin.deleteUser(ownerId);
      return {
        success: false,
        error: provisioningError instanceof Error
          ? provisioningError.message
          : 'Não foi possível autorizar o acesso do responsável.',
      };
    }

    if (isLaunchPromo) {
      const { error } = await (adminClient as any).rpc('finalize_pedra_campaign_signup', {
        p_tenant_id: tenantId,
        p_business_id: business.id,
        p_actor_id: admin.id,
        p_condition: condition,
        p_notes: input.closingNotes?.trim() || null,
      });
      if (error) {
        // A conta e o rascunho podem ser reaproveitados. O servidor confirma
        // novamente pelo mesmo ID se a resposta transacional for perdida.
        return { success: false, error: 'Adesão não confirmada. O cadastro ficou em rascunho. Confira a disponibilidade e tente novamente com o mesmo documento e e-mail.' };
      }
    } else if (campaignId) {
      const { error } = await (adminClient as any).rpc('finalize_general_campaign_signup', {
        p_tenant_id: tenantId,
        p_business_id: business.id,
        p_campaign_id: campaignId,
        p_actor_id: admin.id,
        p_condition: condition,
        p_expected_visibility: input.expectedCampaignVisibility ?? null,
        p_notes: input.closingNotes?.trim() || null,
      });
      if (error) {
        return { success: false, error: 'Adesão à campanha não confirmada. Confira se a campanha ainda está ativa e com vagas disponíveis.' };
      }
    }

    if (!isLaunchPromo && !campaignId) await (adminClient as any).from('admin_audit_logs').insert({
      tenant_id: tenantId,
      actor_id: admin.id,
      entity_type: 'business',
      entity_id: business.id,
      action: isLaunchPromo ? 'ADMIN_CREATE_ADVERTISER_LAUNCH_PROMO' : 'ADMIN_CREATE_ADVERTISER',
      after_value: {
        responsible_email: responsibleEmail,
        plan_code: planCode,
        publication_status: 'draft',
        ...(isLaunchPromo ? {
          promo_code: '50_primeiros_anunciantes',
          contract_years: 2,
          payment_condition: input.paymentCondition || 'avista_1200',
          recognition_key: 'pedra_fundamental',
          closing_notes: input.closingNotes?.trim() || null,
        } : {}),
      },
      reason: isLaunchPromo
        ? 'Cadastro realizado sob a Promoção de Lançamento dos 50 primeiros anunciantes (Acácia Bienal + Pedra Fundamental).'
        : 'Cadastro de anunciante realizado pelo administrador.',
    });

    revalidatePath('/admin/empresas');
    revalidatePath('/admin/aprovacoes');
    revalidatePath('/admin/campanhas');
    revalidatePath(`/admin/empresas/${business.id}`);
    return { success: true, businessId: business.id, temporaryPasswordCreated, isLaunchPromo, ...(campaignId ? { campaignId } : {}) };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro ao cadastrar anunciante.' };
  }
}
