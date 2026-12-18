'use server';

import { revalidatePath } from 'next/cache';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { assertPlatformAdminAccess } from '@/lib/admin/admin-auth-helper';
import { isPlatformAdminRole } from '@/lib/auth/admin-roles';
import { validateEmail, validateName } from '@/lib/auth/validation';
import { findInternalProfileByEmail } from '@/lib/member/profile-access-service';
import { provisionAuthorizedMembership } from '@/lib/admin/authorized-membership-provisioning';
import { resolveSignedBusinessContract } from '@/lib/contracts/contract-signature-status';
import { deriveCanonicalBillingStatus } from '@/lib/payment/canonical-billing-status';
import { getCommercialPlanName, normalizeCanonicalPlanCode } from '@/lib/billing/plans-service';
import { normalizeMasonicLinkStatus } from '@/lib/advertiser/advertiser-contracting-state';
import { sendEmail } from '@/lib/email/send-email';
import type { AppDatabase } from '@/types/database-extensions';

type AdminAccessExtraTables = {
  businesses: {
    Row: AppDatabase['public']['Tables']['businesses']['Row'] & {
      commercial_status?: string | null;
    };
    Insert: AppDatabase['public']['Tables']['businesses']['Insert'] & {
      commercial_status?: string | null;
    };
    Update: AppDatabase['public']['Tables']['businesses']['Update'] & {
      commercial_status?: string | null;
    };
    Relationships: AppDatabase['public']['Tables']['businesses']['Relationships'];
  };
  business_responsibles: {
    Row: AppDatabase['public']['Tables']['business_responsibles']['Row'] & {
      email?: string | null;
      phone?: string | null;
    };
    Insert: AppDatabase['public']['Tables']['business_responsibles']['Insert'];
    Update: AppDatabase['public']['Tables']['business_responsibles']['Update'];
    Relationships: [];
  };
  profiles: {
    Row: AppDatabase['public']['Tables']['profiles']['Row'] & {
      full_name?: string | null;
      phone?: string | null;
      avatar_url?: string | null;
    };
    Insert: AppDatabase['public']['Tables']['profiles']['Insert'];
    Update: AppDatabase['public']['Tables']['profiles']['Update'];
    Relationships: AppDatabase['public']['Tables']['profiles']['Relationships'];
  };
  business_commercial_terms: {
    Row: AppDatabase['public']['Tables']['business_commercial_terms']['Row'] & {
      commercial_modality?: string | null;
      is_courtesy?: boolean | null;
      discount_percent?: number | null;
    };
    Insert: AppDatabase['public']['Tables']['business_commercial_terms']['Insert'];
    Update: AppDatabase['public']['Tables']['business_commercial_terms']['Update'];
    Relationships: AppDatabase['public']['Tables']['business_commercial_terms']['Relationships'];
  };
  admin_audit_logs: {
    Row: {
      id: string;
      tenant_id: string;
      actor_id: string | null;
      entity_type: string;
      entity_id: string;
      action: string | null;
      reason: string | null;
      before_value?: Record<string, unknown> | null;
      after_value?: Record<string, unknown> | null;
      created_at: string;
    };
    Insert: {
      tenant_id: string;
      actor_id: string;
      entity_type: string;
      entity_id: string;
      action: string;
      before_value?: Record<string, unknown> | null;
      after_value?: Record<string, unknown> | null;
      reason?: string | null;
    };
    Update: Record<string, unknown>;
    Relationships: [];
  };
};

type AdminAccessDatabase = Omit<AppDatabase, 'public'> & {
  public: Omit<AppDatabase['public'], 'Tables'> & {
    Tables: Omit<AppDatabase['public']['Tables'], keyof AdminAccessExtraTables> & AdminAccessExtraTables;
  };
};

interface OwnerProfileRow {
  id: string;
  name: string | null;
  full_name?: string | null;
  email: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  role: string | null;
}

interface InviteMeta {
  status?: string;
  sent_at?: string;
  expires_at?: string;
  email?: string;
}

export interface AdminAdvertiserAccessDTO {
  businessId: string;
  businessName: string;
  tenantId: string;
  advertiserName: string | null;
  advertiserAvatarUrl: string | null;
  accessEmail: string | null;
  phone: string | null;
  accountStatus: 'linked' | 'unlinked' | 'admin_conflict';
  linkedUserId: string | null;
  inviteStatus: 'not_sent' | 'pending' | 'accepted' | 'cancelled' | 'expired';
  inviteSentAt: string | null;
  inviteExpiresAt: string | null;
  activationStatus: 'activated' | 'awaiting_first_access' | 'unlinked';
  masonicStatus: string;
  planName: string;
  contractStatus: 'signed' | 'awaiting_signature' | 'not_generated';
  financialStatus: string;
  portalEligible: boolean;
  adminCreatorName: string | null;
  adminCreatorEmail: string | null;
  history: Array<{ id: string; action: string; description: string; date: string; actor: string }>;
}

function getStrictAdminClient(): SupabaseClient<AdminAccessDatabase> | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient<AdminAccessDatabase>(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

export async function getAdminAdvertiserAccessAction(businessId: string): Promise<{
  success: boolean;
  data?: AdminAdvertiserAccessDTO;
  error?: string;
}> {
  try {
    const { supabase } = await assertPlatformAdminAccess();
    const adminClient = getStrictAdminClient();
    const fallbackSupabase: unknown = supabase;
    const reader = adminClient ?? (fallbackSupabase as SupabaseClient<AdminAccessDatabase>);

    const { data: biz, error: bizErr } = await reader
      .from('businesses')
      .select('id, tenant_id, name, owner_id, plan_tier, commercial_status, publication_status, is_active, created_at')
      .eq('id', businessId)
      .maybeSingle();

    if (bizErr || !biz) {
      return { success: false, error: 'Empresa não localizada.' };
    }

    const [
      { data: respRow },
      { data: masonicRow },
      contractRes,
      { data: invoicesData },
      { data: termsRow },
      { data: inviteAttrRow },
      { data: auditRows },
    ] = await Promise.all([
      reader
        .from('business_responsibles')
        .select('*')
        .eq('tenant_id', biz.tenant_id)
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      reader
        .from('business_masonic_links')
        .select('status')
        .eq('business_id', businessId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      resolveSignedBusinessContract(reader, businessId),
      reader
        .from('invoices')
        .select('id, status')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false }),
      reader
        .from('business_commercial_terms')
        .select('payment_method, amount_cents, commercial_modality')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      reader
        .from('business_attributes')
        .select('attribute_value')
        .eq('business_id', businessId)
        .eq('attribute_key', 'advertiser_access_invite')
        .maybeSingle(),
      reader
        .from('admin_audit_logs')
        .select('id, action, reason, actor_id, created_at')
        .eq('entity_id', businessId)
        .order('created_at', { ascending: false })
        .limit(15),
    ]);

    let ownerProfile: OwnerProfileRow | null = null;
    let authUserActivated = false;
    if (biz.owner_id) {
      const { data: prof } = await reader
        .from('profiles')
        .select('id, name, full_name, email, phone, avatar_url, role')
        .eq('id', biz.owner_id)
        .maybeSingle();
      ownerProfile = prof ?? null;

      if (adminClient) {
        try {
          const authRes = await adminClient.auth.admin.getUserById(biz.owner_id);
          authUserActivated = Boolean(authRes?.data?.user?.last_sign_in_at || authRes?.data?.user?.email_confirmed_at);
        } catch {
          authUserActivated = false;
        }
      }
    }

    const ownerIsAdmin = Boolean(ownerProfile && isPlatformAdminRole(ownerProfile.role));
    const accountStatus: AdminAdvertiserAccessDTO['accountStatus'] = !biz.owner_id
      ? 'unlinked'
      : ownerIsAdmin
        ? 'admin_conflict'
        : 'linked';

    let inviteMeta: InviteMeta = {};
    if (inviteAttrRow?.attribute_value) {
      try {
        inviteMeta = JSON.parse(String(inviteAttrRow.attribute_value)) as InviteMeta;
      } catch {
        inviteMeta = {};
      }
    }

    let inviteStatus: AdminAdvertiserAccessDTO['inviteStatus'] = 'not_sent';
    if (inviteMeta.status === 'cancelled') {
      inviteStatus = 'cancelled';
    } else if (inviteMeta.status === 'accepted' || (accountStatus === 'linked' && authUserActivated)) {
      inviteStatus = inviteMeta.status ? 'accepted' : 'not_sent';
    } else if (inviteMeta.status === 'pending') {
      const expired = inviteMeta.expires_at ? new Date(inviteMeta.expires_at).getTime() < Date.now() : false;
      inviteStatus = expired ? 'expired' : 'pending';
    }

    const activationStatus: AdminAdvertiserAccessDTO['activationStatus'] =
      accountStatus !== 'linked'
        ? 'unlinked'
        : authUserActivated
          ? 'activated'
          : 'awaiting_first_access';

    const masonicStatus = normalizeMasonicLinkStatus(
      masonicRow?.status ?? null,
      biz.commercial_status ?? null,
      biz.publication_status ?? null,
    );
    const planName = getCommercialPlanName(normalizeCanonicalPlanCode(biz.plan_tier));
    const resolvedContract = contractRes.contract as { status?: string | null } | null;
    const hasSignedContract = Boolean(contractRes.acceptance || resolvedContract?.status === 'signed');
    const contractStatus: AdminAdvertiserAccessDTO['contractStatus'] = hasSignedContract
      ? 'signed'
      : resolvedContract
        ? 'awaiting_signature'
        : 'not_generated';

    const invoiceList = Array.isArray(invoicesData)
      ? invoicesData
      : invoicesData
        ? [invoicesData]
        : [];
    const paidInvoice = invoiceList.find(
      (inv) => String(inv?.status || '').trim().toLowerCase() === 'paid',
    );
    const invoiceRow = paidInvoice ?? invoiceList[0] ?? null;

    const invoiceIds = invoiceList.map((inv) => inv?.id).filter((id): id is string => Boolean(id));
    let paymentList: Array<{ status: string | null }> = [];
    if (invoiceIds.length > 0) {
      const { data: paymentsData } = await reader
        .from('payments')
        .select('status')
        .in('invoice_id', invoiceIds)
        .order('created_at', { ascending: false });
      paymentList = Array.isArray(paymentsData)
        ? paymentsData
        : paymentsData
          ? [paymentsData]
          : [];
    }
    const paidPayment = paymentList.find((p) =>
      ['succeeded', 'paid', 'confirmed', 'received', 'approved'].includes(
        String(p?.status || '').trim().toLowerCase(),
      ),
    );
    const paymentRow = paidPayment ?? paymentList[0] ?? null;

    const billing = deriveCanonicalBillingStatus({
      invoiceStatus: invoiceRow?.status ?? null,
      paymentStatus: paymentRow?.status ?? null,
      hasInvoices: Boolean(invoiceRow || paymentRow),
    });

    const termsRecord = termsRow as {
      commercial_modality?: string | null;
      payment_method?: string | null;
      is_courtesy?: boolean | null;
      discount_percent?: number | null;
      amount_cents?: number | null;
    } | null;
    const rawModality = String(termsRecord?.commercial_modality || termsRecord?.payment_method || '').toLowerCase();
    const hasException = Boolean(
      termsRecord?.is_courtesy === true ||
        termsRecord?.discount_percent === 100 ||
        ['permuta_100', 'parceria', 'cortesia'].includes(rawModality) ||
        (typeof termsRecord?.amount_cents === 'number' && termsRecord.amount_cents === 0),
    );
    const portalEligible =
      accountStatus === 'linked' &&
      (biz.publication_status === 'published' ||
        (masonicStatus === 'verified' && hasSignedContract && (billing.status === 'paid' || hasException)));

    const creatorLog = (auditRows || []).find((a) =>
      String(a.action || '').includes('ADMIN_CREATE_ADVERTISER') || String(a.action || '').includes('CREATE_BUSINESS')
    );
    let adminCreatorName: string | null = null;
    let adminCreatorEmail: string | null = null;
    if (creatorLog?.actor_id) {
      const { data: creatorProf } = await reader
        .from('profiles')
        .select('name, full_name, email')
        .eq('id', creatorLog.actor_id)
        .maybeSingle();
      adminCreatorName = creatorProf?.name || creatorProf?.full_name || null;
      adminCreatorEmail = creatorProf?.email || null;
    }

    const advertiserName = ownerIsAdmin
      ? respRow?.name || null
      : ownerProfile?.name || ownerProfile?.full_name || respRow?.name || null;
    const accessEmail = ownerIsAdmin
      ? respRow?.email || inviteMeta.email || null
      : ownerProfile?.email || respRow?.email || inviteMeta.email || null;
    const phone = ownerIsAdmin ? respRow?.phone || null : ownerProfile?.phone || respRow?.phone || null;
    const advertiserAvatarUrl = ownerIsAdmin ? respRow?.avatar_url || null : ownerProfile?.avatar_url || respRow?.avatar_url || null;

    return {
      success: true,
      data: {
        businessId: biz.id,
        businessName: biz.name,
        tenantId: biz.tenant_id,
        advertiserName,
        advertiserAvatarUrl,
        accessEmail,
        phone,
        accountStatus,
        linkedUserId: ownerIsAdmin ? null : biz.owner_id ?? null,
        inviteStatus,
        inviteSentAt: inviteMeta.sent_at ?? null,
        inviteExpiresAt: inviteMeta.expires_at ?? null,
        activationStatus,
        masonicStatus,
        planName,
        contractStatus,
        financialStatus: billing.label,
        portalEligible,
        adminCreatorName,
        adminCreatorEmail,
        history: (auditRows || []).map((a) => ({
          id: String(a.id),
          action: String(a.action || ''),
          description: String(a.reason || ''),
          date: a.created_at ? new Date(a.created_at).toLocaleString('pt-BR') : '',
          actor: String(a.actor_id || 'Admin'),
        })),
      },
    };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao consultar acesso do anunciante.' };
  }
}

export async function linkExistingAdvertiserAccountAction(
  businessId: string,
  targetEmail: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: admin } = await assertPlatformAdminAccess();
    const email = targetEmail.trim().toLowerCase();
    const emailErr = validateEmail(email);
    if (emailErr) return { success: false, error: emailErr };

    const adminClient = getStrictAdminClient();
    if (!adminClient) return { success: false, error: 'Configuração administrativa do Supabase ausente.' };
    const baseAdminClient = adminClient as unknown as Parameters<typeof findInternalProfileByEmail>[0];

    const { data: biz } = await adminClient
      .from('businesses')
      .select('id, tenant_id, owner_id, name')
      .eq('id', businessId)
      .maybeSingle();
    if (!biz) return { success: false, error: 'Empresa não localizada.' };

    const profile = await findInternalProfileByEmail(baseAdminClient, email);
    if (!profile?.id) {
      return { success: false, error: 'Nenhuma conta localizada para este e-mail. Envie um convite para o anunciante criar o acesso.' };
    }

    const { data: targetFullProfile } = await adminClient
      .from('profiles')
      .select('id, name, full_name, email, phone, role')
      .eq('id', profile.id)
      .maybeSingle();

    if (isPlatformAdminRole(targetFullProfile?.role)) {
      return { success: false, error: 'Não é permitido vincular uma conta de administrador da plataforma como titular de empresa anunciante.' };
    }

    const { error: updateErr } = await adminClient
      .from('businesses')
      .update({ owner_id: profile.id, updated_at: new Date().toISOString() })
      .eq('id', businessId);
    if (updateErr) return { success: false, error: `Falha ao vincular titularidade: ${updateErr.message}` };

    await provisionAuthorizedMembership(baseAdminClient, {
      userId: profile.id,
      tenantId: biz.tenant_id,
      profileRole: 'anunciante',
      membershipRole: 'member',
      source: 'admin_advertiser_creation',
      createdBy: admin.id,
    });

    await adminClient.from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: admin.id,
      entity_type: 'business',
      entity_id: businessId,
      action: 'ADMIN_LINK_ADVERTISER_ACCOUNT',
      before_value: { owner_id: biz.owner_id },
      after_value: { owner_id: profile.id, email },
      reason: `Conta do anunciante (${email}) vinculada manualmente à empresa pelo administrador.`,
    });

    revalidatePath(`/admin/empresas/${businessId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao vincular conta existente.' };
  }
}

export async function sendAdvertiserAccessInviteAction(
  businessId: string,
  targetEmail: string,
  targetName: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: admin } = await assertPlatformAdminAccess();
    const email = targetEmail.trim().toLowerCase();
    const name = targetName.trim();
    const validationError = validateName(name) ?? validateEmail(email);
    if (validationError) return { success: false, error: validationError };

    const adminClient = getStrictAdminClient();
    if (!adminClient) return { success: false, error: 'Configuração administrativa do Supabase ausente.' };
    const baseAdminClient = adminClient as unknown as Parameters<typeof findInternalProfileByEmail>[0];

    const { data: biz } = await adminClient
      .from('businesses')
      .select('id, tenant_id, name, owner_id')
      .eq('id', businessId)
      .maybeSingle();
    if (!biz) return { success: false, error: 'Empresa não localizada.' };

    const existing = await findInternalProfileByEmail(baseAdminClient, email);
    if (existing?.id) {
      return {
        success: false,
        error: 'Este e-mail já possui conta cadastrada. Use "Vincular conta existente" ou envie recuperação de acesso.',
      };
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://conexaomaconica.com.br';
    const redirectTo = `${appUrl}/update-password?next=${encodeURIComponent(`/anunciante?businessId=${businessId}`)}`;

    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: 'invite',
      email,
      options: {
        redirectTo,
        data: {
          full_name: name,
          name,
          invited_business_id: businessId,
          invited_tenant_id: biz.tenant_id,
        },
      },
    });

    if (linkError || !linkData?.user?.id) {
      return { success: false, error: linkError?.message ?? 'Falha ao gerar convite seguro no Supabase Auth.' };
    }

    const invitedUserId = linkData.user.id;
    await adminClient
      .from('businesses')
      .update({ owner_id: invitedUserId, updated_at: new Date().toISOString() })
      .eq('id', businessId);

    await provisionAuthorizedMembership(baseAdminClient, {
      userId: invitedUserId,
      tenantId: biz.tenant_id,
      profileRole: 'anunciante',
      membershipRole: 'member',
      source: 'admin_advertiser_creation',
      createdBy: admin.id,
    });

    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString();
    const sentAt = new Date().toISOString();
    await adminClient
      .from('business_attributes')
      .upsert(
        {
          tenant_id: biz.tenant_id,
          business_id: businessId,
          attribute_key: 'advertiser_access_invite',
          attribute_value: JSON.stringify({
            status: 'pending',
            email,
            sent_at: sentAt,
            expires_at: expiresAt,
            invited_user_id: invitedUserId,
          }),
        },
        { onConflict: 'business_id,attribute_key' },
      );

    if (linkData.properties?.action_link) {
      await sendEmail({
        to: email,
        subject: `Convite de Acesso ao Portal do Anunciante — ${biz.name}`,
        text: `Olá, ${name}. Sua empresa ${biz.name} foi cadastrada na Conexão Maçônica. Acesse para definir sua senha (expira em 72h): ${linkData.properties.action_link}`,
        html: `<p>Olá, ${name}.</p><p>Sua empresa <strong>${biz.name}</strong> foi cadastrada na Conexão Maçônica. Clique no link seguro abaixo para confirmar seu e-mail, definir sua senha e acompanhar o cadastro:</p><p><a href="${linkData.properties.action_link}">Definir minha senha e acessar o Portal</a></p><p>Este convite expira em 72 horas.</p>`,
      }).catch(() => {});
    }

    await adminClient.from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: admin.id,
      entity_type: 'business',
      entity_id: businessId,
      action: 'ADMIN_SEND_ADVERTISER_INVITE',
      after_value: { email, invited_user_id: invitedUserId, expires_at: expiresAt },
      reason: `Convite de acesso enviado para ${email} com expiração de 72h.`,
    });

    revalidatePath(`/admin/empresas/${businessId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao enviar convite ao anunciante.' };
  }
}

export async function cancelPendingAdvertiserInviteAction(businessId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: admin } = await assertPlatformAdminAccess();
    const adminClient = getStrictAdminClient();
    if (!adminClient) return { success: false, error: 'Configuração administrativa do Supabase ausente.' };

    const { data: biz } = await adminClient
      .from('businesses')
      .select('id, tenant_id')
      .eq('id', businessId)
      .maybeSingle();
    if (!biz) return { success: false, error: 'Empresa não localizada.' };

    await adminClient
      .from('business_attributes')
      .upsert(
        {
          tenant_id: biz.tenant_id,
          business_id: businessId,
          attribute_key: 'advertiser_access_invite',
          attribute_value: JSON.stringify({
            status: 'cancelled',
            cancelled_at: new Date().toISOString(),
          }),
        },
        { onConflict: 'business_id,attribute_key' },
      );

    await adminClient.from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: admin.id,
      entity_type: 'business',
      entity_id: businessId,
      action: 'ADMIN_CANCEL_ADVERTISER_INVITE',
      reason: 'Convite pendente de acesso ao Portal do Anunciante cancelado pelo administrador.',
    });

    revalidatePath(`/admin/empresas/${businessId}`);
    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao cancelar convite.' };
  }
}

export async function sendAdvertiserPasswordRecoveryAction(businessId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { user: admin } = await assertPlatformAdminAccess();
    const adminClient = getStrictAdminClient();
    if (!adminClient) return { success: false, error: 'Configuração administrativa do Supabase ausente.' };

    const { data: biz } = await adminClient
      .from('businesses')
      .select('id, tenant_id, name, owner_id')
      .eq('id', businessId)
      .maybeSingle();
    if (!biz?.owner_id) return { success: false, error: 'Empresa ainda não possui conta vinculada.' };

    const { data: ownerProf } = await adminClient
      .from('profiles')
      .select('email, role, name, full_name')
      .eq('id', biz.owner_id)
      .maybeSingle();

    if (!ownerProf?.email || isPlatformAdminRole(ownerProf.role)) {
      return { success: false, error: 'Conta vinculada inválida ou pertencente a administrador.' };
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://conexaomaconica.com.br';
    const redirectTo = `${appUrl}/update-password?next=${encodeURIComponent(`/anunciante?businessId=${businessId}`)}`;

    const { data: recoveryData, error: recErr } = await adminClient.auth.admin.generateLink({
      type: 'recovery',
      email: ownerProf.email,
      options: { redirectTo },
    });
    if (recErr) return { success: false, error: recErr.message };

    if (recoveryData?.properties?.action_link) {
      await sendEmail({
        to: String(ownerProf.email),
        subject: `Redefinição de Acesso — ${biz.name} | Conexão Maçônica`,
        text: `Olá, ${ownerProf.name || ownerProf.full_name || 'Anunciante'}. Acesse o link para definir sua nova senha na Conexão Maçônica: ${recoveryData.properties.action_link}`,
        html: `<p>Olá, ${ownerProf.name || ownerProf.full_name || 'Anunciante'}.</p><p>Recebemos uma solicitação de redefinição de senha para acessar o Portal do Anunciante da empresa <strong>${biz.name}</strong>.</p><p><a href="${recoveryData.properties.action_link}">Definir nova senha</a></p>`,
      }).catch(() => {});
    }

    await adminClient.from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: admin.id,
      entity_type: 'business',
      entity_id: businessId,
      action: 'ADMIN_SEND_ADVERTISER_RECOVERY',
      after_value: { email: ownerProf.email },
      reason: `Link seguro de recuperação de acesso enviado para ${ownerProf.email}.`,
    });

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao enviar recuperação de acesso.' };
  }
}
