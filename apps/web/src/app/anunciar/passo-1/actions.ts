'use server';

import { getAccountAdminClient } from '@/lib/auth/account-temp-password-admin';
import {
  validateConfirmPassword,
  validateEmail,
  validateName,
  validatePassword,
} from '@/lib/auth/validation';
import { validatePhone } from '@/lib/onboarding/onboarding-validation';
import { checkRateLimit, getClientIpAddress } from '@/lib/security/rate-limiter';
import { createServerSideClient } from '@/lib/supabase/server';

export interface CreateAdvertiserOnboardingAccountInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  confirmPassword: string;
  acceptedTerms: boolean;
  tenantId?: string | null;
}

export interface CreateAdvertiserOnboardingAccountResult {
  success: boolean;
  alreadyExists?: boolean;
  error?: string;
}

/**
 * Cria a conta do responsável diretamente no Passo 1 do onboarding (/anunciar/passo-1)
 * e já inicia a sessão autenticada para avançar imediatamente ao Passo 2 sem repetir dados.
 */
export async function createAdvertiserOnboardingAccountAction(
  input: CreateAdvertiserOnboardingAccountInput,
): Promise<CreateAdvertiserOnboardingAccountResult> {
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : '';
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  const confirmPassword = typeof input.confirmPassword === 'string' ? input.confirmPassword : '';
  const acceptedTerms = Boolean(input.acceptedTerms);

  const validationError =
    validateName(name) ||
    validateEmail(email) ||
    validatePhone(phone) ||
    validatePassword(password) ||
    validateConfirmPassword(password, confirmPassword) ||
    (!acceptedTerms ? 'Aceite os Termos de Uso e a Política de Privacidade para continuar.' : null);

  if (validationError) {
    return { success: false, error: validationError };
  }

  const byIp = await checkRateLimit('auth', await getClientIpAddress());
  if (!byIp.allowed) {
    return {
      success: false,
      error: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.',
    };
  }

  const admin = getAccountAdminClient();
  if (!admin) {
    return {
      success: false,
      error: 'Serviço de criação de conta indisponível no momento. Tente novamente em instantes.',
    };
  }

  const nowIso = new Date().toISOString();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: input.tenantId ? { tenant_id: input.tenantId } : undefined,
    user_metadata: {
      name,
      phone,
      terms_accepted_at: nowIso,
      privacy_accepted_at: nowIso,
      tenant_id: input.tenantId ?? null,
      onboarding_source: 'anunciar_passo_1',
    },
  });

  if (createError || !created?.user) {
    const msg = String(createError?.message ?? '').toLowerCase();
    const isDuplicate =
      msg.includes('already') ||
      msg.includes('registered') ||
      msg.includes('exists') ||
      createError?.status === 422;

    if (isDuplicate) {
      return {
        success: false,
        alreadyExists: true,
        error: 'Este e-mail já possui conta. Clique em "Já tenho conta · Entrar" abaixo para continuar com sua senha.',
      };
    }

    return {
      success: false,
      error: createError?.message || 'Não foi possível criar sua conta agora. Tente novamente.',
    };
  }

  try {
    await (admin as unknown as {
      from: (table: string) => {
        upsert: (values: Record<string, unknown>, options: { onConflict: string }) => Promise<unknown>;
      };
    })
      .from('profiles')
      .upsert(
        {
          id: created.user.id,
          email,
          name,
          status: 'active',
        },
        { onConflict: 'id' },
      );
  } catch {
    // Trigger em auth.users faz o preenchimento padrão caso o upsert falhe.
  }

  const supabase = await createServerSideClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError) {
    return {
      success: false,
      error: 'Conta criada, mas não foi possível iniciar a sessão automaticamente. Faça login para continuar.',
    };
  }

  return { success: true };
}

