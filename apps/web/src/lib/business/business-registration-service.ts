import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { validateName } from '@/lib/auth/validation';
import { sanitizeCnpj, validateCpfCnpj, validatePhone } from '@/lib/onboarding/onboarding-validation';

// ---------------------------------------------------------------------------
// ADV-002 (CRIT-VSC-003) — business draft creation + category lookup.
// ---------------------------------------------------------------------------

export interface BusinessCategoryOption {
  id: string;
  name: string;
}

export interface BusinessDraftInput {
  tenantId: string;
  cnpj: string;
  legalName: string;
  tradingName: string;
  phone: string;
  categoryId: string;
  categoryOther?: string;
}

export interface CreateBusinessResult {
  ok: boolean;
  businessId?: string;
  error: string | null;
}

/**
 * CRIT-VSC-003 — validates and persists the advertiser's business as a draft,
 * binding the current user as the primary owner (owner_id = auth.uid()).
 */
export async function createBusinessDraft(
  supabase: SupabaseClient<Database>,
  input: BusinessDraftInput,
): Promise<CreateBusinessResult> {
  const cnpj = sanitizeCnpj(input.cnpj);
  const legalName = input.legalName.trim();
  const tradingName = input.tradingName.trim();
  const phone = input.phone.trim();
  const categoryId = input.categoryId.trim();
  const categoryOther = (input.categoryOther || '').trim();
  const tenantId = input.tenantId.trim();

  const cnpjError = !cnpj ? 'Informe o CPF ou CNPJ.' : validateCpfCnpj(cnpj);
  const legalNameError = validateName(legalName);
  const tradingNameError = validateName(tradingName);
  const phoneError = validatePhone(phone);
  if (cnpjError || legalNameError || tradingNameError || phoneError) {
    return { ok: false, error: cnpjError ?? legalNameError ?? tradingNameError ?? phoneError ?? 'Dados inválidos.' };
  }
  if (!categoryId && !categoryOther) {
    return { ok: false, error: 'Selecione uma categoria ou informe outra.' };
  }
  if (!tenantId) {
    return { ok: false, error: 'Identificador do tenant não resolvido. Entre em contato com o administrador.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: 'Sessão inválida. Entre novamente.' };
  }

  const { data, error } = await supabase
    .from('businesses')
    .insert({
      tenant_id: tenantId,
      owner_id: user.id,
      name: tradingName,
      legal_name: legalName,
      cnpj,
      cnpj_cpf: cnpj,
      category: categoryId || categoryOther,
      phone,
      plan_tier: 'esquadro',
      publication_status: 'draft',
      is_active: true,
    })
    .select('id')
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, businessId: data?.id, error: null };
}

/**
 * CRIT-VSC-003 — categories selectable when registering the business draft.
 */
export async function listBusinessCategories(
  supabase: SupabaseClient<Database>,
): Promise<BusinessCategoryOption[]> {
  const { data } = await supabase
    .from('categories')
    .select('id, name')
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  return (data ?? []).map((row) => ({ id: row.id, name: row.name }));
}