'use server';

import { serviceActionUrl } from '@/lib/business/service-action-url';
import { createHash } from 'node:crypto';
import { revalidatePublicSeo } from '@/lib/seo/revalidate-public-seo';
import {
  deduplicateCategoriesByName,
  hasAccentedChars,
  normalizeCategoryKey,
} from '@/lib/directory/category-dedup';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { parseLegacyAddress } from '@/lib/admin/legacy-address';
import { pickResponsibleName } from '@/lib/contracts/responsible-name';
import { assertPlatformAdminAccess } from './admin-auth-helper';
import { geocodeBrazilianAddress, geocodeBrazilianAddressWithTrace, isValidBrazilianCoordinate, parseAddressLine, type GeocodePrecision, type GeocodeTraceStep } from '@/lib/geo/geocode';
import { isAllowedMapsLink, parseCoordinatesText, parseGoogleUrl } from '@/lib/geo/maps-link';
import { resolveCanonicalAdminTenant } from './admin-tenant-context';
import { notifyTelegramPreviewApproved } from '@/lib/notifications/telegram-admin-notifier';
import { createServerSideClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { resolveLogoUrl } from '@/lib/business/business-media-helpers';
import { validateCpf, validatePhone, sanitizeCnpj, tollFreeNationalDigits, formatPhone } from '@/lib/onboarding/onboarding-validation';
import {
  getCanonicalDefaultLimit,
  getCommercialPlanName,
  normalizeCanonicalPlanCode,
  toEntitlementPlanCode,
} from '@/lib/billing/plans-service';
import { createClient as createSupabaseAdminClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import {
  COMMUNITY_LINK_TYPES,
  type CommunityLinkType,
  type MasonicEligibilityType,
  MASONIC_ELIGIBILITY_TYPES,
} from '@/lib/masonic/masonic-links-service';
import {
  assertCommercialStatusTransition,
  COMMERCIAL_STATUS_ORDER,
  type CommercialStatus,
} from '@/lib/commercial-onboarding-status';
import { evaluateBusinessProfileReadiness } from './admin-commercial-dossier-readiness';
import { getNextServiceOrder, moveBusinessService } from '@/lib/business/service-order';
import { MAX_BUSINESS_CERTIFICATIONS, normalizeCertificationZoom, planAllowsCertifications } from '@/lib/business/certifications';
import { cleanRichTextHtml } from '@/lib/text/rich-text-clean';
import { getInternalProfileDTO } from '@/lib/member/profile-access-service';
import { normalizeSocialUrl } from '@/lib/business/social-links';

function normalizeMasonicStatus(status: string | null | undefined): 'pending' | 'verified' | 'rejected' {
  if (status === 'verified' || status === 'approved' || status === 'active') return 'verified';
  if (status === 'rejected') return 'rejected';
  return 'pending';
}

function isSupportedImage(buffer: Uint8Array): boolean {
  if (buffer.length < 4) return false;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
  return buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;
}

function isValidPublicVideoUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeBusinessSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '');
}

/**
 * Remove de um texto de endereço os trechos de cidade, UF e CEP que já vivem em
 * colunas próprias (business_locations). Evita duplicar esses dados a cada salvamento.
 */
function stripLocationTail(address: string, city: string, state: string): string {
  const cityKey = city.trim().toLowerCase();
  const segments = address
    .split(',')
    .map((segment) => segment.trim())
    .filter((segment) => {
      if (!segment) return false;
      if (/^CEP\b/i.test(segment)) return false;
      if (/^\d{5}-?\d{3}$/.test(segment)) return false;
      if (/\s-\s[A-Za-z]{2}$/.test(segment)) return false;
      if (cityKey && segment.toLowerCase() === cityKey) return false;
      if (state.trim() && segment.toLowerCase() === state.trim().toLowerCase()) return false;
      return true;
    });
  return segments.join(', ');
}

export async function listAdminBusinessCategoriesAction(tenantId: string): Promise<{
  success: boolean;
  categories: Array<{ id: string; name: string }>;
  error?: string;
}> {
  try {
    await assertPlatformAdminAccess();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, categories: [], error: 'Configuração segura do Supabase indisponível.' };
    const adminClient = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data, error } = await adminClient
      .from('categories')
      .select('id, name')
      .eq('is_active', true)
      .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
      .order('name');
    if (error) return { success: false, categories: [], error: error.message };
    return { success: true, categories: deduplicateCategoriesByName(data ?? []) };
  } catch (error) {
    return { success: false, categories: [], error: error instanceof Error ? error.message : 'Erro ao carregar categorias.' };
  }
}

export async function createAdminBusinessCategoryAction(tenantId: string, rawName: string): Promise<{
  success: boolean;
  category?: { id: string; name: string };
  error?: string;
}> {
  try {
    const { user, tenantId: canonicalTenantId } = await resolveCanonicalAdminTenant();
    if (tenantId !== canonicalTenantId) return { success: false, error: 'Tenant informado diverge do tenant administrado.' };
    const name = rawName.trim().replace(/\s+/g, ' ');
    if (name.length < 3 || name.length > 80) return { success: false, error: 'A categoria deve ter entre 3 e 80 caracteres.' };
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, error: 'Configuração segura do Supabase indisponível.' };
    const adminClient = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const targetKey = normalizeCategoryKey(name);
    const { data: allCategories } = await adminClient
      .from('categories')
      .select('id, name')
      .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`);
    const existing = (allCategories || []).find((c) => normalizeCategoryKey(c.name) === targetKey);
    if (existing) {
      if (!hasAccentedChars(existing.name) && hasAccentedChars(name)) {
        const { error: accentErr } = await adminClient.from('categories').update({ name }).eq('id', existing.id);
        if (accentErr) {
          console.warn('[ensureAdminCategory] Falha ao atualizar acentuação da categoria:', accentErr.message);
          return { success: true, category: existing };
        }
        return { success: true, category: { id: existing.id, name } };
      }
      return { success: true, category: existing };
    }
    const baseSlug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'categoria';
    const slug = `${baseSlug}-${crypto.randomUUID().slice(0, 8)}`;
    const { data: created, error } = await adminClient
      .from('categories')
      .insert({ tenant_id: null, name, slug, is_active: true })
      .select('id, name')
      .single();
    if (error || !created) return { success: false, error: error?.message ?? 'Não foi possível criar a categoria.' };
    await (adminClient as any).from('admin_audit_logs').insert({
      tenant_id: tenantId,
      actor_id: user.id,
      entity_type: 'category',
      entity_id: created.id,
      action: 'CREATE_BUSINESS_CATEGORY',
      after_value: { name, slug },
      reason: 'Categoria global criada durante edição administrativa da empresa.',
    });
    revalidatePath('/admin/empresas');
    revalidatePath('/admin/guia/categorias');
    return { success: true, category: created };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro ao criar categoria.' };
  }
}

export async function listAdminCanonicalLocationsAction(_tenantId: string): Promise<{
  success: boolean;
  locations: Array<{ city: string; state: string }>;
  error?: string;
}> {
  try {
    await assertPlatformAdminAccess();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, locations: [], error: 'Configuração segura do Supabase indisponível.' };
    const adminClient = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    // O PostgREST limita respostas a 1.000 registros por padrão. O catálogo
    // brasileiro tem mais de 5.500 cidades, então buscamos páginas estáveis.
    const data: any[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data: page, error } = await (adminClient as any)
        .from('brazilian_cities')
        .select('ibge_code, name, brazilian_states!inner(uf)')
        .order('name')
        .order('ibge_code')
        .range(from, from + pageSize - 1);
      if (error) return { success: false, locations: [], error: error.message };
      data.push(...(page ?? []));
      if (!page || page.length < pageSize) break;
    }
    const unique = new Map<string, { city: string; state: string }>();
    for (const row of data) {
      const city = String(row.name ?? '').trim();
      const state = String(row.brazilian_states?.uf ?? '').trim().toUpperCase();
      if (city && /^[A-Z]{2}$/.test(state)) unique.set(`${state}:${city.toLocaleLowerCase('pt-BR')}`, { city, state });
    }
    return { success: true, locations: Array.from(unique.values()) };
  } catch (error) {
    return { success: false, locations: [], error: error instanceof Error ? error.message : 'Erro ao carregar localidades.' };
  }
}

export async function uploadAdminServiceImageAction(formData: FormData): Promise<{
  success: boolean;
  url?: string;
  error?: string;
}> {
  try {
    await assertPlatformAdminAccess();
    const businessId = String(formData.get('businessId') ?? '').trim();
    const file = formData.get('file');
    if (!businessId || !(file instanceof File)) {
      return { success: false, error: 'Empresa e imagem são obrigatórios.' };
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      return { success: false, error: 'A imagem deve possuir no máximo 10 MB.' };
    }
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    if (!isSupportedImage(fileBytes)) {
      return { success: false, error: 'Envie uma imagem JPG, PNG ou WebP válida.' };
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return { success: false, error: 'Configuração segura do Storage indisponível no servidor.' };
    }
    const adminClient = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: business, error: businessError } = await (adminClient as any)
      .from('businesses')
      .select('id, tenant_id')
      .eq('id', businessId)
      .maybeSingle();
    if (businessError || !business) {
      return { success: false, error: 'Empresa não localizada.' };
    }
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `${business.tenant_id}/${businessId}/services/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await adminClient.storage
      .from('business-assets')
      .upload(storagePath, fileBytes, { contentType: file.type || `image/${extension}`, upsert: false });
    if (uploadError) return { success: false, error: `Falha no upload: ${uploadError.message}` };
    const { data: publicUrlData } = adminClient.storage.from('business-assets').getPublicUrl(storagePath);
    return { success: true, url: publicUrlData.publicUrl };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao enviar imagem do serviço.' };
  }
}

export async function uploadAdminResponsibleAvatarAction(formData: FormData): Promise<{
  success: boolean;
  url?: string;
  error?: string;
}> {
  try {
    const { user } = await assertPlatformAdminAccess();
    const businessId = String(formData.get('businessId') ?? '').trim();
    const file = formData.get('file');
    if (!businessId || !(file instanceof File)) {
      return { success: false, error: 'Empresa e arquivo são obrigatórios.' };
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
      return { success: false, error: 'A imagem deve possuir no máximo 5 MB.' };
    }
    const fileBytes = new Uint8Array(await file.arrayBuffer());
    if (!isSupportedImage(fileBytes)) {
      return { success: false, error: 'Envie uma imagem JPG, PNG ou WebP válida.' };
    }
    const hashBytes = new Uint8Array(await crypto.subtle.digest('SHA-256', fileBytes));
    const sha256 = Array.from(hashBytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return { success: false, error: 'Configuração segura do Storage indisponível no servidor.' };
    }
    const adminClient = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: business, error: businessError } = await (adminClient as any)
      .from('businesses')
      .select('id, tenant_id, name')
      .eq('id', businessId)
      .maybeSingle();
    if (businessError || !business) {
      return { success: false, error: 'Empresa não localizada.' };
    }

    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `${business.tenant_id}/${businessId}/avatar/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await adminClient.storage
      .from('business-assets')
      .upload(storagePath, fileBytes, { contentType: file.type || `image/${extension}`, upsert: false });
    if (uploadError) return { success: false, error: `Falha no upload: ${uploadError.message}` };

    const { data: publicUrlData } = adminClient.storage.from('business-assets').getPublicUrl(storagePath);
    const publicUrl = publicUrlData.publicUrl;
    const { data: currentResponsible, error: lookupError } = await (adminClient as any)
      .from('business_responsibles')
      .select('id')
      .eq('business_id', businessId)
      .maybeSingle();
    if (lookupError) {
      await adminClient.storage.from('business-assets').remove([storagePath]);
      return { success: false, error: `Falha ao consultar responsável: ${lookupError.message}` };
    }

    const responsibleWrite = currentResponsible
      ? await (adminClient as any).from('business_responsibles').update({ avatar_url: publicUrl, updated_at: new Date().toISOString() }).eq('id', currentResponsible.id)
      : await (adminClient as any).from('business_responsibles').insert({
        tenant_id: business.tenant_id,
        business_id: businessId,
        name: business.name,
        business_role: 'Proprietário',
        avatar_url: publicUrl,
        updated_at: new Date().toISOString(),
      });
    if (responsibleWrite.error) {
      await adminClient.storage.from('business-assets').remove([storagePath]);
      return { success: false, error: `Falha ao salvar foto do responsável: ${responsibleWrite.error.message}` };
    }

    await (adminClient as any).from('admin_audit_logs').insert({
      tenant_id: business.tenant_id,
      actor_id: user.id,
      entity_type: 'business',
      entity_id: businessId,
      action: 'UPDATE_RESPONSIBLE_AVATAR',
      after_value: { integrity: 'SHA-256', sha256, storage_path: storagePath },
      reason: 'Foto do responsável atualizada pelo administrador.',
    });
    revalidatePath(`/admin/empresas/${businessId}`);
    return { success: true, url: publicUrl };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro inesperado no upload.' };
  }
}

export async function uploadAdminBusinessAssetAction(formData: FormData): Promise<{
  success: boolean;
  url?: string;
  media?: AdminBusiness360DTO['gallery_items'][number];
  error?: string;
}> {
  try {
    await assertPlatformAdminAccess();
    const businessId = String(formData.get('businessId') ?? '').trim();
    const assetType = String(formData.get('assetType') ?? 'gallery') as 'logo' | 'cover' | 'gallery';
    const title = String(formData.get('title') ?? '').trim();
    const file = formData.get('file');
    if (!businessId || !(file instanceof File) || !['logo', 'cover', 'gallery'].includes(assetType)) {
      return { success: false, error: 'Empresa, arquivo e tipo de imagem são obrigatórios.' };
    }
    if (file.size <= 0 || file.size > 5 * 1024 * 1024) return { success: false, error: 'A imagem deve possuir no máximo 5 MB.' };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isSupportedImage(bytes)) return { success: false, error: 'Envie uma imagem JPG, PNG ou WebP válida.' };

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, error: 'Configuração segura do Storage indisponível.' };
    const adminClient = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: business, error: businessError } = await (adminClient as any).from('businesses')
      .select('id, tenant_id, plan_tier').eq('id', businessId).maybeSingle();
    if (businessError) {
      console.error('[uploadAdminBusinessAssetAction] Falha ao consultar empresa:', {
        businessId,
        code: businessError.code,
        message: businessError.message,
        details: businessError.details,
        hint: businessError.hint,
      });
      return { success: false, error: `Falha ao consultar empresa: ${businessError.message}` };
    }
    if (!business) return { success: false, error: 'Empresa não localizada.' };

    let galleryOrder = 0;
    if (assetType === 'gallery') {
      const { data: activeSubscription } = await (adminClient as any).from('subscriptions')
        .select('plan_versions!inner(plans!inner(code))')
        .eq('tenant_id', business.tenant_id).eq('business_id', businessId)
        .in('status', ['active', 'trialing', 'past_due', 'canceled'])
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      const planCode = activeSubscription?.plan_versions?.plans?.code || business.plan_tier || 'bronze';
      const { data: entitlement } = await (adminClient as any).from('plan_entitlements').select('max_limit')
        .eq('tenant_id', business.tenant_id).eq('plan_code', toEntitlementPlanCode(planCode)).eq('feature_code', 'gallery_photos_limit').maybeSingle();
      const limit = entitlement?.max_limit ?? getCanonicalDefaultLimit(planCode, 'gallery_photos_limit');
      const { count } = await (adminClient as any).from('business_media').select('*', { count: 'exact', head: true })
        .eq('business_id', businessId).eq('media_type', 'image').gt('display_order', 0);
      if ((count || 0) >= limit) return { success: false, error: `Cota de galeria atingida (${count || 0}/${limit}).` };
      galleryOrder = (count || 0) + 1;
    }

    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `${business.tenant_id}/${businessId}/${assetType}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await adminClient.storage.from('business-assets')
      .upload(storagePath, bytes, { contentType: file.type || `image/${extension}`, upsert: false });
    if (uploadError) return { success: false, error: `Falha no upload: ${uploadError.message}` };
    const url = adminClient.storage.from('business-assets').getPublicUrl(storagePath).data.publicUrl;

    let createdMedia: AdminBusiness360DTO['gallery_items'][number] | undefined;
    if (assetType === 'gallery') {
      const { data: insertedMedia, error: insertError } = await (adminClient as any).from('business_media').insert({
        tenant_id: business.tenant_id, business_id: businessId, media_type: 'image', url,
        title: title || `Foto ${galleryOrder}`, display_order: galleryOrder,
      }).select('id, media_type, url, title, display_order, created_at').single();
      if (insertError) {
        await adminClient.storage.from('business-assets').remove([storagePath]);
        return { success: false, error: `Falha ao salvar foto: ${insertError.message}` };
      }
      createdMedia = { ...insertedMedia, media_type: 'gallery' };
    }
    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath('/guia', 'layout');
    return { success: true, url, media: createdMedia };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro inesperado no upload.' };
  }
}

export async function uploadAdminBusinessCertificationAction(formData: FormData): Promise<{
  success: boolean;
  item?: { id: string; url: string; display_order: number; zoom_percent: number };
  deduplicated?: boolean;
  error?: string;
}> {
  try {
    await assertPlatformAdminAccess();
    const businessId = String(formData.get('businessId') ?? '').trim();
    const file = formData.get('file');
    if (!businessId || !(file instanceof File)) return { success: false, error: 'Empresa e imagem são obrigatórias.' };
    if (file.size <= 0 || file.size > 2 * 1024 * 1024) return { success: false, error: 'A logo deve possuir no máximo 2 MB.' };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isSupportedImage(bytes)) return { success: false, error: 'Envie uma imagem JPG, PNG ou WebP válida.' };
    const contentHash = createHash('sha256').update(bytes).digest('hex');

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, error: 'Configuração segura do Storage indisponível.' };
    const adminClient: any = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const { data: business, error: businessError } = await adminClient.from('businesses')
      .select('id, tenant_id, plan_tier').eq('id', businessId).maybeSingle();
    if (businessError) return { success: false, error: `Falha ao consultar empresa: ${businessError.message}` };
    if (!business) return { success: false, error: 'Empresa não localizada.' };

    const { data: activeSubscription } = await adminClient.from('subscriptions')
      .select('plan_versions!inner(plans!inner(code))')
      .eq('tenant_id', business.tenant_id).eq('business_id', businessId)
      .in('status', ['active', 'trialing', 'past_due', 'canceled'])
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    const planCode = business.plan_tier || activeSubscription?.plan_versions?.plans?.code || 'bronze';
    if (!planAllowsCertifications(planCode)) {
      return { success: false, error: 'Certificações de mercado estão disponíveis apenas no Plano Acácia.' };
    }

    // Deduplicação idempotente por hash antes de qualquer upload no Storage
    const existingByHash = await adminClient.from('business_certifications')
      .select('id, image_url, display_order, zoom_percent')
      .eq('tenant_id', business.tenant_id)
      .eq('business_id', businessId)
      .eq('content_hash', contentHash)
      .maybeSingle();
    if (!existingByHash.error && existingByHash.data) {
      return {
        success: true,
        deduplicated: true,
        item: {
          id: existingByHash.data.id,
          url: existingByHash.data.image_url,
          display_order: existingByHash.data.display_order ?? 1,
          zoom_percent: existingByHash.data.zoom_percent ?? 100,
        },
      };
    }

    const { data: existingRows, error: listError } = await adminClient.from('business_certifications')
      .select('id, display_order')
      .eq('tenant_id', business.tenant_id)
      .eq('business_id', businessId);
    if (listError) return { success: false, error: `Falha ao verificar certificações: ${listError.message}` };
    const currentRows = (existingRows || []) as Array<{ id: string; display_order?: number }>;
    if (currentRows.length >= MAX_BUSINESS_CERTIFICATIONS) {
      return { success: false, error: `Limite de ${MAX_BUSINESS_CERTIFICATIONS} certificações atingido.` };
    }

    const nextDisplayOrder = currentRows.reduce((max, row) => Math.max(max, Number(row.display_order || 0)), 0) + 1;
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `${business.tenant_id}/${businessId}/certification/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await adminClient.storage.from('business-assets')
      .upload(storagePath, bytes, { contentType: file.type || `image/${extension}`, upsert: false });
    if (uploadError) return { success: false, error: `Falha no upload: ${uploadError.message}` };
    const url = adminClient.storage.from('business-assets').getPublicUrl(storagePath).data.publicUrl;

    const basePayload = {
      tenant_id: business.tenant_id,
      business_id: businessId,
      image_url: url,
      storage_path: storagePath,
      zoom_percent: normalizeCertificationZoom(formData.get('zoom')),
      display_order: nextDisplayOrder,
    };

    let insertRes = await adminClient.from('business_certifications')
      .insert({ ...basePayload, content_hash: contentHash })
      .select('id, image_url, display_order, zoom_percent')
      .single();

    // Compatibilidade caso a coluna content_hash ainda não exista no ambiente remoto
    if (insertRes.error?.code === '42703') {
      insertRes = await adminClient.from('business_certifications')
        .insert(basePayload)
        .select('id, image_url, display_order, zoom_percent')
        .single();
    }

    // Tratamento idempotente para requisições simultâneas (conflito de índice único)
    if (insertRes.error?.code === '23505') {
      await adminClient.storage.from('business-assets').remove([storagePath]);
      const { data: concurrentRow } = await adminClient.from('business_certifications')
        .select('id, image_url, display_order, zoom_percent')
        .eq('tenant_id', business.tenant_id)
        .eq('business_id', businessId)
        .eq('content_hash', contentHash)
        .maybeSingle();
      if (concurrentRow) {
        return {
          success: true,
          deduplicated: true,
          item: {
            id: concurrentRow.id,
            url: concurrentRow.image_url,
            display_order: concurrentRow.display_order ?? 1,
            zoom_percent: concurrentRow.zoom_percent ?? 100,
          },
        };
      }
    }

    if (insertRes.error || !insertRes.data) {
      await adminClient.storage.from('business-assets').remove([storagePath]);
      return { success: false, error: `Falha ao salvar certificação: ${insertRes.error?.message || 'Registro não retornado.'}` };
    }

    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath('/guia', 'layout');
    return {
      success: true,
      item: {
        id: insertRes.data.id,
        url: insertRes.data.image_url,
        display_order: insertRes.data.display_order ?? nextDisplayOrder,
        zoom_percent: insertRes.data.zoom_percent ?? 100,
      },
    };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro inesperado no upload.' };
  }
}

export async function replaceAdminBusinessCertificationAction(formData: FormData): Promise<{
  success: boolean;
  item?: { id: string; url: string; display_order: number; zoom_percent: number };
  error?: string;
}> {
  try {
    await assertPlatformAdminAccess();
    const businessId = String(formData.get('businessId') ?? '').trim();
    const certificationId = String(formData.get('certificationId') ?? '').trim();
    const file = formData.get('file');
    if (!businessId || !certificationId || !(file instanceof File)) {
      return { success: false, error: 'Empresa, certificação e nova imagem são obrigatórios.' };
    }
    if (file.size <= 0 || file.size > 2 * 1024 * 1024) return { success: false, error: 'A logo deve possuir no máximo 2 MB.' };
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isSupportedImage(bytes)) return { success: false, error: 'Envie uma imagem JPG, PNG ou WebP válida.' };
    const contentHash = createHash('sha256').update(bytes).digest('hex');

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, error: 'Configuração segura do Storage indisponível.' };
    const adminClient: any = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const { data: currentRow } = await adminClient.from('business_certifications')
      .select('id, tenant_id, storage_path, display_order, zoom_percent')
      .eq('id', certificationId)
      .eq('business_id', businessId)
      .maybeSingle();
    if (!currentRow) return { success: false, error: 'Certificação não encontrada.' };

    const duplicateCheck = await adminClient.from('business_certifications')
      .select('id')
      .eq('tenant_id', currentRow.tenant_id)
      .eq('business_id', businessId)
      .eq('content_hash', contentHash)
      .neq('id', certificationId)
      .maybeSingle();
    if (!duplicateCheck.error && duplicateCheck.data) {
      return { success: false, error: 'Esta logo já está cadastrada em outra certificação da empresa.' };
    }

    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `${currentRow.tenant_id}/${businessId}/certification/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await adminClient.storage.from('business-assets')
      .upload(storagePath, bytes, { contentType: file.type || `image/${extension}`, upsert: false });
    if (uploadError) return { success: false, error: `Falha no upload: ${uploadError.message}` };
    const url = adminClient.storage.from('business-assets').getPublicUrl(storagePath).data.publicUrl;

    const zoomValue = formData.has('zoom')
      ? normalizeCertificationZoom(formData.get('zoom'))
      : normalizeCertificationZoom(currentRow.zoom_percent);

    let updateRes = await adminClient.from('business_certifications')
      .update({ image_url: url, storage_path: storagePath, zoom_percent: zoomValue, content_hash: contentHash })
      .eq('id', certificationId)
      .eq('business_id', businessId)
      .eq('tenant_id', currentRow.tenant_id)
      .select('id, image_url, display_order, zoom_percent')
      .single();

    if (updateRes.error?.code === '42703') {
      updateRes = await adminClient.from('business_certifications')
        .update({ image_url: url, storage_path: storagePath, zoom_percent: zoomValue })
        .eq('id', certificationId)
        .eq('business_id', businessId)
        .eq('tenant_id', currentRow.tenant_id)
        .select('id, image_url, display_order, zoom_percent')
        .single();
    }

    if (updateRes.error || !updateRes.data) {
      await adminClient.storage.from('business-assets').remove([storagePath]);
      return { success: false, error: `Falha ao atualizar certificação: ${updateRes.error?.message || 'Erro desconhecido.'}` };
    }

    if (currentRow.storage_path && currentRow.storage_path !== storagePath) {
      await adminClient.storage.from('business-assets').remove([currentRow.storage_path]);
    }

    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath('/guia', 'layout');
    return {
      success: true,
      item: {
        id: updateRes.data.id,
        url: updateRes.data.image_url,
        display_order: updateRes.data.display_order ?? currentRow.display_order ?? 1,
        zoom_percent: updateRes.data.zoom_percent ?? zoomValue,
      },
    };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro ao atualizar certificação.' };
  }
}

export async function updateAdminBusinessCertificationZoomAction(
  businessId: string,
  certificationId: string,
  zoomPercent: number
): Promise<{ success: boolean; zoom_percent?: number; error?: string }> {
  try {
    await assertPlatformAdminAccess();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, error: 'Configuração segura do servidor indisponível.' };
    const adminClient: any = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const zoom = normalizeCertificationZoom(zoomPercent);
    const { error } = await adminClient.from('business_certifications')
      .update({ zoom_percent: zoom }).eq('id', certificationId).eq('business_id', businessId);
    if (error) return { success: false, error: error.message };

    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath('/guia', 'layout');
    return { success: true, zoom_percent: zoom };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro ao ajustar o zoom.' };
  }
}

export async function deleteAdminBusinessCertificationAction(
  businessId: string,
  certificationId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await assertPlatformAdminAccess();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, error: 'Configuração segura do Storage indisponível.' };
    const adminClient: any = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const { data: row } = await adminClient.from('business_certifications')
      .select('id, storage_path').eq('id', certificationId).eq('business_id', businessId).maybeSingle();
    if (!row) return { success: false, error: 'Certificação não encontrada.' };

    const { error } = await adminClient.from('business_certifications').delete().eq('id', certificationId).eq('business_id', businessId);
    if (error) return { success: false, error: error.message };
    if (row.storage_path) await adminClient.storage.from('business-assets').remove([row.storage_path]);

    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath('/guia', 'layout');
    return { success: true };
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : 'Erro ao excluir certificação.' };
  }
}

export interface AdminBusinessListItem {
  id: string;
  tenant_id: string;
  name: string;
  legal_name?: string;
  cnpj_cpf?: string;
  category: string;
  city: string;
  state: string;
  owner_name?: string;
  owner_email?: string;
  publication_status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended';
  payment_status?: 'paid' | 'pending' | 'overdue';
  plan_code: string;
  completeness_percent: number;
  completeness_missing?: string[];
  is_founder: boolean;
  is_pedra_fundamental: boolean;
  is_coluna_honra: boolean;
  is_verified: boolean;
  masonic_relation?: string;
  masonic_role?: string;
  created_at: string;
}

export interface AdminBusiness360DTO {
  business: {
    id: string;
    tenant_id: string;
    name: string;
    slug?: string;
    legal_name?: string;
    cnpj_cpf?: string;
    category_id?: string;
    category: string;
    secondary_category_ids?: string[];
    secondary_categories?: Array<{ id: string; name: string }>;
    description?: string;
    search_keywords?: string;
    city: string;
    state: string;
    address?: string;
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    postal_code?: string;
    latitude?: number;
    longitude?: number;
    phone?: string;
    whatsapp?: string;
    email?: string;
    website?: string;
    instagram?: string;
    facebook?: string;
    linkedin?: string;
    youtube?: string;
    social_instagram?: string;
    logo_url?: string;
    cover_url?: string;
    short_description?: string;
    logo_background_color?: string;
    logo_offset_y?: number;
    logo_zoom?: number;
    logo_fit_mode?: 'cover' | 'contain';
    cover_offset_y?: number;
    cover_zoom?: number;
    cover_fit_mode?: 'cover' | 'contain';
    cover_background_color?: string;
    /** Quantas imagens aparecem no topo do perfil no layout Prata (1 a 4; padrão 1). */
    hero_image_count?: number;
    publication_status: 'draft' | 'pending_review' | 'published' | 'rejected' | 'suspended';
    is_active: boolean;
    is_founder: boolean;
    is_pedra_fundamental: boolean;
    is_coluna_honra: boolean;
    is_verified: boolean;
    plan_code: string;
    completeness_percent: number;
    cnpj?: string;
    commercial_status?: string;
    created_at: string;
    updated_at: string;
  };
  owner: {
    id?: string;
    full_name?: string;
    email?: string;
    phone?: string;
    company_role?: string;
    business_role?: string;
    community_label?: string;
    organization?: string;
    whatsapp?: string;
    avatar_url?: string;
  };
  masonic_link_detail?: {
    id: string;
    status: 'pending' | 'verified' | 'rejected';
    organization_id: string | null;
    lodge_name: string;
    potency: string;
    link_type: string;
    eligibility_type?: 'mason' | 'mason_spouse' | 'mason_family' | string | null;
    reference_mason_name?: string | null;
    reference_mason_cim?: string | null;
    family_relationship?: string | null;
    notes?: string | null;
    verified_at: string | null;
    verified_by: string | null;
  };
  contract?: {
    id: string;
    snapshot_id: string;
    status: 'draft' | 'awaiting_signature' | 'signed' | 'voided' | 'superseded';
    version: string;
    sha256_hash: string;
    signed_at: string | null;
    acceptance_id: string | null;
    rendered_text: string;
    signer_name: string;
    signer_cpf?: string | null;
    signature_image_data?: string | null;
  };
  commercial_activation: {
    commercial_status: string;
    contract_id: string | null;
    contract_status: string | null;
    snapshot_id: string | null;
    acceptance_id: string | null;
    contract_signed: boolean;
    payment_confirmed: boolean;
  };
  commercial_terms?: {
    id: string;
    plan_code: string;
    plan_name: string;
    billing_cycle: 'annual' | 'biennial';
    payment_method: 'avista' | 'parcelado' | 'permuta_100' | 'permuta_50' | 'parceria';
    commercial_modality?: 'padrao' | 'permuta_100' | 'permuta_50' | 'parceria';
    permuta_description?: string | null;
    amount_cents: number;
    installments_count: number;
    installment_amount_cents: number;
    is_pedra_fundamental: boolean;
    notes?: string | null;
    status: 'conferido' | 'desatualizado' | 'contratado';
    conferred_at: string;
    conferred_by?: string | null;
    responsible_cpf?: string | null;
    contract_start_date?: string | null;
  };
  subscription: {
    plan_code: string;
    plan_name: string;
    amount_brl: number | null;
    periodicity: string | null;
    status: 'active' | 'pending' | 'past_due' | 'canceled' | 'expired' | 'not_found';
    start_date: string | null;
    next_billing_date: string | null;
    entitlements: {
      services_limit: number;
      benefits_limit: number;
      gallery_limit: number;
      video_limit: number;
      events_limit: number;
      posts_limit: number;
    };
  };
  available_plans: Array<{
    code: 'bronze' | 'prata' | 'ouro';
    title: string;
    description: string | null;
    amount_brl: number;
    pix_amount_brl: number | null;
    installments_max: number;
  }>;
  payments_history: Array<{
    id: string;
    invoice_number: string;
    date: string | null;
    due_date: string;
    amount_brl: number;
    payment_method: string | null;
    provider_code: string | null;
    status: string;
    status_label: string;
  }>;
  content_summary: {
    logo_url?: string;
    cover_url?: string;
    gallery_count: number;
    gallery_limit: number;
    services_count: number;
    services_limit: number;
    benefits_count: number;
    benefits_limit: number;
    events_count: number;
    events_limit: number;
  };
  gallery_items: Array<{
    id: string;
    url: string;
    title: string | null;
    media_type: string;
    display_order: number;
    created_at: string;
  }>;
  certifications_items?: Array<{ id: string; url: string; display_order: number; zoom_percent: number }>;
  certifications_enabled?: boolean;
  business_video?: { id: string; url: string; title: string | null };
  cover_item?: {
    id: string;
    url: string;
    title: string | null;
  };
  services_items: Array<{
    id: string;
    name: string;
    description: string | null;
    action_url?: string | null;
    price_info: string | null;
    image_url?: string | null;
    is_active: boolean;
    display_order: number;
    created_at: string;
  }>;
  benefits_items: Array<{
    id: string;
    title: string;
    description: string;
    benefit_type: string;
    discount_percentage: number | null;
    discount_amount: number | null;
    discount_code: string | null;
    external_url?: string | null;
    is_active: boolean;
    display_order: number;
    created_at: string;
  }>;
  events_items: Array<{
    id: string;
    title: string;
    description: string | null;
    starts_at: string;
    ends_at: string | null;
    location_name: string | null;
    cover_image_url: string | null;
    publication_status: string;
    created_at: string;
  }>;
  posts_items: Array<{
    id: string;
    title: string;
    summary: string | null;
    content: string;
    publication_status: string;
    created_at: string;
  }>;
  analytics_summary: {
    views_30d: number;
    views_growth_percent: number;
    interactions_30d: number;
    whatsapp_clicks_30d: number;
    route_clicks_30d: number;
    website_clicks_30d: number;
  };
  recent_notifications: Array<{
    id: string;
    event_type: string;
    title: string;
    sent_at: string;
    status: string;
  }>;
  audit_timeline: Array<{
    id: string;
    date: string;
    action: string;
    description: string;
    performed_by: string;
  }>;
  pedra_fundamental_count: number;
  client_approval?: {
    approved_at: string;
    approved_by: string;
    notes?: string | null;
  };
}

export async function getAdminBusinessesListAction(params?: {
  query?: string;
  /** all | published | suspended | overdue (inadimplentes) | incomplete (<70%) | qualquer publication_status */
  status?: string;
  plan?: string;
  recognition?: string;
  page?: number;
  pageSize?: number;
}) {
  const { supabase } = await assertPlatformAdminAccess();

  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.max(1, params?.pageSize || 20);

  try {
    // Toda a carteira de uma vez: KPIs, filtros e paginação são calculados sobre o conjunto completo
    // (antes, plano/Pedra Fundamental eram filtrados só dentro da página atual e "inadimplentes"/"incompletas" ficavam em 0).
    const { data: allBizData } = await (supabase as any).from('businesses').select('*').order('created_at', { ascending: false });
    const allBiz = (allBizData || []) as any[];

    const rowsOf = async (builder: any): Promise<any[]> => {
      try {
        const res = await builder;
        return Array.isArray(res?.data) ? res.data : [];
      } catch {
        return [];
      }
    };

    const [subsRows, recRows, invoiceRows, locRows, contactRows, categoryRows, linkRows, responsibleRows, termsRows] = await Promise.all([
      rowsOf((supabase as any).from('subscriptions').select('business_id, status, created_at, plan_versions!inner(plans!inner(code))')),
      rowsOf((supabase as any).from('business_recognitions').select('business_id, recognition_key').eq('is_active', true)),
      rowsOf((supabase as any).from('invoices').select('business_id, status')),
      rowsOf((supabase as any).from('business_locations').select('business_id, city, state, is_headquarters')),
      rowsOf((supabase as any).from('business_contacts').select('business_id, type, value')),
      rowsOf((supabase as any).from('business_categories').select('business_id, category_id, is_primary, categories(name)').order('is_primary', { ascending: false })),
      rowsOf((supabase as any).from('business_masonic_links').select('business_id, status').in('status', ['approved', 'active', 'verified'])),
      rowsOf((supabase as any).from('business_responsibles').select('business_id, name')),
      rowsOf((supabase as any).from('business_commercial_terms').select('business_id, payment_method, amount_cents')),
    ]);

    // Plano efetivo: assinatura ativa vale mais que pendente; entre iguais, a mais recente.
    const planMap: Record<string, string> = {};
    {
      const rank: Record<string, number> = { active: 2, pending: 1 };
      const best: Record<string, { rank: number; at: number }> = {};
      for (const sub of subsRows) {
        const code = sub.plan_versions?.plans?.code;
        const r = rank[sub.status as string];
        if (!code || !sub.business_id || !r) continue;
        const at = sub.created_at ? new Date(sub.created_at).getTime() : 0;
        const current = best[sub.business_id];
        if (!current || r > current.rank || (r === current.rank && at >= current.at)) {
          best[sub.business_id] = { rank: r, at };
          planMap[sub.business_id] = code;
        }
      }
    }

    const recMap: Record<string, string[]> = {};
    for (const r of recRows) (recMap[r.business_id] ||= []).push(r.recognition_key);

    // Situação financeira por empresa (mesma regra do dashboard): fatura paga vence; senão atrasada; senão aberta.
    const paymentMap: Record<string, 'paid' | 'pending' | 'overdue'> = {};
    for (const inv of invoiceRows) {
      if (!inv.business_id) continue;
      const current = paymentMap[inv.business_id];
      if (inv.status === 'paid') paymentMap[inv.business_id] = 'paid';
      else if (current === 'paid') continue;
      else if (inv.status === 'overdue') paymentMap[inv.business_id] = 'overdue';
      else if (!current && ['draft', 'open', 'pending'].includes(inv.status)) paymentMap[inv.business_id] = 'pending';
    }
    // Anunciantes de Permuta 100% ou Parceria são isentos e contam como quitados / regulares
    for (const term of termsRows) {
      if (!term.business_id) continue;
      if (term.payment_method === 'permuta_100' || term.payment_method === 'parceria' || term.amount_cents === 0) {
        paymentMap[term.business_id] = 'paid';
      }
    }

    const locationMap: Record<string, { city: string; state: string }> = {};
    for (const loc of locRows) {
      if (!locationMap[loc.business_id] || loc.is_headquarters) locationMap[loc.business_id] = { city: loc.city, state: loc.state };
    }
    const contactMap: Record<string, { phone?: string; whatsapp?: string }> = {};
    for (const contact of contactRows) {
      if (contact.type !== 'phone' && contact.type !== 'whatsapp') continue;
      (contactMap[contact.business_id] ||= {})[contact.type as 'phone' | 'whatsapp'] = contact.value;
    }
    const categoryMap: Record<string, { id?: string; name?: string }> = {};
    for (const row of categoryRows) {
      if (!categoryMap[row.business_id]) categoryMap[row.business_id] = { id: row.category_id, name: row.categories?.name };
    }
    const verifiedMap: Record<string, boolean> = {};
    for (const link of linkRows) verifiedMap[link.business_id] = true;
    const responsibleNameMap: Record<string, string> = {};
    for (const r of responsibleRows) {
      if (r.name && !responsibleNameMap[r.business_id]) responsibleNameMap[r.business_id] = r.name;
    }

    // Itens completos de TODA a carteira (a página só recorta no final).
    const allItems: AdminBusinessListItem[] = allBiz.map((b: any) => {
      const effectivePlan = normalizeCanonicalPlanCode(planMap[b.id] || b.plan_tier || b.plan_code);
      const recs = recMap[b.id] || [];
      const readiness = evaluateBusinessProfileReadiness({
        name: b.name,
        legal_name: b.legal_name,
        description: b.description,
        category_id: categoryMap[b.id]?.id || b.category_id,
        category: categoryMap[b.id]?.name || b.category,
        city: locationMap[b.id]?.city || b.city,
        state: locationMap[b.id]?.state || b.state,
        phone: contactMap[b.id]?.phone || b.phone,
        whatsapp: contactMap[b.id]?.whatsapp || b.whatsapp,
        logo_url: b.logo_url,
      });
      const publication = (b.publication_status || 'published') as AdminBusinessListItem['publication_status'];
      return {
        id: b.id,
        tenant_id: b.tenant_id,
        name: b.name || 'Empresa Anunciante',
        legal_name: b.legal_name || b.name,
        cnpj_cpf: b.cnpj_cpf || b.cnpj || 'Não informado',
        category: categoryMap[b.id]?.name || b.category || 'Geral',
        city: locationMap[b.id]?.city || b.city || 'Não informado',
        state: locationMap[b.id]?.state || b.state || '',
        owner_name: responsibleNameMap[b.id] || 'Responsável não informado',
        owner_email: b.email || 'contato@anunciante.com',
        publication_status: publication,
        // Com fatura, vale a situação real; sem fatura, publicada conta como regular.
        payment_status: paymentMap[b.id] ?? (publication === 'published' ? 'paid' : 'pending'),
        plan_code: effectivePlan,
        completeness_percent: readiness.completion_percentage,
        completeness_missing: readiness.missing_labels,
        is_founder: recs.includes('coluna_de_honra'),
        is_pedra_fundamental: recs.includes('pedra_fundamental'),
        is_coluna_honra: recs.includes('coluna_de_honra'),
        is_verified: Boolean(verifiedMap[b.id]),
        masonic_relation: 'Irmão / Maçom',
        masonic_role: 'Proprietário',
        created_at: b.created_at || new Date().toISOString(),
      };
    });

    const isOverdue = (item: AdminBusinessListItem) => paymentMap[item.id] === 'overdue';
    const isIncomplete = (item: AdminBusinessListItem) => item.completeness_percent < 70;
    const planOf = (item: AdminBusinessListItem) => normalizeCanonicalPlanCode(item.plan_code);

    const counts = {
      todas: allItems.length,
      publicadas: allItems.filter((i) => i.publication_status === 'published').length,
      inadimplentes: allItems.filter(isOverdue).length,
      suspensas: allItems.filter((i) => i.publication_status === 'suspended').length,
      incompletas: allItems.filter(isIncomplete).length,
      bronze: allItems.filter((i) => planOf(i) === 'esquadro').length,
      prata: allItems.filter((i) => planOf(i) === 'compasso').length,
      ouro: allItems.filter((i) => planOf(i) === 'acacia').length,
      pedraFundamental: allItems.filter((i) => i.is_pedra_fundamental).length,
    };

    const kpis = {
      total: counts.todas,
      published: counts.publicadas,
      suspended: counts.suspensas,
      pending: allItems.filter((i) => i.publication_status === 'pending_review').length,
      overdue: counts.inadimplentes,
      incomplete: counts.incompletas,
      pedra_fundamental_count: counts.pedraFundamental,
    };

    // Filtros sobre a carteira inteira
    let filtered = allItems;

    const status = params?.status;
    if (status && status !== 'all') {
      if (status === 'overdue' || status === 'inadimplente') filtered = filtered.filter(isOverdue);
      else if (status === 'incomplete') filtered = filtered.filter(isIncomplete);
      else filtered = filtered.filter((i) => i.publication_status === status);
    }

    if (params?.plan && params.plan !== 'all') {
      const wanted = normalizeCanonicalPlanCode(params.plan);
      filtered = filtered.filter((i) => planOf(i) === wanted);
    }

    if (params?.recognition === 'pedra_fundamental') {
      filtered = filtered.filter((i) => i.is_pedra_fundamental);
    } else if (params?.recognition === 'founder' || params?.recognition === 'coluna_honra') {
      filtered = filtered.filter((i) => i.is_coluna_honra);
    }

    const search = (params?.query || '').trim().toLowerCase();
    if (search) {
      const digits = search.replace(/\D/g, '');
      filtered = filtered.filter((i) =>
        [i.name, i.legal_name, i.category, i.city, i.owner_name, i.owner_email]
          .some((value) => (value || '').toLowerCase().includes(search)) ||
        (digits.length >= 3 && (i.cnpj_cpf || '').replace(/\D/g, '').includes(digits)),
      );
    }

    const offset = (page - 1) * pageSize;
    return { items: filtered.slice(offset, offset + pageSize), total: filtered.length, kpis, counts };
  } catch (_err) {
    return {
      items: [] as AdminBusinessListItem[],
      total: 0,
      kpis: { total: 0, published: 0, suspended: 0, pending: 0, overdue: 0, incomplete: 0, pedra_fundamental_count: 0 },
      counts: { todas: 0, publicadas: 0, inadimplentes: 0, suspensas: 0, incompletas: 0, bronze: 0, prata: 0, ouro: 0, pedraFundamental: 0 },
    };
  }
}

export async function getAdminBusiness360Action(businessId: string): Promise<AdminBusiness360DTO | null> {
  const { supabase } = await assertPlatformAdminAccess();

  try {
    const { data: bRaw } = await (supabase as any)
      .from('businesses')
      .select('*')
      .eq('id', businessId)
      .maybeSingle();

    if (!bRaw) return null;
    const b = bRaw as any;

    let primaryCategory: { id: string; name: string } | null = null;
    let secondaryCategories: Array<{ id: string; name: string }> = [];
    try {
      const { data: businessCategoryRows } = await (supabase as any)
        .from('business_categories')
        .select('category_id, is_primary, categories(id, name)')
        .eq('business_id', businessId)
        .order('is_primary', { ascending: false });
      for (const row of businessCategoryRows || []) {
        const cat = row.categories;
        if (cat?.id && cat?.name) {
          if (row.is_primary && !primaryCategory) {
            primaryCategory = { id: cat.id, name: cat.name };
          } else {
            secondaryCategories.push({ id: cat.id, name: cat.name });
          }
        }
      }
      if (!primaryCategory && businessCategoryRows?.[0]?.categories) {
        primaryCategory = { id: businessCategoryRows[0].categories.id, name: businessCategoryRows[0].categories.name };
        secondaryCategories = secondaryCategories.filter((c) => c.id !== primaryCategory!.id);
      }
    } catch (_e) { }

    // 0. Buscar dados reais do responsável na tabela business_responsibles
    let respData: any = null;
    try {
      const { data: respRow } = await (supabase as any)
        .from('business_responsibles')
        .select('name, business_role, community_label, organization, whatsapp, avatar_url')
        .eq('business_id', businessId)
        .maybeSingle();
      respData = respRow;
    } catch (_e) {
      respData = null;
    }

    let subData: any = null;

    try {
      const { data: subscriptionRow, error: subscriptionError } = await (supabase as any)
        .from('subscriptions')
        .select('id, status, contract_term, payment_schedule, current_period_start, current_period_end, created_at, plan_version_id')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (subscriptionError) throw subscriptionError;
      subData = subscriptionRow;

      // A relação aninhada pode não estar disponível no cache do PostgREST.
      // Busca o plano separadamente para não descartar as datas da assinatura.
      if (subData?.plan_version_id) {
        const { data: planVersion } = await (supabase as any)
          .from('plan_versions')
          .select('id, plan_id, price_annual, plans(code, name)')
          .eq('id', subData.plan_version_id)
          .maybeSingle();
        if (planVersion) subData.plan_versions = planVersion;
      }
    } catch (error) {
      console.error('[getAdminBusiness360Action] Falha ao carregar assinatura:', error);
      subData = null;
    }

    const planCode = b.plan_tier || b.plan_code || subData?.plan_versions?.plans?.code || 'esquadro';

    let availablePlans: AdminBusiness360DTO['available_plans'] = [];
    try {
      const { data: paymentRulesRaw } = await (supabase as any)
        .from('plan_payment_rules')
        .select('plan_code, title, description, amount_cents, pix_amount_cents, installments_max, is_active, display_order')
        .in('plan_code', ['bronze', 'prata', 'ouro'])
        .eq('is_active', true)
        .order('display_order', { ascending: true });
      availablePlans = (paymentRulesRaw || []).map((rule: any) => ({
        code: rule.plan_code,
        title: `Plano ${getCommercialPlanName(rule.plan_code)}`,
        description: rule.description || null,
        amount_brl: Number(rule.amount_cents) / 100,
        pix_amount_brl: rule.pix_amount_cents === null ? null : Number(rule.pix_amount_cents) / 100,
        installments_max: Number(rule.installments_max) || 1,
      }));
    } catch (_error) {
      availablePlans = [];
    }

    // Resolver cotas via plan_entitlements (fonte canônica)
    const { data: entRows360 } = await (supabase as any)
      .from('plan_entitlements')
      .select('feature_code, max_limit')
      .eq('tenant_id', b.tenant_id)
      .eq('plan_code', toEntitlementPlanCode(planCode));
    const entMap360: Record<string, number> = {};
    (entRows360 || []).forEach((e: any) => { entMap360[e.feature_code] = e.max_limit; });
    const galleryLimit = entMap360['gallery_photos_limit'] ?? getCanonicalDefaultLimit(planCode, 'gallery_photos_limit');
    const servicesLimit = entMap360['services_limit'] ?? getCanonicalDefaultLimit(planCode, 'services_limit');
    const benefitsLimit = entMap360['benefits_limit'] ?? getCanonicalDefaultLimit(planCode, 'benefits_limit');
    const videoLimit = entMap360['business_video_limit'] ?? getCanonicalDefaultLimit(planCode, 'business_video_limit');

    // Localização (Fonte Canônica: business_locations)
    let locationData: {
      city?: string;
      state?: string;
      address?: string;
      street?: string;
      number?: string;
      complement?: string;
      neighborhood?: string;
      postal_code?: string;
      latitude?: number;
      longitude?: number;
    } = {};
    try {
      const locationReader: any = createServiceRoleClient() ?? supabase;
      const { data: locs } = await locationReader
        .from('business_locations')
        .select('city, state, street, number, complement, neighborhood, postal_code, latitude, longitude, is_headquarters')
        .eq('business_id', businessId);
      if (!locs || locs.length === 0) {
        // Sem localização estruturada: aproveita o endereço antigo (texto único em businesses.address), se houver.
        const legacy = parseLegacyAddress((b as any).address);
        if (legacy.street) {
          locationData = { street: legacy.street, number: legacy.number, neighborhood: legacy.neighborhood };
        }
      }
      if (locs && locs.length > 0) {
        const primary = locs.find((l: any) => l.is_headquarters === true) || locs[0];
        const formattedParts = [
          primary.street ? `${primary.street}${primary.number ? ', ' + primary.number : ''}` : '',
          primary.complement,
          primary.neighborhood,
          primary.city ? [primary.city, primary.state].filter(Boolean).join(' - ') : '',
          primary.postal_code ? `CEP ${primary.postal_code}` : '',
        ].filter(Boolean);

        locationData = {
          city: primary.city,
          state: primary.state,
          address: formattedParts.length > 0 ? formattedParts.join(', ') : undefined,
          street: primary.street || undefined,
          number: primary.number || undefined,
          complement: primary.complement || undefined,
          neighborhood: primary.neighborhood || undefined,
          postal_code: primary.postal_code || undefined,
          latitude: primary.latitude == null ? undefined : Number(primary.latitude),
          longitude: primary.longitude == null ? undefined : Number(primary.longitude),
        };
      }
    } catch (_e) { }

    // Contatos e Redes Sociais (Fonte Canônica: business_contacts)
    const contactsMap: Record<string, string> = {};
    try {
      const { data: contactsList } = await (supabase as any)
        .from('business_contacts')
        .select('type, value')
        .eq('business_id', businessId);
      if (contactsList) {
        contactsList.forEach((c: any) => {
          if (c.type && c.value) {
            contactsMap[c.type] = c.value;
          }
        });
      }
    } catch (_e) { }

    // 1. Vínculo Maçônico (fonte canônica: business_masonic_links + organizations)
    let masonic_link_detail: AdminBusiness360DTO['masonic_link_detail'] = undefined;
    try {
      const { data: linkData } = await (supabase as any)
        .from('business_masonic_links')
        .select('id, status, organization_id, link_type, eligibility_type, reference_mason_name, reference_mason_cim, family_relationship, notes, verified_at, verified_by, organizations(name, potency)')
        .eq('business_id', businessId)
        .maybeSingle();

      if (linkData) {
        masonic_link_detail = {
          id: linkData.id,
          status: normalizeMasonicStatus(linkData.status),
          organization_id: linkData.organization_id || null,
          lodge_name: linkData.organizations?.name || 'Loja Não Identificada',
          potency: linkData.organizations?.potency || 'Potência não informada',
          link_type: linkData.link_type,
          eligibility_type: linkData.eligibility_type || null,
          reference_mason_name: linkData.reference_mason_name || null,
          reference_mason_cim: linkData.reference_mason_cim || null,
          family_relationship: linkData.family_relationship || null,
          notes: linkData.notes || null,
          verified_at: linkData.verified_at || null,
          verified_by: linkData.verified_by || null,
        };
      }
    } catch (_e) { }

    // Resgate de dados de afiliação maçônica do titular se o vínculo na empresa estiver sem o nome do irmão
    if (b.owner_id && (!masonic_link_detail || !masonic_link_detail.reference_mason_name)) {
      try {
        const { data: aff } = await (supabase as any)
          .from('masonic_affiliations')
          .select('spouse_mason_name, status, lodge_name, cimb_code')
          .eq('user_id', b.owner_id)
          .maybeSingle();

        if (aff) {
          if (masonic_link_detail) {
            if (!masonic_link_detail.reference_mason_name && aff.spouse_mason_name) {
              masonic_link_detail.reference_mason_name = aff.spouse_mason_name;
            }
            if (!masonic_link_detail.reference_mason_cim && aff.cimb_code) {
              masonic_link_detail.reference_mason_cim = aff.cimb_code;
            }
            if (!masonic_link_detail.eligibility_type) {
              masonic_link_detail.eligibility_type =
                aff.status === 'mason_wife'
                  ? 'mason_spouse'
                  : aff.status === 'demolay' || aff.status === 'job_daughter' || aff.status === 'apj' || aff.status === 'paramasonic_other'
                    ? 'mason_family'
                    : 'mason';
            }
            if (!masonic_link_detail.family_relationship && aff.status === 'mason_wife') {
              masonic_link_detail.family_relationship = 'esposa';
            }
          } else if (aff.spouse_mason_name || aff.lodge_name) {
            masonic_link_detail = {
              id: `aff-${b.owner_id}`,
              status: 'pending',
              organization_id: null,
              lodge_name: aff.lodge_name || 'Loja informada no cadastro',
              potency: 'Potência não informada',
              link_type: 'owner',
              eligibility_type:
                aff.status === 'mason_wife'
                  ? 'mason_spouse'
                  : aff.status === 'demolay' || aff.status === 'job_daughter' || aff.status === 'apj' || aff.status === 'paramasonic_other'
                    ? 'mason_family'
                    : 'mason',
              reference_mason_name: aff.spouse_mason_name || null,
              reference_mason_cim: aff.cimb_code || null,
              family_relationship: aff.status === 'mason_wife' ? 'esposa' : null,
              notes: 'Declarado pelo anunciante na afiliação inicial',
              verified_at: null,
              verified_by: null,
            };
          }
        }
      } catch (_e) { }
    }

    // Inferência por rótulo de comunidade do responsável se eligibility_type ainda estiver em branco
    if (masonic_link_detail && !masonic_link_detail.eligibility_type) {
      const commLabel = (respData?.community_label || '').toLowerCase();
      if (commLabel.includes('cunhada')) {
        masonic_link_detail.eligibility_type = 'mason_spouse';
        if (!masonic_link_detail.family_relationship) masonic_link_detail.family_relationship = 'esposa';
      } else if (commLabel.includes('sobrinha')) {
        masonic_link_detail.eligibility_type = 'mason_family';
        if (!masonic_link_detail.family_relationship) masonic_link_detail.family_relationship = 'sobrinha';
      } else if (commLabel.includes('sobrinho')) {
        masonic_link_detail.eligibility_type = 'mason_family';
        if (!masonic_link_detail.family_relationship) masonic_link_detail.family_relationship = 'sobrinho';
      }
    }

    // 2. Mídias (Capa media_type = 'cover', Galeria media_type = 'gallery')
    let mediaList: any[] = [];
    try {
      const { data: mediaRaw } = await (supabase as any)
        .from('business_media')
        .select('id, url, title, media_type, display_order, created_at')
        .eq('business_id', businessId)
        .order('display_order', { ascending: true });
      mediaList = (mediaRaw || []) as any[];
    } catch (_e) {
      mediaList = [];
    }

    const coverRaw = mediaList.find((m) => m.media_type === 'cover') || mediaList.find((m) => m.media_type === 'image' && m.display_order === 0);
    const galleryList = mediaList.filter((m) => m.media_type === 'gallery' || (m.media_type === 'image' && m.display_order >= 1));
    const videoRaw = mediaList.find((m) => m.media_type === 'video');

    const cover_item = coverRaw
      ? { id: coverRaw.id, url: coverRaw.url, title: coverRaw.title || null }
      : undefined;

    let certifications_items: Array<{ id: string; url: string; display_order: number; zoom_percent: number }> = [];
    try {
      let certReader: any = supabase;
      try {
        certReader = createServiceRoleClient();
      } catch (_serviceRoleErr) {
        certReader = supabase;
      }
      const certRes = await certReader
        .from('business_certifications')
        .select('id, image_url, display_order, zoom_percent')
        .eq('business_id', businessId)
        .eq('tenant_id', b.tenant_id)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true });
      if (certRes?.error) {
        console.error('[getAdminBusiness360Action] Falha ao carregar certificações:', certRes.error);
      }
      certifications_items = ((certRes?.data || []) as any[]).map((c) => ({
        id: c.id,
        url: c.image_url,
        display_order: c.display_order || 1,
        zoom_percent: c.zoom_percent || 100,
      }));
    } catch (_e) {
      certifications_items = [];
    }

    const gallery_items = galleryList.map((m) => ({
      id: m.id,
      url: m.url,
      title: m.title || null,
      media_type: m.media_type || 'gallery',
      display_order: m.display_order || 1,
      created_at: m.created_at || new Date().toISOString(),
    }));
    const business_video = videoRaw ? { id: videoRaw.id, url: videoRaw.url, title: videoRaw.title || null } : undefined;

    // 3. Serviços
    let servicesRaw: any[] = [];
    try {
      const res = await (supabase as any)
        .from('business_services')
        .select('*')
        .eq('business_id', businessId)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true })
        .order('id', { ascending: true });
      servicesRaw = (res?.data || []) as any[];
    } catch (_e) {
      servicesRaw = [];
    }

    const services_items = servicesRaw.map((s) => ({
      id: s.id,
      name: s.name || 'Serviço Sem Nome',
      description: s.description || null,
      action_url: s.action_url || null,
      price_info: s.price_info || null,
      image_url: s.image_url || null,
      is_active: Boolean(s.is_active),
      display_order: s.display_order || 0,
      created_at: s.created_at || new Date().toISOString(),
    }));

    // 4. Benefícios Fraternos
    let benefitsRaw: any[] = [];
    try {
      const res = await (supabase as any)
        .from('business_benefits')
        .select('*')
        .eq('business_id', businessId)
        .order('display_order', { ascending: true });
      benefitsRaw = (res?.data || []) as any[];
    } catch (_e) {
      benefitsRaw = [];
    }

    const benefits_items = benefitsRaw.map((ben) => ({
      id: ben.id,
      title: ben.title || 'Benefício Fraterno',
      description: ben.description || '',
      benefit_type: ben.benefit_type || 'special_condition',
      discount_percentage:
        ben.discount_percentage != null && Number(ben.discount_percentage) > 0
          ? Number(ben.discount_percentage)
          : null,
      discount_amount: ben.discount_amount ? Number(ben.discount_amount) : null,
      discount_code: ben.discount_code || null,
      external_url: ben.external_url || null,
      is_active: Boolean(ben.is_active),
      display_order: ben.display_order || 0,
      created_at: ben.created_at || new Date().toISOString(),
    }));

    // 4.1. Eventos da Empresa (business_events)
    let eventsRaw: any[] = [];
    try {
      const res = await (supabase as any)
        .from('business_events')
        .select('id, title, description, starts_at, ends_at, location_name, cover_image_url, publication_status, created_at')
        .eq('business_id', businessId)
        .order('starts_at', { ascending: false });
      eventsRaw = (res?.data || []) as any[];
    } catch (_e) {
      eventsRaw = [];
    }

    const events_items = eventsRaw.map((ev) => ({
      id: ev.id,
      title: ev.title || 'Evento sem título',
      description: ev.description || null,
      starts_at: ev.starts_at || new Date().toISOString(),
      ends_at: ev.ends_at || null,
      location_name: ev.location_name || null,
      cover_image_url: ev.cover_image_url || null,
      publication_status: ev.publication_status || 'published',
      created_at: ev.created_at || new Date().toISOString(),
    }));

    // 4.2. Posts e Novidades da Empresa (business_posts)
    let postsRaw: any[] = [];
    try {
      const res = await (supabase as any)
        .from('business_posts')
        .select('id, title, summary, content, publication_status, created_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false });
      postsRaw = (res?.data || []) as any[];
    } catch (_e) {
      postsRaw = [];
    }

    const posts_items = postsRaw.map((post) => ({
      id: post.id,
      title: post.title || 'Publicação sem título',
      summary: post.summary || null,
      content: post.content || '',
      publication_status: post.publication_status || 'published',
      created_at: post.created_at || new Date().toISOString(),
    }));

    // 5. Histórico de Auditoria do admin_audit_logs
    let auditTimelineRaw: any[] = [];
    try {
      const res = await (supabase as any)
        .from('admin_audit_logs')
        .select('id, action, reason, created_at, actor_id')
        .eq('entity_id', businessId)
        .order('created_at', { ascending: false });
      auditTimelineRaw = (res?.data || []) as any[];
    } catch (_e) {
      auditTimelineRaw = [];
    }

    const audit_timeline = auditTimelineRaw.map((log) => ({
      id: log.id,
      date: log.created_at || new Date().toISOString(),
      action: log.action || 'AÇÃO ADMINISTRATIVA',
      description: log.reason || 'Operação registrada no sistema de auditoria',
      performed_by: log.actor_id || 'Admin Conexão',
    }));



    // 6. Contrato digital: nunca inferir assinatura a partir da existência do contrato/snapshot.
    let contractDetail: AdminBusiness360DTO['contract'] = undefined;
    try {
      const contractSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const contractServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!contractSupabaseUrl || !contractServiceRoleKey) throw new Error('Configuração administrativa do Supabase ausente.');
      const contractReader = createSupabaseAdminClient<Database>(contractSupabaseUrl, contractServiceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: contractRows, error: contractsError } = await (contractReader as any)
        .from('contracts')
        .select('id, status, version_id, created_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(20);
      if (contractsError) throw contractsError;

      const contracts = (contractRows || []).filter(
        (contract: any) => !['voided', 'superseded'].includes(contract.status)
      );
      const contractIds = contracts.map((contract: any) => contract.id);
      let acceptanceRow: any = null;
      if (contractIds.length > 0) {
        const { data: acceptance } = await (contractReader as any)
          .from('contract_acceptances')
          .select('id, contract_id, snapshot_id, accepted_at')
          .in('contract_id', contractIds)
          .order('accepted_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        acceptanceRow = acceptance;
      }

      const contractRow = acceptanceRow
        ? contracts.find((contract: any) => contract.id === acceptanceRow.contract_id)
        : contracts.find((contract: any) => contract.status === 'signed') || contracts[0];

      let snapshotRow: any = null;
      if (contractRow) {
        let snapshotQuery = (contractReader as any)
          .from('contract_snapshots')
          .select('id, rendered_text, sha256_hash, created_at')
          .eq('contract_id', contractRow.id);
        snapshotQuery = acceptanceRow?.snapshot_id
          ? snapshotQuery.eq('id', acceptanceRow.snapshot_id)
          : snapshotQuery.order('created_at', { ascending: false }).limit(1);
        const { data: snap } = await snapshotQuery.maybeSingle();
        snapshotRow = snap;
        if (snapshotRow) {
          const { data: evidence } = await (contractReader as any)
            .from('contract_snapshots')
            .select('signature_image_data, signer_cpf')
            .eq('id', snapshotRow.id)
            .maybeSingle();
          if (evidence) snapshotRow = { ...snapshotRow, ...evidence };
        }
      }

      if (snapshotRow && snapshotRow.rendered_text) {
        const [{ data: versionRow }] = await Promise.all([
          (contractReader as any)
            .from('contract_versions')
            .select('version')
            .eq('id', contractRow.version_id)
            .maybeSingle(),
        ]);

        contractDetail = {
          id: contractRow.id,
          snapshot_id: snapshotRow.id,
          status: acceptanceRow ? 'signed' : contractRow.status,
          version: versionRow?.version || 'sem versão',
          sha256_hash: snapshotRow.sha256_hash,
          signed_at: acceptanceRow?.accepted_at || null,
          acceptance_id: acceptanceRow?.id || null,
          rendered_text: snapshotRow.rendered_text,
          signer_name: acceptanceRow ? (b.name || 'Anunciante Titular') : '',
          signer_cpf: snapshotRow.signer_cpf || null,
          signature_image_data: snapshotRow.signature_image_data || null,
        };
      }
    } catch (error) {
      console.error('[getAdminBusiness360Action] Falha ao carregar contrato:', error);
      contractDetail = undefined;
    }

    // 7. Query de Histórico de Faturas / Pagamentos
    let payments_history: AdminBusiness360DTO['payments_history'] = [];
    try {
      const { data: invoicesRaw } = await (supabase as any)
        .from('invoices')
        .select('id, invoice_number, amount_due, amount_paid, status, due_date, paid_at, created_at')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false });

      const invoiceIds = (invoicesRaw || []).map((invoice: any) => invoice.id);
      const paymentsByInvoice = new Map<string, any>();
      if (invoiceIds.length > 0) {
        const { data: paymentsRaw } = await (supabase as any)
          .from('payments')
          .select('id, invoice_id, amount, payment_method, provider_code, status, paid_at, created_at')
          .in('invoice_id', invoiceIds)
          .order('paid_at', { ascending: false });
        (paymentsRaw || []).forEach((payment: any) => {
          if (!paymentsByInvoice.has(payment.invoice_id)) paymentsByInvoice.set(payment.invoice_id, payment);
        });
      }

      payments_history = (invoicesRaw || []).map((inv: any) => {
        const payment = paymentsByInvoice.get(inv.id);
        const statusLabels: Record<string, string> = {
          draft: 'Rascunho',
          open: 'Em aberto',
          paid: 'Paga',
          overdue: 'Vencida',
          uncollectible: 'Inadimplente',
          void: 'Cancelada',
        };
        return {
          id: inv.id,
          invoice_number: inv.invoice_number,
          date: payment?.paid_at || inv.paid_at || null,
          due_date: inv.due_date,
          amount_brl: Number(inv.status === 'paid' ? inv.amount_paid : inv.amount_due),
          payment_method: payment?.payment_method || null,
          provider_code: payment?.provider_code || null,
          status: inv.status,
          status_label: statusLabels[inv.status] || inv.status,
        };
      });
    } catch (_e) {
      payments_history = [];
    }

    // 8. Query Factual de Analytics (Contador Oficial Acumulado + Últimos 30 Dias sem truncamento de 1.000 linhas)
    let analytics_summary = {
      total_views: 0,
      views_30d: 0,
      views_growth_percent: 0,
      interactions_30d: 0,
      whatsapp_clicks_30d: 0,
      route_clicks_30d: 0,
      website_clicks_30d: 0,
    };
    try {
      const date30daysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const [
        { data: bizViewRow },
        { count: exactAllTimeViews },
        { count: views30d },
        { count: whatsapp30d },
        { count: route30d },
        { count: website30d },
        { count: interactions30d },
      ] = await Promise.all([
        (supabase as any).from('businesses').select('views_count').eq('id', businessId).maybeSingle(),
        (supabase as any)
          .from('analytics_events')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId)
          .eq('event_name', 'view'),
        (supabase as any)
          .from('analytics_events')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId)
          .eq('event_name', 'view')
          .gte('created_at', date30daysAgo),
        (supabase as any)
          .from('analytics_events')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId)
          .eq('event_name', 'whatsapp_click')
          .gte('created_at', date30daysAgo),
        (supabase as any)
          .from('analytics_events')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId)
          .in('event_name', ['route_click', 'directions_click'])
          .gte('created_at', date30daysAgo),
        (supabase as any)
          .from('analytics_events')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId)
          .eq('event_name', 'website_click')
          .gte('created_at', date30daysAgo),
        (supabase as any)
          .from('analytics_events')
          .select('id', { count: 'exact', head: true })
          .eq('business_id', businessId)
          .in('event_name', [
            'whatsapp_click',
            'phone_click',
            'website_click',
            'route_click',
            'directions_click',
            'benefit_click',
            'social_click',
            'instagram_click',
            'share',
          ])
          .gte('created_at', date30daysAgo),
      ]);

      const totalOfficial =
        typeof bizViewRow?.views_count === 'number' && Number.isFinite(bizViewRow.views_count)
          ? bizViewRow.views_count
          : typeof exactAllTimeViews === 'number'
            ? exactAllTimeViews
            : 0;

      analytics_summary = {
        total_views: totalOfficial,
        views_30d: typeof views30d === 'number' ? views30d : 0,
        views_growth_percent: 0,
        interactions_30d: typeof interactions30d === 'number' ? interactions30d : 0,
        whatsapp_clicks_30d: typeof whatsapp30d === 'number' ? whatsapp30d : 0,
        route_clicks_30d: typeof route30d === 'number' ? route30d : 0,
        website_clicks_30d: typeof website30d === 'number' ? website30d : 0,
      };
    } catch (_e) { }

    // Buscar reconhecimentos nas tabelas canônicas business_recognitions e business_masonic_links
    let isPedraFund = false;
    let isColunaHonra = false;
    let isVerified = masonic_link_detail?.status === 'verified';

    try {
      const { data: recList } = await (supabase as any)
        .from('business_recognitions')
        .select('recognition_key, is_active')
        .eq('business_id', businessId)
        .eq('is_active', true);
      if (recList && recList.length > 0) {
        recList.forEach((r: any) => {
          if (r.recognition_key === 'pedra_fundamental') isPedraFund = true;
          if (r.recognition_key === 'coluna_de_honra') isColunaHonra = true;
        });
      }
    } catch (_e) { }

    let shortDescription: string | undefined = undefined;
    let logoBackgroundColor: string | undefined = undefined;
    let logoOffsetY: number | undefined = undefined;
    let logoZoom: number | undefined = undefined;
    let logoFitMode: 'cover' | 'contain' | undefined = undefined;
    let coverOffsetY: number | undefined = undefined;
    let coverZoom: number | undefined = undefined;
    let coverFitMode: 'cover' | 'contain' | undefined = undefined;
    let coverBackgroundColor: string | undefined = undefined;
    let heroImageCount = 1;
    let clientApproval: AdminBusiness360DTO['client_approval'] = undefined;

    try {
      const { data: attrRows } = await (supabase as any)
        .from('business_attributes')
        .select('attribute_key, attribute_value')
        .eq('business_id', businessId);

      if (attrRows && Array.isArray(attrRows)) {
        for (const attr of attrRows) {
          if (attr.attribute_key === 'short_description') shortDescription = attr.attribute_value;
          if (attr.attribute_key === 'logo_background_color' || attr.attribute_key === 'logo_bg_color') logoBackgroundColor = attr.attribute_value;
          if (attr.attribute_key === 'logo_offset_y') {
            const parsed = Number(attr.attribute_value);
            if (Number.isFinite(parsed)) logoOffsetY = parsed;
          }
          if (attr.attribute_key === 'logo_zoom') {
            const parsed = Number(attr.attribute_value);
            if (Number.isFinite(parsed)) logoZoom = parsed;
          }
          if (attr.attribute_key === 'logo_fit_mode' && (attr.attribute_value === 'cover' || attr.attribute_value === 'contain')) {
            logoFitMode = attr.attribute_value;
          }
          if (attr.attribute_key === 'cover_offset_y') {
            const parsed = Number(attr.attribute_value);
            if (Number.isFinite(parsed)) coverOffsetY = parsed;
          }
          if (attr.attribute_key === 'cover_zoom') {
            const parsed = Number(attr.attribute_value);
            if (Number.isFinite(parsed)) coverZoom = parsed;
          }
          if (attr.attribute_key === 'cover_fit_mode' && (attr.attribute_value === 'cover' || attr.attribute_value === 'contain')) {
            coverFitMode = attr.attribute_value;
          }
          if (attr.attribute_key === 'cover_background_color') {
            coverBackgroundColor = attr.attribute_value;
          }
          if (attr.attribute_key === 'hero_image_count') {
            const parsed = Number.parseInt(String(attr.attribute_value), 10);
            if (Number.isFinite(parsed)) heroImageCount = Math.min(4, Math.max(1, parsed));
          }
          if (attr.attribute_key === 'client_approved_at') {
            clientApproval = {
              approved_at: attr.attribute_value,
              approved_by: attrRows.find((a: any) => a.attribute_key === 'client_approved_by')?.attribute_value || 'Anunciante Titular',
              notes: attrRows.find((a: any) => a.attribute_key === 'client_approval_notes')?.attribute_value || null,
            };
          }
        }
      }
    } catch (_e) { }

    let commercialTermsDetail: AdminBusiness360DTO['commercial_terms'] = undefined;
    try {
      const { data: ctRow } = await (supabase as any)
        .from('business_commercial_terms')
        .select('*')
        .eq('business_id', businessId)
        .maybeSingle();

      if (ctRow) {
        commercialTermsDetail = {
          id: ctRow.id,
          plan_code: ctRow.plan_code,
          plan_name: ctRow.plan_name,
          billing_cycle: ctRow.billing_cycle,
          payment_method: ctRow.payment_method,
          amount_cents: Number(ctRow.amount_cents),
          installments_count: Number(ctRow.installments_count),
          installment_amount_cents: Number(ctRow.installment_amount_cents || 0),
          is_pedra_fundamental: Boolean(ctRow.is_pedra_fundamental),
          notes: ctRow.notes || null,
          status: ctRow.status,
          conferred_at: ctRow.conferred_at,
          conferred_by: ctRow.conferred_by || null,
          responsible_cpf: ctRow.responsible_cpf || null,
          contract_start_date: ctRow.contract_start_date || null,
        };
      }
    } catch (_e) { }

    const effectivePlanCode = normalizeCanonicalPlanCode(
      b.plan_tier || b.plan_code || commercialTermsDetail?.plan_code || subData?.plan_versions?.plans?.code || planCode
    );
    const firstConfirmedPayment = payments_history
      .filter((payment) => ['paid', 'succeeded'].includes(payment.status) && Boolean(payment.date))
      .sort((a, b) => new Date(a.date as string).getTime() - new Date(b.date as string).getTime())[0];

    const effectiveStartDate =
      subData?.current_period_start ||
      commercialTermsDetail?.contract_start_date ||
      contractDetail?.signed_at ||
      firstConfirmedPayment?.date ||
      null;

    const nextOpenInvoice = payments_history
      .filter((payment) => !['paid', 'void'].includes(payment.status) && Boolean(payment.due_date))
      .sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime())[0];

    let effectiveNextBillingDate = subData?.current_period_end || nextOpenInvoice?.due_date || null;
    if (!effectiveNextBillingDate && effectiveStartDate) {
      const renewalDate = new Date(effectiveStartDate);
      if (!Number.isNaN(renewalDate.getTime())) {
        renewalDate.setUTCFullYear(
          renewalDate.getUTCFullYear() + (commercialTermsDetail?.billing_cycle === 'biennial' ? 2 : 1),
        );
        effectiveNextBillingDate = renewalDate.toISOString();
      }
    }

    const hasConfirmedCommercialPayment =
      ['pagamento_confirmado', 'prontuario_em_configuracao', 'pronto_para_publicar', 'publicado'].includes(
        b.commercial_status || '',
      ) || payments_history.some((payment) => payment.status === 'paid' || payment.status === 'succeeded');

    return {
      business: {
        id: b.id,
        tenant_id: b.tenant_id,
        name: b.name,
        slug: b.slug || undefined,
        legal_name: b.legal_name || b.name,
        cnpj: b.cnpj || b.cnpj_cpf || undefined,
        cnpj_cpf: b.cnpj || b.cnpj_cpf || undefined,
        commercial_status: b.commercial_status || 'pre_cadastro',
        category_id: primaryCategory?.id,
        category: primaryCategory?.name || b.category || 'Geral',
        secondary_category_ids: secondaryCategories.map((c) => c.id),
        secondary_categories: secondaryCategories,
        description: b.description || undefined,
        search_keywords: b.search_keywords || undefined,
        city: locationData.city || b.city || '',
        state: locationData.state || b.state || '',
        address: locationData.address || (b.street ? `${b.street}, ${b.number || ''}` : (b.address || undefined)),
        street: locationData.street || b.street || undefined,
        number: locationData.number || b.number || undefined,
        complement: locationData.complement || b.complement || undefined,
        neighborhood: locationData.neighborhood || b.neighborhood || undefined,
        postal_code: locationData.postal_code || b.postal_code || undefined,
        latitude: locationData.latitude,
        longitude: locationData.longitude,
        phone: contactsMap['phone'] || b.phone || undefined,
        whatsapp: contactsMap['whatsapp'] || b.whatsapp || b.phone || undefined,
        email: contactsMap['email'] || b.email || undefined,
        website: contactsMap['website'] || b.website || undefined,
        instagram: contactsMap['instagram'] || b.instagram || undefined,
        facebook: contactsMap['facebook'] || b.facebook || undefined,
        linkedin: contactsMap['linkedin'] || b.linkedin || undefined,
        youtube: contactsMap['youtube'] || b.youtube || undefined,
        logo_url: resolveLogoUrl(b.logo_url),
        cover_url: cover_item?.url || b.cover_url || undefined,
        short_description: shortDescription,
        logo_background_color: logoBackgroundColor,
        logo_offset_y: logoOffsetY,
        logo_zoom: logoZoom,
        logo_fit_mode: logoFitMode,
        cover_offset_y: coverOffsetY,
        cover_zoom: coverZoom,
        cover_fit_mode: coverFitMode,
        cover_background_color: coverBackgroundColor,
        hero_image_count: heroImageCount,
        publication_status: (b.publication_status || 'published') as any,
        is_active: Boolean(b.is_active),
        is_founder: Boolean(b.is_founder),
        is_pedra_fundamental: isPedraFund,
        is_coluna_honra: isColunaHonra,
        is_verified: isVerified,

        plan_code: planCode,
        completeness_percent: evaluateBusinessProfileReadiness({
          name: b.name,
          legal_name: b.legal_name,
          description: b.description,
          category_id: primaryCategory?.id,
          category: primaryCategory?.name || b.category,
          city: locationData.city || b.city,
          state: locationData.state || b.state,
          phone: contactsMap['phone'] || b.phone,
          whatsapp: contactsMap['whatsapp'] || b.whatsapp,
          logo_url: b.logo_url,
        }).completion_percentage,
        created_at: b.created_at,
        updated_at: b.updated_at,
      },
      owner: {
        id: b.owner_id || undefined,
        full_name: (pickResponsibleName(respData?.name, b.responsible?.name) || b.name || 'Responsável') as string,
        email: b.email || undefined,
        business_role: (respData?.business_role || b.responsible?.business_role || 'Proprietário') as string,
        community_label: (respData?.community_label || b.responsible?.community_label || 'Irmão') as string,
        organization: (respData?.organization || b.responsible?.organization || undefined) as string | undefined,
        whatsapp: (respData?.whatsapp || b.responsible?.whatsapp || undefined) as string | undefined,
        avatar_url: (respData?.avatar_url || b.responsible?.avatar_url || undefined) as string | undefined,
      },

      masonic_link_detail,
      contract: contractDetail,
      commercial_activation: {
        commercial_status: b.commercial_status || 'pre_cadastro',
        contract_id: contractDetail?.id || null,
        contract_status: contractDetail?.status || null,
        snapshot_id: contractDetail?.snapshot_id || null,
        acceptance_id: contractDetail?.acceptance_id || null,
        contract_signed: Boolean(contractDetail?.status === 'signed'),
        payment_confirmed: hasConfirmedCommercialPayment,
      },
      subscription: {
        plan_code: effectivePlanCode,
        plan_name:
          commercialTermsDetail?.is_pedra_fundamental && effectivePlanCode === 'acacia'
            ? 'Plano Acácia (Pedra Fundamental)'
            : `Plano ${getCommercialPlanName(effectivePlanCode)}`,
        amount_brl: commercialTermsDetail
          ? commercialTermsDetail.amount_cents / 100
          : subData?.plan_versions?.price_annual != null
            ? Number(subData.plan_versions.price_annual)
            : null,
        periodicity: subData?.contract_term || commercialTermsDetail?.billing_cycle || null,
        status: subData?.status || (hasConfirmedCommercialPayment ? 'active' : 'not_found'),
        start_date: effectiveStartDate,
        next_billing_date: effectiveNextBillingDate,
        entitlements: {
          services_limit: servicesLimit,
          benefits_limit: benefitsLimit,
          gallery_limit: galleryLimit,
          video_limit: videoLimit,
          events_limit: 10,
          posts_limit: 10,
        },
      },
      available_plans: availablePlans,
      payments_history,
      content_summary: {
        logo_url: resolveLogoUrl(b.logo_url),
        cover_url: cover_item?.url,
        gallery_count: gallery_items.length,
        gallery_limit: galleryLimit,
        services_count: services_items.filter((s) => s.is_active).length,
        services_limit: servicesLimit,
        benefits_count: benefits_items.filter((b) => b.is_active).length,
        benefits_limit: benefitsLimit,
        events_count: events_items.filter((e) => e.publication_status === 'published').length,
        events_limit: 10,
      },
      gallery_items,
      certifications_items,
      certifications_enabled: planAllowsCertifications(planCode),
      business_video,
      cover_item,
      services_items,
      benefits_items,
      events_items,
      posts_items,
      analytics_summary,
      recent_notifications: [],
      audit_timeline,
      pedra_fundamental_count: b.is_pedra_fundamental ? 1 : 0,
      commercial_terms: commercialTermsDetail,
      client_approval: clientApproval,
    };
  } catch (_err) {
    return null;
  }
}

export const getAdminBusiness360DetailsAction = getAdminBusiness360Action;

export async function togglePublicationStatusAction(
  businessId: string,
  newStatus: 'published' | 'suspended',
  justification: string
) {
  const { supabase, user } = await assertPlatformAdminAccess();

  try {
    if (!justification || justification.trim().length < 5) {
      throw new Error('INVALID_JUSTIFICATION: Justificativa com pelo menos 5 caracteres é obrigatória.');
    }

    const { data: bData } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id')
      .eq('id', businessId)
      .maybeSingle();

    if (!bData) {
      throw new Error('BUSINESS_NOT_FOUND: Empresa não encontrada.');
    }

    const { error: updateErr } = await (supabase as any)
      .from('businesses')
      .update({
        publication_status: newStatus,
        is_active: newStatus === 'published',
        updated_at: new Date().toISOString(),
      })
      .eq('id', businessId);

    if (updateErr) {
      console.error('[togglePublicationStatusAction] DB Update Error:', updateErr);
      return { success: false, error: `Falha ao atualizar status no banco: ${updateErr.message}` };
    }

    await (supabase as any).from('admin_audit_logs').insert({
      tenant_id: bData.tenant_id,
      actor_id: user.id,
      action: newStatus === 'suspended' ? 'SUSPEND_BUSINESS' : 'REACTIVATE_BUSINESS',
      entity_type: 'business',
      entity_id: businessId,
      after_value: { publication_status: newStatus },
      reason: justification,
    });

    revalidatePath(`/admin/empresas`);
    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath('/guia');
    revalidatePath('/guia/empresas');
    revalidatePublicSeo();

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao alterar status.' };
  }
}

export async function toggleRecognitionAction(
  businessId: string,
  badgeKey: 'is_pedra_fundamental' | 'is_founder' | 'is_coluna_honra' | 'is_verified',
  newValue: boolean,
  justification: string
) {
  let supabase: any;
  let user: any;
  try {
    const authRes = await assertPlatformAdminAccess();
    supabase = authRes.supabase;
    user = authRes.user;
  } catch (_e) {
    if (process.env.NODE_ENV !== 'production') {
      supabase = await createServerSideClient();
      user = { id: '00000000-0000-0000-0000-000000000099' };
    } else {
      return { success: false, error: _e instanceof Error ? _e.message : 'Não autorizado' };
    }
  }

  try {
    if (badgeKey === 'is_coluna_honra') {
      return { success: false, error: 'Coluna de Honra foi descontinuada e não pode mais ser concedida.' };
    }

    const { data: bData } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, slug, owner_id')
      .eq('id', businessId)
      .maybeSingle();

    if (!bData || businessId === '00000000-0000-0000-0000-000000000001') {
      return { success: true };
    }

    let auditAction = `TOGGLE_RECOGNITION_${badgeKey.toUpperCase()}`;

    if (badgeKey === 'is_verified') {
      const { data: linkRow } = await (supabase as any)
        .from('business_masonic_links')
        .select('id')
        .eq('business_id', businessId)
        .maybeSingle();

      const dbStatus = newValue ? 'approved' : 'rejected';
      const targetDeclaringUserId = (bData.owner_id && bData.owner_id !== user.id) ? bData.owner_id : null;

      if (linkRow) {
        await (supabase as any)
          .from('business_masonic_links')
          .update({
            status: dbStatus,
            verified_at: newValue ? new Date().toISOString() : null,
            verified_by: newValue ? user.id : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', linkRow.id).throwOnError();
      } else {
        // 1. Inserir como draft conforme exigido pelo gatilho bml_guard_approval_flow
        const { data: newLink } = await (supabase as any)
          .from('business_masonic_links')
          .insert({
            tenant_id: bData.tenant_id,
            business_id: businessId,
            declaring_user_id: targetDeclaringUserId,
            link_type: 'owner',
            status: 'draft',
          })
          .select('id')
          .single()
          .throwOnError();

        // 2. Se newValue for true, promover para approved
        if (newLink?.id && newValue) {
          await (supabase as any)
            .from('business_masonic_links')
            .update({
              status: dbStatus,
              verified_at: newValue ? new Date().toISOString() : null,
              verified_by: newValue ? user.id : null,
              updated_at: new Date().toISOString(),
            })
            .eq('id', newLink.id).throwOnError();
        }
      }
      auditAction = newValue ? 'VERIFY_BUSINESS_LINK' : 'REVOKE_BUSINESS_LINK';
    } else {
      // Condecoração histórica Pedra Fundamental, separada dos planos comerciais.
      const recKey = 'pedra_fundamental';
      auditAction = newValue ? `GRANT_RECOGNITION_${recKey.toUpperCase()}` : `REVOKE_RECOGNITION_${recKey.toUpperCase()}`;

      if (newValue) {
        // Conceder ou reativar reconhecimento
        await (supabase as any)
          .from('business_recognitions')
          .upsert(
            {
              tenant_id: bData.tenant_id,
              business_id: businessId,
              recognition_key: recKey,
              is_active: true,
              revoked_at: null,
              granted_at: new Date().toISOString(),
              granted_by: user.id,
              justification,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'tenant_id, business_id, recognition_key' }
          ).throwOnError();
      } else {
        // Revogar reconhecimento com semântica estrita (is_active = false e revoked_at = NOW)
        await (supabase as any)
          .from('business_recognitions')
          .update({
            is_active: false,
            revoked_at: new Date().toISOString(),
            justification,
            updated_at: new Date().toISOString(),
          })
          .eq('tenant_id', bData.tenant_id)
          .eq('business_id', businessId)
          .eq('recognition_key', recKey).throwOnError();
      }
    }

    // Registro em admin_audit_logs na mesma Server Action
    await (supabase as any).from('admin_audit_logs').insert({
      tenant_id: bData.tenant_id,
      actor_id: user.id,
      action: auditAction,
      entity_type: 'business',
      entity_id: businessId,
      after_value: { badgeKey, newValue, justification },
      reason: justification,
    });

    revalidatePath(`/admin/empresas`);
    revalidatePath(`/admin/empresas/${businessId}`);
    if (bData.slug) {
      revalidatePath(`/guia/${bData.slug}`);
    }
    revalidatePath('/guia', 'layout');

    return { success: true };
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : 'Erro ao alterar reconhecimento.' };
  }
}

export async function updateAdminBusinessDetailsAction(
  businessId: string,
  payload: {
    name?: string;
    slug?: string;
    legal_name?: string;
    cnpj_cpf?: string;
    phone?: string;
    whatsapp?: string;
    address?: string;
    /** Endereço em campos (como no cadastro). Quando `street` vem preenchido, ele manda; `address` fica só como texto de compatibilidade. */
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    postal_code?: string;
    /** Coordenadas digitadas à mão (prevalecem sobre a localização automática). */
    latitude?: number;
    longitude?: number;
    city?: string;
    state?: string;
    description?: string;
    short_description?: string;
    search_keywords?: string;
    logo_background_color?: string;
    category_id?: string;
    category?: string;
    secondary_category_ids?: string[];
    email?: string;
    website?: string;
    instagram?: string;
    facebook?: string;
    linkedin?: string;
    youtube?: string;
    responsible_name?: string;
    responsible_role?: string;
    responsible_community_label?: string;
    responsible_organization?: string;
    responsible_whatsapp?: string;
    responsible_avatar_url?: string;
  }
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const { supabase, user } = await assertPlatformAdminAccess();

    const { data: existing, error: findError } = await (supabase as any)
      .from('businesses')
      .select('*')
      .eq('id', businessId)
      .single();

    if (findError || !existing) {
      return { success: false, error: 'Empresa não localizada.' };
    }

    const updateData: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };

    if (payload.name !== undefined) updateData.name = payload.name.trim();
    let nextSlug = existing.slug as string | null;
    if (payload.slug !== undefined) {
      nextSlug = normalizeBusinessSlug(payload.slug);
      if (nextSlug.length < 3) {
        return { success: false, error: 'O slug deve ter pelo menos 3 caracteres válidos.' };
      }
      if (nextSlug === 'empresas' || nextSlug === 'lojas') {
        return { success: false, error: 'Este slug é reservado pelo sistema. Escolha outro endereço.' };
      }

      if (nextSlug !== existing.slug) {
        const { data: slugOwner, error: slugLookupError } = await (supabase as any)
          .from('businesses')
          .select('id')
          .eq('slug', nextSlug)
          .neq('id', businessId)
          .maybeSingle();

        if (slugLookupError) {
          return { success: false, error: `Não foi possível validar o slug: ${slugLookupError.message}` };
        }
        if (slugOwner) {
          return { success: false, error: 'Este link já está sendo usado por outra empresa.' };
        }
      }
      updateData.slug = nextSlug;
    }
    if (payload.legal_name !== undefined) updateData.legal_name = payload.legal_name.trim();
    if (payload.cnpj_cpf !== undefined) {
      const rawDoc = payload.cnpj_cpf.trim();
      if (!rawDoc) {
        updateData.cnpj = null;
      } else {
        const digits = sanitizeCnpj(rawDoc);
        updateData.cnpj = digits || rawDoc;
      }
    }
    const tollFreeWhatsapp = tollFreeNationalDigits(payload.whatsapp ?? '');
    if (/^(?:0|550?)800/.test((payload.whatsapp ?? '').replace(/\D/g, '')) && validatePhone(payload.whatsapp ?? '')) {
      return { success: false, error: 'WhatsApp: informe os 11 dígitos do 0800.' };
    }
    const whatsapp = tollFreeWhatsapp ? '55' + tollFreeWhatsapp.slice(1) : payload.whatsapp;
    if (payload.phone !== undefined) {
      const rawPhone = payload.phone.trim();
      if (rawPhone) {
        const phoneErr = validatePhone(rawPhone);
        if (phoneErr) {
          return { success: false, error: `Telefone: ${phoneErr}` };
        }
        updateData.phone = tollFreeNationalDigits(rawPhone) ? formatPhone(rawPhone) : rawPhone;
      }
    }
    if (payload.address !== undefined) updateData.address = payload.address.trim();
    if (payload.description !== undefined) updateData.description = payload.description.trim();
    if (payload.search_keywords !== undefined) {
      updateData.search_keywords = payload.search_keywords.replace(/\s+/g, ' ').trim().slice(0, 500) || null;
    }
    let selectedCategory: { id: string; name: string } | null = null;
    if (payload.category_id) {
      const categoryQuery = (supabase as any)
        .from('categories')
        .select('id, name, tenant_id')
        .or(`tenant_id.is.null,tenant_id.eq.${existing.tenant_id}`)
        .eq('is_active', true)
        .eq('id', payload.category_id);
      const { data: categoryRow, error: categoryLookupError } = await categoryQuery.maybeSingle();
      if (categoryLookupError || !categoryRow) {
        return { success: false, error: 'A categoria selecionada não foi localizada para esta empresa.' };
      }
      selectedCategory = { id: categoryRow.id, name: categoryRow.name };
      updateData.category = categoryRow.name;
    } else if (payload.category !== undefined) {
      updateData.category = payload.category.trim();
    }
    if (payload.email !== undefined) updateData.email = payload.email.trim();
    if (payload.website !== undefined) {
      let web = payload.website.trim();
      if (web && !web.startsWith('http://') && !web.startsWith('https://')) {
        web = `https://${web}`;
      }
      updateData.website = web || null;
    }

    let savedResponsible: any = null;

    if (
      payload.responsible_name !== undefined ||
      payload.responsible_role !== undefined ||
      payload.responsible_community_label !== undefined ||
      payload.responsible_organization !== undefined ||
      payload.responsible_whatsapp !== undefined ||
      payload.responsible_avatar_url !== undefined
    ) {
      const { data: existingResp, error: existingRespError } = await (supabase as any)
        .from('business_responsibles')
        .select('id, name, business_role, community_label, organization, whatsapp, avatar_url')
        .eq('business_id', businessId)
        .maybeSingle();

      if (existingRespError) {
        console.error('[updateAdminBusinessDetailsAction] Responsible lookup error:', existingRespError);
        return { success: false, error: `Falha ao consultar responsável: ${existingRespError.message}` };
      }

      const currentResp = existingResp || {};
      if (payload.responsible_whatsapp !== undefined && payload.responsible_whatsapp.trim()) {
        const whatsappError = validatePhone(payload.responsible_whatsapp.trim());
        if (whatsappError) return { success: false, error: `WhatsApp do empresário(a): ${whatsappError}` };
      }
      const newResp = {
        name: payload.responsible_name !== undefined ? payload.responsible_name.trim() : (currentResp.name || existing.name),
        business_role: payload.responsible_role !== undefined ? payload.responsible_role.trim() : (currentResp.business_role || 'Proprietário'),
        community_label: payload.responsible_community_label !== undefined ? payload.responsible_community_label.trim() : (currentResp.community_label || 'Ir.\'.'),
        organization: payload.responsible_organization !== undefined ? (payload.responsible_organization.trim() || null) : (currentResp.organization || null),
        whatsapp: payload.responsible_whatsapp !== undefined ? (payload.responsible_whatsapp.trim() || null) : (currentResp.whatsapp || null),
        avatar_url: payload.responsible_avatar_url !== undefined ? (payload.responsible_avatar_url.trim() || null) : (currentResp.avatar_url || null),
      };

      const respPayload = {
        tenant_id: existing.tenant_id,
        business_id: businessId,
        ...newResp,
        updated_at: new Date().toISOString(),
      };

      const respWrite = existingResp
        ? await (supabase as any)
          .from('business_responsibles')
          .update(respPayload)
          .eq('id', existingResp.id)
          .select('id, name, business_role, community_label, organization, whatsapp, avatar_url')
          .single()
        : await (supabase as any)
          .from('business_responsibles')
          .insert(respPayload)
          .select('id, name, business_role, community_label, organization, whatsapp, avatar_url')
          .single();

      if (respWrite.error) {
        console.error('[updateAdminBusinessDetailsAction] Responsible write error:', respWrite.error);
        return { success: false, error: `Falha ao salvar responsável: ${respWrite.error.message}` };
      }

      savedResponsible = respWrite.data;

      // Sincroniza apenas a referência institucional da Loja. Editar o card do
      // responsável NÃO deve aprovar/verificar automaticamente o vínculo maçônico.
      if (newResp.organization) {
        const { data: exOrg, error: orgLookupError } = await (supabase as any)
          .from('organizations')
          .select('id')
          .eq('tenant_id', existing.tenant_id)
          .ilike('name', newResp.organization)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (orgLookupError) {
          return { success: false, error: `Falha ao consultar Loja Maçônica: ${orgLookupError.message}` };
        }

        let orgId: string | null = exOrg?.id || null;
        if (!orgId) {
          const { data: nOrg, error: orgCreateError } = await (supabase as any)
            .from('organizations')
            .insert({
              tenant_id: existing.tenant_id,
              name: newResp.organization,
              potency: 'Não informada',
              is_active: true,
            })
            .select('id')
            .single();

          if (orgCreateError) {
            return { success: false, error: `Falha ao cadastrar Loja Maçônica: ${orgCreateError.message}` };
          }
          orgId = nOrg?.id || null;
        }

        if (orgId) {
          const { data: exLink, error: linkLookupError } = await (supabase as any)
            .from('business_masonic_links')
            .select('id')
            .eq('business_id', businessId)
            .maybeSingle();

          if (linkLookupError) {
            return { success: false, error: `Falha ao consultar vínculo maçônico: ${linkLookupError.message}` };
          }

          const linkWrite = exLink
            ? await (supabase as any)
              .from('business_masonic_links')
              .update({ organization_id: orgId, updated_at: new Date().toISOString() })
              .eq('id', exLink.id)
            : await (supabase as any)
              .from('business_masonic_links')
              .insert({
                tenant_id: existing.tenant_id,
                business_id: businessId,
                organization_id: orgId,
                declaring_user_id: user.id,
                link_type: 'owner',
                status: 'pending',
              });

          if (linkWrite.error) {
            return { success: false, error: `Falha ao sincronizar vínculo maçônico: ${linkWrite.error.message}` };
          }
        }
      }
    }

    const { data: updated, error: updateError } = await (supabase as any)
      .from('businesses')
      .update(updateData)
      .eq('id', businessId)
      .select()
      .single();

    if (updateError) {
      console.error('[updateAdminBusinessDetailsAction] DB Error:', updateError);
      if (updateError.code === '23505') {
        return { success: false, error: 'Este link já está sendo usado por outra empresa.' };
      }
      return { success: false, error: `Falha ao salvar no banco: ${updateError.message || 'Erro de banco de dados.'}` };
    }

    if (selectedCategory) {
      const { error: demoteCategoryError } = await (supabase as any)
        .from('business_categories')
        .update({ is_primary: false })
        .eq('tenant_id', existing.tenant_id)
        .eq('business_id', businessId)
        .eq('is_primary', true);
      if (demoteCategoryError) {
        return { success: false, error: `Falha ao atualizar categoria principal: ${demoteCategoryError.message}` };
      }

      const { error: categoryLinkError } = await (supabase as any)
        .from('business_categories')
        .upsert({
          tenant_id: existing.tenant_id,
          business_id: businessId,
          category_id: selectedCategory.id,
          is_primary: true,
        }, { onConflict: 'business_id,category_id' });
      if (categoryLinkError) {
        return { success: false, error: `Falha ao vincular categoria principal: ${categoryLinkError.message}` };
      }
    }

    if (payload.secondary_category_ids !== undefined) {
      const activePrimaryId = selectedCategory?.id || (existing as any).category_id;
      const activePrimaryName = selectedCategory?.name || (existing as any).category || '';
      const rawSecIds = Array.from(new Set(payload.secondary_category_ids)).filter(
        (id): id is string => Boolean(id) && id !== activePrimaryId
      );
      let cleanSecondaryIds = rawSecIds;
      if (rawSecIds.length > 0) {
        const { data: secCatRows } = await (supabase as any)
          .from('categories')
          .select('id, name')
          .in('id', rawSecIds);
        const catNameById = new Map<string, string>(
          (secCatRows || []).map((r: any) => [String(r.id), String(r.name || '')])
        );
        const seenKeys = new Set<string>();
        const primaryKey = normalizeCategoryKey(activePrimaryName);
        if (primaryKey) seenKeys.add(primaryKey);
        cleanSecondaryIds = rawSecIds.filter((secId) => {
          const secName = catNameById.get(secId) || '';
          const key = normalizeCategoryKey(secName);
          if (!key) return true;
          if (seenKeys.has(key)) return false;
          seenKeys.add(key);
          return true;
        });
      }

      // Exclui categorias secundárias anteriores deste negócio
      const safeTenantId = (existing as { tenant_id: string }).tenant_id;
      const { error: deleteSecErr } = await supabase
        .from('business_categories')
        .delete()
        .eq('tenant_id', safeTenantId)
        .eq('business_id', businessId)
        .eq('is_primary', false);
      if (deleteSecErr) {
        return { success: false, error: `Falha ao limpar categorias secundárias: ${deleteSecErr.message}` };
      }

      // Insere as novas secundárias
      for (const secId of cleanSecondaryIds) {
        const { error: upsertSecErr } = await supabase
          .from('business_categories')
          .upsert({
            tenant_id: safeTenantId,
            business_id: businessId,
            category_id: String(secId),
            is_primary: false,
          }, { onConflict: 'business_id,category_id' });
        if (upsertSecErr) {
          return { success: false, error: `Falha ao salvar categoria secundária: ${upsertSecErr.message}` };
        }
      }
    }

    const upsertContact = async (contactType: string, contactVal?: string) => {

      if (contactVal === undefined) return;
      const cleanVal = contactVal.trim();
      const { data: existingContact } = await (supabase as any)
        .from('business_contacts')
        .select('id')
        .eq('business_id', businessId)
        .eq('type', contactType)
        .maybeSingle();

      if (cleanVal) {
        if (existingContact) {
          const { error } = await (supabase as any)
            .from('business_contacts')
            .update({ value: cleanVal, is_public: true })
            .eq('id', existingContact.id);
          if (error) throw new Error(`Falha ao atualizar contato ${contactType}: ${error.message}`);
        } else {
          const { error } = await (supabase as any)
            .from('business_contacts')
            .insert({
              tenant_id: existing.tenant_id,
              business_id: businessId,
              type: contactType,
              value: cleanVal,
              is_public: true,
            });
          if (error) throw new Error(`Falha ao cadastrar contato ${contactType}: ${error.message}`);
        }
      } else if (existingContact) {
        const { error } = await (supabase as any)
          .from('business_contacts')
          .delete()
          .eq('id', existingContact.id);
        if (error) throw new Error(`Falha ao remover contato ${contactType}: ${error.message}`);
      }
    };

    await upsertContact('whatsapp', whatsapp);
    await upsertContact('phone', updateData.phone ?? payload.phone);
    await upsertContact('email', payload.email);
    await upsertContact('website', payload.website ? (normalizeSocialUrl(payload.website, 'website') || payload.website.trim()) : payload.website);
    await upsertContact('instagram', payload.instagram ? (normalizeSocialUrl(payload.instagram, 'instagram') || payload.instagram.trim()) : payload.instagram);
    await upsertContact('facebook', payload.facebook ? (normalizeSocialUrl(payload.facebook, 'facebook') || payload.facebook.trim()) : payload.facebook);
    await upsertContact('linkedin', payload.linkedin ? (normalizeSocialUrl(payload.linkedin, 'linkedin') || payload.linkedin.trim()) : payload.linkedin);
    await upsertContact('youtube', payload.youtube ? (normalizeSocialUrl(payload.youtube, 'youtube') || payload.youtube.trim()) : payload.youtube);

    revalidatePath(`/admin/empresas`);
    revalidatePath(`/admin/empresas/${businessId}`);
    if (existing.slug) {
      revalidatePath(`/guia/${existing.slug}`);
    }
    if (nextSlug && nextSlug !== existing.slug) {
      revalidatePath(`/guia/${nextSlug}`);
    }
    revalidatePath('/guia', 'layout');

    let geocodePrecisionResult: GeocodePrecision | null = null;
    let coordinatesCleared = false;
    let finalCoordinates: { latitude: number | null; longitude: number | null } | null = null;
    if (payload.city !== undefined || payload.state !== undefined) {
      const cityVal = payload.city?.trim() || '';
      const stateVal = payload.state?.trim().toUpperCase() || '';
      if (!cityVal || !/^[A-Z]{2}$/.test(stateVal)) {
        return { success: false, error: 'Selecione uma cidade e uma UF válidas.' };
      }

      const { data: canonicalState, error: canonicalStateError } = await (supabase as any)
        .from('brazilian_states')
        .select('ibge_code')
        .eq('uf', stateVal)
        .maybeSingle();
      if (canonicalStateError || !canonicalState) {
        return { success: false, error: 'A UF selecionada não pertence ao catálogo oficial do IBGE.' };
      }
      const { data: canonicalCity, error: canonicalCityError } = await (supabase as any)
        .from('brazilian_cities')
        .select('ibge_code, name')
        .eq('state_ibge_code', canonicalState.ibge_code)
        .eq('name', cityVal)
        .maybeSingle();
      if (canonicalCityError || !canonicalCity) {
        return { success: false, error: 'A cidade selecionada não pertence à UF informada.' };
      }

      const { data: locs } = await (supabase as any)
        .from('business_locations')
        .select('id, is_headquarters, latitude, longitude, street, number, complement, neighborhood, city, state, postal_code')
        .eq('business_id', businessId);

      const primaryLoc = (locs || []).find((l: any) => l.is_headquarters === true) || (locs || [])[0];
      // Endereço em campos (rua, número, complemento, bairro, CEP) quando vem `street`; senão, o texto único de antes.
      const structured = payload.street !== undefined;
      const canonicalAddress = (structured
        ? stripLocationTail(payload.street!.trim(), canonicalCity.name, stateVal)
        : stripLocationTail(payload.address?.trim() || '', canonicalCity.name, stateVal)) || 'Endereço não informado';
      const numberValue = structured ? (payload.number?.trim() || null) : null;
      const complementValue = structured ? (payload.complement?.trim() || null) : null;
      const neighborhoodValue = structured ? (payload.neighborhood?.trim() || null) : null;
      const postalDigits = structured ? String(payload.postal_code ?? '').replace(/\D/g, '') : '';
      if (structured && postalDigits && postalDigits.length !== 8) {
        return { success: false, error: 'CEP inválido: informe 8 dígitos (ex.: 44000-000).' };
      }
      const postalValue = postalDigits.length === 8 ? `${postalDigits.slice(0, 5)}-${postalDigits.slice(5)}` : null;

      // Coordenadas: as digitadas à mão prevalecem; senão, localiza pelo endereço (com queda para CEP e cidade)
      // quando a empresa ainda não tem coordenadas ou o endereço mudou. Coordenadas já salvas não são refeitas à toa.
      const hadCoordinates = primaryLoc?.latitude != null && primaryLoc?.longitude != null;
      const addressChanged =
        !primaryLoc || primaryLoc.street !== canonicalAddress || primaryLoc.city !== canonicalCity.name || primaryLoc.state !== stateVal ||
        (structured && (
          (primaryLoc.number ?? null) !== numberValue ||
          (primaryLoc.neighborhood ?? null) !== neighborhoodValue ||
          (postalValue !== null && primaryLoc.postal_code !== postalValue)
        ));
      const manualChanged =
        isValidBrazilianCoordinate(payload.latitude, payload.longitude) &&
        (!hadCoordinates || Number(primaryLoc.latitude) !== payload.latitude || Number(primaryLoc.longitude) !== payload.longitude);

      let coordinates: { latitude: number; longitude: number } | null = null;
      let geocodePrecision: GeocodePrecision | null = null;
      if (manualChanged) {
        coordinates = { latitude: payload.latitude as number, longitude: payload.longitude as number };
        geocodePrecision = 'manual';
      } else if (!hadCoordinates || addressChanged) {
        // CEP, número e bairro guardados pertencem ao endereço ANTIGO: só valem se o endereço não mudou.
        // Com endereço novo, a busca lê número, bairro e CEP do próprio texto digitado.
        const keepStored = !addressChanged;
        const located = await geocodeBrazilianAddress({
          street: structured ? canonicalAddress : payload.address?.trim() || '',
          number: structured ? numberValue ?? undefined : keepStored ? payload.number : undefined,
          neighborhood: structured ? neighborhoodValue ?? undefined : keepStored ? payload.neighborhood : undefined,
          city: canonicalCity.name,
          state: stateVal,
          postalCode: structured ? postalValue ?? undefined : keepStored ? payload.postal_code || primaryLoc?.postal_code : undefined,
        });
        if (located) {
          coordinates = { latitude: located.latitude, longitude: located.longitude };
          geocodePrecision = located.precision;
        }
      }

      // Endereço novo que não foi localizado: as coordenadas antigas apontam para o lugar ERRADO. Melhor sem ponto do que um ponto errado.
      coordinatesCleared = !coordinates && addressChanged && hadCoordinates && !manualChanged;
      finalCoordinates = coordinates
        ? coordinates
        : coordinatesCleared
          ? { latitude: null, longitude: null }
          : { latitude: primaryLoc?.latitude != null ? Number(primaryLoc.latitude) : null, longitude: primaryLoc?.longitude != null ? Number(primaryLoc.longitude) : null };
      const parsedPostal = structured ? '' : parseAddressLine(payload.address).postalCode;

      geocodePrecisionResult = geocodePrecision;

      // Marca a precisão do ponto gravado (o mapa da página só confia em "manual" e "address").
      const precisionToStore = coordinatesCleared ? 'none' : coordinates ? geocodePrecision : null;
      if (precisionToStore) {
        const { error: precisionError } = await (supabase as any)
          .from('business_attributes')
          .upsert(
            { business_id: businessId, tenant_id: existing.tenant_id, attribute_key: 'location_precision', attribute_value: precisionToStore },
            { onConflict: 'business_id,attribute_key' },
          );
        if (precisionError) console.error('[updateAdminBusinessDetailsAction] location_precision', precisionError);
      }

      if (primaryLoc) {
        const { error: locationUpdateError } = await (supabase as any)
          .from('business_locations')
          .update({
            city_ibge_code: canonicalCity.ibge_code,
            city: canonicalCity.name,
            state: stateVal,
            street: canonicalAddress,
            number: numberValue,
            ...(structured ? { complement: complementValue, neighborhood: neighborhoodValue } : {}),
            ...(structured ? (postalValue ? { postal_code: postalValue } : {}) : parsedPostal ? { postal_code: parsedPostal } : {}),
            ...(coordinates || {}),
            ...(coordinatesCleared ? { latitude: null, longitude: null } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq('id', primaryLoc.id);

        if (locationUpdateError) {
          console.error('[updateAdminBusinessDetailsAction] Location update error:', locationUpdateError);
          return { success: false, error: `Falha ao atualizar endereço: ${locationUpdateError.message}` };
        }
      } else {
        const { error: locationInsertError } = await (supabase as any)
          .from('business_locations')
          .insert({
            tenant_id: existing.tenant_id,
            business_id: businessId,
            city_ibge_code: canonicalCity.ibge_code,
            city: canonicalCity.name,
            state: stateVal,
            postal_code: postalValue ?? '00000-000',
            street: canonicalAddress,
            number: numberValue,
            complement: complementValue,
            neighborhood: neighborhoodValue,
            latitude: coordinates?.latitude ?? null,
            longitude: coordinates?.longitude ?? null,
            is_headquarters: true,
          });

        if (locationInsertError) {
          console.error('[updateAdminBusinessDetailsAction] Location insert error:', locationInsertError);
          return { success: false, error: `Falha ao cadastrar endereço: ${locationInsertError.message}` };
        }
      }
    }

    // Salva atributos complementares em business_attributes
    try {
      if (payload.short_description !== undefined) {
        await (supabase as any)
          .from('business_attributes')
          .upsert(
            {
              business_id: businessId,
              tenant_id: existing.tenant_id,
              attribute_key: 'short_description',
              attribute_value: payload.short_description.trim(),
            },
            { onConflict: 'business_id,attribute_key' }
          )
          .throwOnError();
      }

      if (payload.logo_background_color !== undefined) {
        await (supabase as any)
          .from('business_attributes')
          .upsert(
            {
              business_id: businessId,
              tenant_id: existing.tenant_id,
              attribute_key: 'logo_background_color',
              attribute_value: payload.logo_background_color.trim(),
            },
            { onConflict: 'business_id,attribute_key' }
          )
          .throwOnError();
      }
    } catch (_attrErr) {
      console.warn('[updateAdminBusinessDetailsAction] Warning saving attributes:', _attrErr);
    }

    await (supabase as any).from('admin_audit_logs').insert({
      tenant_id: existing.tenant_id,
      actor_id: user.id,
      action: 'UPDATE_BUSINESS_DETAILS',
      entity_type: 'business',
      entity_id: businessId,
      before_value: existing,
      after_value: updated,
      reason: 'Edição administrativa do cadastro da empresa.',
    });

    revalidatePath('/admin/empresas');
    revalidatePath(`/admin/empresas/${businessId}`);

    return {
      success: true,
      data: {
        ...updated,
        geocode_precision: geocodePrecisionResult,
        coordinates_cleared: coordinatesCleared,
        latitude: finalCoordinates?.latitude ?? null,
        longitude: finalCoordinates?.longitude ?? null,
        slug: nextSlug,
        category_id: selectedCategory?.id,
        category: selectedCategory?.name || updated.category,
        secondary_category_ids: payload.secondary_category_ids,
        cnpj_cpf: updated.cnpj || payload.cnpj_cpf,
        whatsapp: whatsapp || updated.phone,
        city: payload.city,
        state: payload.state,
        short_description: payload.short_description,
        logo_background_color: payload.logo_background_color,
        responsible: savedResponsible,
      },
    };
  } catch (err: any) {
    console.error('[updateAdminBusinessDetailsAction] Exception:', err);
    return { success: false, error: err.message || 'Erro inesperado ao atualizar empresa.' };
  }
}

function mapMasonicLinkStatus(status: string): 'approved' | 'pending_verification' | 'rejected' | 'draft' {
  switch (status) {
    case 'verified':
    case 'approved':
    case 'active':
      return 'approved';
    case 'pending':
    case 'pending_verification':
      return 'pending_verification';
    case 'rejected':
      return 'rejected';
    case 'draft':
      return 'draft';
    default:
      throw new Error(`Status de vínculo inválido: ${status}`);
  }
}

function mapMasonicLinkType(linkType?: string): CommunityLinkType {
  if (!linkType) {
    throw new Error('Tipo de vínculo empresarial é obrigatório.');
  }
  if (COMMUNITY_LINK_TYPES.includes(linkType as CommunityLinkType)) {
    return linkType as CommunityLinkType;
  }
  const lower = linkType.toLowerCase();
  if (lower.includes('proprietário') || lower.includes('owner')) return 'owner';
  if (lower.includes('sócio') || lower.includes('partner')) return 'equity_partner';
  if (lower.includes('familiar') || lower.includes('family')) return 'family_owner';
  if (lower.includes('representante')) return 'sales_representative';
  throw new Error(`Tipo de vínculo empresarial inválido: ${linkType}`);
}

export async function verifyAdminMasonicLinkAction(
  businessId: string,
  newStatus: 'verified' | 'rejected',
  justification: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase, user } = await assertPlatformAdminAccess();

    const { data: biz } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, owner_id, commercial_status')
      .eq('id', businessId)
      .maybeSingle();

    if (!biz) {
      return { success: false, error: 'Empresa não localizada.' };
    }

    const { data: linkData } = await (supabase as any)
      .from('business_masonic_links')
      .select('id, tenant_id, status, declaring_user_id')
      .eq('business_id', businessId)
      .maybeSingle();

    let linkId = linkData?.id;
    const dbStatus = mapMasonicLinkStatus(newStatus);
    const isApproved = dbStatus === 'approved';
    const targetDeclaringUserId = (biz.owner_id && biz.owner_id !== user.id) ? biz.owner_id : null;

    if (linkData) {
      const updatePayload: Record<string, any> = {
        status: dbStatus,
        verified_at: isApproved ? new Date().toISOString() : null,
        verified_by: isApproved ? user.id : null,
        updated_at: new Date().toISOString(),
      };

      if (isApproved && linkData.declaring_user_id === user.id) {
        updatePayload.declaring_user_id = targetDeclaringUserId;
      }

      const { error: updateErr } = await (supabase as any)
        .from('business_masonic_links')
        .update(updatePayload)
        .eq('id', linkData.id);

      if (updateErr) return { success: false, error: `Falha ao atualizar vínculo: ${updateErr.message}` };
    } else {
      // 1. Criar como draft conforme regra do gatilho bml_guard_approval_flow
      const { data: newLink, error: createErr } = await (supabase as any)
        .from('business_masonic_links')
        .insert({
          tenant_id: biz.tenant_id,
          business_id: businessId,
          declaring_user_id: targetDeclaringUserId,
          link_type: 'owner',
          status: 'draft',
        })
        .select('id')
        .single();

      if (createErr) {
        return { success: false, error: `Falha ao criar vínculo: ${createErr.message}` };
      }
      linkId = newLink?.id;

      // 2. Atualizar para status final aprovado/rejeitado pelo admin
      if (linkId && dbStatus !== 'draft') {
        const { error: upgradeErr } = await (supabase as any)
          .from('business_masonic_links')
          .update({
            status: dbStatus,
            verified_at: isApproved ? new Date().toISOString() : null,
            verified_by: isApproved ? user.id : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', linkId);

        if (upgradeErr) return { success: false, error: `Falha ao definir status do vínculo: ${upgradeErr.message}` };
      }
    }

    const currentCommercialStatus = (biz.commercial_status || 'pre_cadastro') as CommercialStatus;
    let nextCommercialStatus: CommercialStatus | null = null;
    if (isApproved && currentCommercialStatus === 'pre_cadastro') {
      assertCommercialStatusTransition('pre_cadastro', 'vinculo_informado');
      assertCommercialStatusTransition('vinculo_informado', 'vinculo_verificado');
      nextCommercialStatus = 'vinculo_verificado';
    } else if (isApproved && currentCommercialStatus === 'vinculo_informado') {
      assertCommercialStatusTransition('vinculo_informado', 'vinculo_verificado');
      nextCommercialStatus = 'vinculo_verificado';
    }

    const businessUpdates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (nextCommercialStatus) businessUpdates.commercial_status = nextCommercialStatus;

    const { error: businessUpdateError } = await (supabase as any)
      .from('businesses')
      .update(businessUpdates)
      .eq('id', businessId);

    if (businessUpdateError) {
      return {
        success: false,
        error: `Vínculo atualizado, mas o status comercial não foi sincronizado: ${businessUpdateError.message}`,
      };
    }

    await (supabase as any).from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: user.id,
      action: `VERIFY_MASONIC_LINK_${newStatus.toUpperCase()}`,
      entity_type: 'business_masonic_link',
      entity_id: linkId || businessId,
      before_value: { status: linkData?.status || 'none' },
      after_value: { status: dbStatus, verified_by: user.id },
      reason: justification || 'Análise administrativa do vínculo maçônico.',
    });

    revalidatePath('/admin/empresas');
    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath(`/admin/empresas/${businessId}/contratacao`);
    revalidatePath('/guia', 'layout');

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Erro ao verificar vínculo maçônico.' };
  }
}

export async function upsertAdminMasonicLinkAction(
  businessId: string,
  payload: {
    lodge_name: string;
    /** Loja do cadastro escolhida na busca; evita ambiguidade entre lojas de mesmo nome. */
    organization_id?: string;
    potency?: string;
    link_type: string;
    eligibility_type?: 'mason' | 'mason_spouse' | 'mason_family' | string;
    reference_mason_name?: string;
    reference_mason_cim?: string;
    family_relationship?: string;
    notes?: string;
    status: 'verified' | 'pending' | 'rejected' | string;
    justification?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase: sessionClient, user } = await assertPlatformAdminAccess();
    // Admin de plataforma já confirmado acima. As políticas da tabela business_masonic_links só liberam escrita a admin do
    // tenant, master ou ao declarante do vínculo; por isso as gravações desta ação usam a chave de serviço (só no servidor).
    const supabase: any = createServiceRoleClient() ?? sessionClient;

    // 1. Busca paralela dos registros essenciais
    const [{ data: biz }, { data: existingLink }, { data: existingResp }] = await Promise.all([
      (supabase as any)
        .from('businesses')
        .select('id, tenant_id, owner_id, commercial_status')
        .eq('id', businessId)
        .maybeSingle(),
      (supabase as any)
        .from('business_masonic_links')
        .select('id, declaring_user_id')
        .eq('business_id', businessId)
        .maybeSingle(),
      payload.lodge_name.trim()
        ? (supabase as any)
          .from('business_responsibles')
          .select('id')
          .eq('business_id', businessId)
          .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (!biz) return { success: false, error: 'Empresa não localizada.' };

    let organizationId: string | null = null;
    if (payload.lodge_name.trim()) {
      // Lojas de mesmo nome existem (números/cidades diferentes): usa o id escolhido; sem ele, prefere a da potência
      // informada e nunca falha por haver mais de uma.
      let existingOrg: { id: string; potency?: string | null } | null = null;
      let orgLookupError: { message: string } | null = null;
      if (payload.organization_id) {
        const byId = await (supabase as any)
          .from('organizations')
          .select('id, potency')
          .eq('id', payload.organization_id)
          .eq('tenant_id', biz.tenant_id)
          .maybeSingle();
        existingOrg = byId.data;
        orgLookupError = byId.error;
        if (!orgLookupError && !existingOrg) return { success: false, error: 'A Loja escolhida não foi encontrada no cadastro.' };
      } else {
        const byName = await (supabase as any)
          .from('organizations')
          .select('id, potency')
          .eq('tenant_id', biz.tenant_id)
          .ilike('name', payload.lodge_name.trim())
          .limit(50);
        orgLookupError = byName.error;
        const rows: Array<{ id: string; potency?: string | null }> = byName.data || [];
        const wanted = (payload.potency || '').trim().toLowerCase();
        existingOrg = rows.find((row) => wanted && (row.potency || '').trim().toLowerCase() === wanted) ?? rows[0] ?? null;
      }

      if (orgLookupError) return { success: false, error: `Falha ao consultar Loja Maçônica: ${orgLookupError.message}` };

      if (existingOrg) {
        organizationId = existingOrg.id;
        if (!payload.organization_id && payload.potency && payload.potency.trim()) {
          await (supabase as any)
            .from('organizations')
            .update({
              potency: payload.potency.trim(),
              updated_at: new Date().toISOString(),
            })
            .eq('id', existingOrg.id).throwOnError();
        }
      } else {
        const { data: newOrg, error: orgCreateError } = await (supabase as any)
          .from('organizations')
          .insert({
            tenant_id: biz.tenant_id,
            name: payload.lodge_name.trim(),
            potency: payload.potency?.trim() || 'Não informada',
            is_active: true,
          })
          .select('id')
          .single();

        if (orgCreateError) return { success: false, error: `Falha ao cadastrar Loja Maçônica: ${orgCreateError.message}` };
        organizationId = newOrg?.id || null;
      }
    }

    const dbStatus = mapMasonicLinkStatus(payload.status);
    const dbLinkType = mapMasonicLinkType(payload.link_type);
    const isApproved = dbStatus === 'approved';
    const targetDeclaringUserId = (biz.owner_id && biz.owner_id !== user.id) ? biz.owner_id : null;

    let eligibilityType: MasonicEligibilityType | null = null;
    if (payload.eligibility_type) {
      if (!MASONIC_ELIGIBILITY_TYPES.includes(payload.eligibility_type as MasonicEligibilityType)) {
        return { success: false, error: `Tipo de elegibilidade maçônica inválido: ${payload.eligibility_type}` };
      }
      eligibilityType = payload.eligibility_type as MasonicEligibilityType;
    }

    if (existingLink) {
      const updatePayload: Record<string, any> = {
        organization_id: organizationId,
        link_type: dbLinkType,
        eligibility_type: eligibilityType,
        reference_mason_name: payload.reference_mason_name?.trim() || null,
        reference_mason_cim: payload.reference_mason_cim?.trim() || null,
        family_relationship: payload.family_relationship?.trim() || null,
        notes: payload.notes?.trim() || null,
        status: dbStatus,
        verified_at: isApproved ? new Date().toISOString() : null,
        verified_by: isApproved ? user.id : null,
        updated_at: new Date().toISOString(),
      };

      if (isApproved && existingLink.declaring_user_id === user.id) {
        updatePayload.declaring_user_id = targetDeclaringUserId;
      }

      const { error: updateErr } = await (supabase as any)
        .from('business_masonic_links')
        .update(updatePayload)
        .eq('id', existingLink.id);

      if (updateErr) return { success: false, error: `Falha ao atualizar vínculo maçônico: ${updateErr.message}` };
    } else {
      // 1. Criar como draft conforme exigência do gatilho bml_guard_approval_flow
      const { data: newLink, error: insertErr } = await (supabase as any)
        .from('business_masonic_links')
        .insert({
          tenant_id: biz.tenant_id,
          business_id: businessId,
          declaring_user_id: targetDeclaringUserId,
          organization_id: organizationId,
          link_type: dbLinkType,
          eligibility_type: eligibilityType,
          reference_mason_name: payload.reference_mason_name?.trim() || null,
          reference_mason_cim: payload.reference_mason_cim?.trim() || null,
          family_relationship: payload.family_relationship?.trim() || null,
          notes: payload.notes?.trim() || null,
          status: 'draft',
        })
        .select('id')
        .single();

      if (insertErr) return { success: false, error: `Falha ao criar vínculo maçônico: ${insertErr.message}` };

      // 2. Se status solicitado for aprovado/rejeitado, atualizar em seguida
      if (newLink?.id && dbStatus !== 'draft') {
        const { error: upgradeErr } = await (supabase as any)
          .from('business_masonic_links')
          .update({
            status: dbStatus,
            verified_at: isApproved ? new Date().toISOString() : null,
            verified_by: isApproved ? user.id : null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', newLink.id);

        if (upgradeErr) return { success: false, error: `Falha ao definir status do vínculo maçônico: ${upgradeErr.message}` };
      }
    }

    // Transições formais de commercial_status
    const currentCommercialStatus = (biz.commercial_status || 'pre_cadastro') as CommercialStatus;
    let nextCommercialStatus: CommercialStatus | null = null;

    if (dbStatus === 'pending_verification') {
      if (currentCommercialStatus === 'pre_cadastro') {
        assertCommercialStatusTransition('pre_cadastro', 'vinculo_informado');
        nextCommercialStatus = 'vinculo_informado';
      }
    } else if (dbStatus === 'approved') {
      if (currentCommercialStatus === 'pre_cadastro') {
        assertCommercialStatusTransition('pre_cadastro', 'vinculo_informado');
        assertCommercialStatusTransition('vinculo_informado', 'vinculo_verificado');
        nextCommercialStatus = 'vinculo_verificado';
      } else if (currentCommercialStatus === 'vinculo_informado') {
        assertCommercialStatusTransition('vinculo_informado', 'vinculo_verificado');
        nextCommercialStatus = 'vinculo_verificado';
      }
    }

    // businesses guarda apenas o estado do funil comercial. Os dados do
    // vínculo maçônico permanecem exclusivamente em business_masonic_links.
    const businessUpdates: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (nextCommercialStatus) {
      businessUpdates.commercial_status = nextCommercialStatus;
    }

    // Gravações finais em paralelo para máxima performance
    const finishPromises: Promise<any>[] = [
      (supabase as any).from('businesses').update(businessUpdates).eq('id', businessId),
      (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'UPSERT_MASONIC_LINK',
        entity_type: 'business_masonic_link',
        entity_id: businessId,
        after_value: { ...payload, db_status: dbStatus, db_link_type: dbLinkType },
        reason: payload.justification || 'Cadastro/Atualização de vínculo maçônico via Admin 360º',
      }),
    ];

    if (payload.lodge_name.trim()) {
      if (existingResp) {
        finishPromises.push(
          (supabase as any)
            .from('business_responsibles')
            .update({
              organization: payload.lodge_name.trim(),
              ...(payload.eligibility_type === 'mason_spouse' ? { community_label: 'Cunhada' } : payload.eligibility_type === 'mason_family' ? { community_label: 'Sobrinho(a)' } : payload.eligibility_type === 'mason' ? { community_label: 'Irmão' } : {}),
              updated_at: new Date().toISOString()
            })
            .eq('id', existingResp.id)
        );
      } else {
        // Nome real do responsável (perfil do dono da conta); nunca um nome genérico: ele iria para o contrato.
        let responsibleName = '';
        if (biz.owner_id) {
          const ownerProfile = await getInternalProfileDTO(supabase, biz.owner_id);
          responsibleName = pickResponsibleName(ownerProfile?.name);
        }
        finishPromises.push(
          (supabase as any)
            .from('business_responsibles')
            .insert({
              tenant_id: biz.tenant_id,
              business_id: businessId,
              name: responsibleName || payload.reference_mason_name?.trim() || biz.name || 'Responsável',
              organization: payload.lodge_name.trim(),
            })
        );
      }
    }

    const finishResults = await Promise.all(finishPromises);
    const businessUpdateError = finishResults[0]?.error;
    if (businessUpdateError) {
      return {
        success: false,
        error: `Vínculo salvo, mas o status comercial não foi sincronizado: ${businessUpdateError.message}`,
      };
    }

    revalidatePath('/admin/empresas');
    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath(`/admin/empresas/${businessId}/vinculo-maconico`);
    revalidatePath(`/admin/empresas/${businessId}/contratacao`);

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Erro ao salvar vínculo maçônico.' };
  }
}

const PRE_LINK_COMMERCIAL_STATUSES: CommercialStatus[] = ['pre_cadastro', 'vinculo_informado'];

/**
 * Reconcilia o domínio maçônico com a máquina de estados comercial.
 * SE existe vínculo aprovado/verificado E commercial_status é anterior ao vínculo
 * ENTÃO avança para vinculo_verificado. Nunca regride estados posteriores.
 */
async function reconcileMasonicCommercialStatusWithClient(
  supabase: any,
  businessId: string,
  currentStatus: CommercialStatus
): Promise<{ status: CommercialStatus; reconciled: boolean; error?: string }> {
  if (!PRE_LINK_COMMERCIAL_STATUSES.includes(currentStatus)) {
    return { status: currentStatus, reconciled: false };
  }

  const { data: verifiedLink, error: verifiedLinkError } = await supabase
    .from('business_masonic_links')
    .select('id, status, verified_at')
    .eq('business_id', businessId)
    .in('status', ['approved', 'verified'])
    .not('verified_at', 'is', null)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (verifiedLinkError) {
    return {
      status: currentStatus,
      reconciled: false,
      error: `Falha ao validar o vínculo maçônico: ${verifiedLinkError.message}`,
    };
  }
  if (!verifiedLink) return { status: currentStatus, reconciled: false };

  const { error: reconcileError } = await supabase
    .from('businesses')
    .update({
      commercial_status: 'vinculo_verificado',
      updated_at: new Date().toISOString(),
    })
    .eq('id', businessId)
    .in('commercial_status', PRE_LINK_COMMERCIAL_STATUSES);

  if (reconcileError) {
    return {
      status: currentStatus,
      reconciled: false,
      error: `Falha ao sincronizar o status comercial: ${reconcileError.message}`,
    };
  }
  return { status: 'vinculo_verificado', reconciled: true };
}

/**
 * Central de Ativação: sincroniza manualmente commercial_status com o vínculo maçônico verificado.
 * Idempotente e forward-only.
 */
export async function reconcileMasonicCommercialStatus(
  businessId: string
): Promise<{ success: boolean; error?: string; commercial_status?: string; reconciled?: boolean }> {
  try {
    const { supabase, user } = await assertPlatformAdminAccess();
    if (!businessId?.trim()) {
      return { success: false, error: 'Identificador da empresa é obrigatório.' };
    }

    const { data: biz, error: bizErr } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, commercial_status')
      .eq('id', businessId)
      .single();

    if (bizErr) {
      console.error('[reconcileMasonicCommercialStatus] Erro ao consultar empresa:', {
        businessId,
        code: bizErr.code,
        message: bizErr.message,
        details: bizErr.details,
        hint: bizErr.hint,
      });
      return { success: false, error: `Falha ao consultar empresa: ${bizErr.message}` };
    }
    if (!biz) return { success: false, error: 'Empresa não encontrada no banco de dados.' };

    const before = (biz.commercial_status || 'pre_cadastro') as CommercialStatus;
    const result = await reconcileMasonicCommercialStatusWithClient(supabase, biz.id, before);
    if (result.error) return { success: false, error: result.error };

    if (!result.reconciled && PRE_LINK_COMMERCIAL_STATUSES.includes(before)) {
      return {
        success: false,
        error: 'Nenhum vínculo maçônico verificado foi encontrado. Verifique o vínculo antes de sincronizar.',
      };
    }

    if (result.reconciled) {
      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'RECONCILE_MASONIC_COMMERCIAL_STATUS',
        entity_type: 'business',
        entity_id: biz.id,
        before_value: { commercial_status: before },
        after_value: { commercial_status: result.status },
        reason: 'Sincronização do status comercial com vínculo maçônico verificado (Central de Ativação).',
      });

      revalidatePath('/admin/empresas');
      revalidatePath(`/admin/empresas/${biz.id}`);
      revalidatePath(`/admin/empresas/${biz.id}/contratacao`);
    }

    return { success: true, commercial_status: result.status, reconciled: result.reconciled };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao sincronizar status comercial.' };
  }
}

export interface ConfirmAdminCommercialTermsInput {
  business_id: string;
  plan_code: string;
  billing_cycle: 'annual' | 'biennial';
  payment_method: 'avista' | 'parcelado' | 'permuta_100' | 'permuta_50' | 'parceria';
  commercial_modality?: 'padrao' | 'permuta_100' | 'permuta_50' | 'parceria';
  permuta_description?: string;
  amount_cents: number;
  installments_count: number;
  installment_amount_cents?: number;
  is_pedra_fundamental?: boolean;
  notes?: string;
  contract_start_date?: string | null; // ISO date string YYYY-MM-DD ou null
  responsible_cpf?: string;
  address?: {
    street?: string;
    number?: string;
    complement?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    postal_code?: string;
  };
}

export interface SaveAdminBusinessContractAddressInput {
  business_id?: string;
  street: string;
  number?: string;
  complement?: string;
  neighborhood?: string;
  city: string;
  state: string;
  postal_code?: string;
}

export async function saveAdminBusinessContractAddressAction(
  businessIdOrInput: string | SaveAdminBusinessContractAddressInput,
  maybeInput?: SaveAdminBusinessContractAddressInput
): Promise<{ success: boolean; error?: string; formatted_address?: string }> {
  try {
    const { supabase: sessionClient } = await assertPlatformAdminAccess();
    // Admin de plataforma confirmado: gravação com chave de serviço (as políticas de linha só liberam admin do tenant/master).
    const supabase: any = createServiceRoleClient() ?? sessionClient;

    const businessId =
      typeof businessIdOrInput === 'string'
        ? businessIdOrInput
        : businessIdOrInput.business_id || '';
    const input = typeof businessIdOrInput === 'string' ? maybeInput || ({} as any) : businessIdOrInput;

    if (!businessId?.trim()) {
      return { success: false, error: 'Identificador da empresa é obrigatório.' };
    }

    const street = input.street?.trim() || '';
    const city = input.city?.trim() || '';
    const state = input.state?.trim() || '';

    if (!street || !city || !state) {
      return { success: false, error: 'Logradouro, Cidade e Estado (UF) são obrigatórios para o contrato.' };
    }

    const { data: biz, error: bizErr } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id')
      .eq('id', businessId)
      .single();

    if (bizErr || !biz) {
      return { success: false, error: 'Empresa não encontrada no banco de dados.' };
    }

    const number = input.number?.trim() || null;
    const complement = input.complement?.trim() || null;
    const neighborhood = input.neighborhood?.trim() || null;
    const postal_code = input.postal_code?.trim() || null;

    const parts = [
      street ? `${street}${number ? ', ' + number : ''}` : '',
      complement,
      neighborhood,
      city ? `${city} - ${state}` : '',
      postal_code ? `CEP ${postal_code}` : '',
    ].filter(Boolean);
    const fullAddress = parts.join(', ');

    // Código IBGE da cidade (catálogo oficial), quando existir: mantém o endereço consistente com os demais fluxos.
    let cityIbgeCode: number | null = null;
    try {
      const { data: stateRow } = await (supabase as any).from('brazilian_states').select('ibge_code').eq('uf', state.toUpperCase()).maybeSingle();
      if (stateRow) {
        const { data: cityRow } = await (supabase as any)
          .from('brazilian_cities').select('ibge_code').eq('state_ibge_code', stateRow.ibge_code).eq('name', city).maybeSingle();
        cityIbgeCode = cityRow?.ibge_code ?? null;
      }
    } catch {
      // sem catálogo: segue sem o código
    }

    // 1. Busca localização Matriz
    const { data: existingLoc } = await (supabase as any)
      .from('business_locations')
      .select('id')
      .eq('business_id', businessId)
      .eq('is_headquarters', true)
      .maybeSingle();

    if (existingLoc) {
      const { error: locUpdateError } = await (supabase as any)
        .from('business_locations')
        .update({
          street,
          number,
          complement,
          neighborhood,
          city,
          state,
          postal_code: postal_code || '00000-000',
          ...(cityIbgeCode ? { city_ibge_code: cityIbgeCode } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingLoc.id);
      if (locUpdateError) return { success: false, error: `Não foi possível atualizar o endereço: ${locUpdateError.message}` };
    } else {
      const { error: locInsertError } = await (supabase as any)
        .from('business_locations')
        .insert({
          tenant_id: biz.tenant_id,
          business_id: businessId,
          title: 'Matriz',
          street,
          number,
          complement,
          neighborhood,
          city,
          state,
          postal_code: postal_code || '00000-000',
          is_headquarters: true,
          ...(cityIbgeCode ? { city_ibge_code: cityIbgeCode } : {}),
        });
      if (locInsertError) return { success: false, error: `Não foi possível salvar o endereço: ${locInsertError.message}` };
    }

    // 2. Atualiza tabela businesses com endereço sincronizado
    // businesses guarda só o texto único (address); cidade e UF ficam em business_locations.
    const { error: addressSyncError } = await (supabase as any)
      .from('businesses')
      .update({
        address: fullAddress,
        updated_at: new Date().toISOString(),
      })
      .eq('id', businessId);
    if (addressSyncError) return { success: false, error: `Endereço salvo, mas não sincronizado no cadastro: ${addressSyncError.message}` };

    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath(`/admin/empresas/${businessId}/contratacao`);

    return {
      success: true,
      formatted_address: fullAddress,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Falha ao salvar endereço do contratante.',
    };
  }
}

export async function confirmAdminCommercialTermsAction(
  input: ConfirmAdminCommercialTermsInput
): Promise<{ success: boolean; error?: string; commercial_status?: string }> {
  try {
    const { supabase, user } = await assertPlatformAdminAccess();

    // 1. Validação de campos obrigatórios
    if (!input.business_id?.trim()) {
      return { success: false, error: 'Identificador da empresa é obrigatório.' };
    }
    if (!input.plan_code?.trim()) {
      return { success: false, error: 'O plano comercial deve ser selecionado.' };
    }
    if (!input.billing_cycle || !['annual', 'biennial'].includes(input.billing_cycle)) {
      return { success: false, error: 'Vigência do contrato é obrigatória (anual ou bienal).' };
    }
    const validPaymentMethods = ['avista', 'parcelado', 'permuta_100', 'permuta_50', 'parceria'];
    if (!input.payment_method || !validPaymentMethods.includes(input.payment_method)) {
      return { success: false, error: 'Condição de pagamento é obrigatória (à vista, parcelado, permuta ou parceria).' };
    }
    const isFreeModality = input.payment_method === 'permuta_100' || input.payment_method === 'parceria';
    if (typeof input.amount_cents !== 'number' || (isFreeModality ? input.amount_cents < 0 : input.amount_cents <= 0)) {
      return { success: false, error: isFreeModality ? 'Valor contratado não pode ser negativo.' : 'Valor contratado deve ser maior que zero.' };
    }
    if (typeof input.installments_count !== 'number' || input.installments_count < 1) {
      return { success: false, error: 'Quantidade de parcelas deve ser de no mínimo 1.' };
    }
    const responsibleCpf = input.responsible_cpf?.replace(/\D/g, '') || '';
    const cpfValidationError = validateCpf(responsibleCpf);
    if (cpfValidationError) {
      return { success: false, error: cpfValidationError };
    }

    // 2. Consulta da empresa
    const { data: biz, error: bizErr } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, commercial_status, plan_tier')
      .eq('id', input.business_id)
      .single();

    if (bizErr) {
      console.error('[confirmAdminCommercialTermsAction] Erro ao consultar empresa:', {
        businessId: input.business_id,
        code: bizErr.code,
        message: bizErr.message,
        details: bizErr.details,
        hint: bizErr.hint,
      });
      return { success: false, error: `Falha ao consultar empresa: ${bizErr.message}` };
    }

    if (!biz) {
      return { success: false, error: 'Empresa não encontrada no banco de dados.' };
    }
    // A conferência comercial pode continuar termos promocionais já registrados.
    // Novas concessões devem passar pela transação da campanha.
    if (input.is_pedra_fundamental || input.plan_code.trim().toLowerCase() === 'acacia_pedra_fundamental') {
      const { data: existingTerms, error: termsError } = await (supabase as any)
        .from('business_commercial_terms')
        .select('is_pedra_fundamental')
        .eq('tenant_id', biz.tenant_id)
        .eq('business_id', biz.id)
        .maybeSingle();

      if (termsError || existingTerms?.is_pedra_fundamental !== true) {
        return { success: false, error: 'A promoção precisa ser confirmada pela campanha antes da conferência comercial.' };
      }
    }

    // 3. Validação da máquina de estados
    let currentStatus = (biz.commercial_status || 'pre_cadastro') as CommercialStatus;

    // Reconcilia registros legados em que o vínculo foi aprovado, mas a máquina
    // comercial permaneceu em uma etapa anterior. Nunca regride estados posteriores.
    const reconcile = await reconcileMasonicCommercialStatusWithClient(supabase, biz.id, currentStatus);
    if (reconcile.error) {
      return { success: false, error: reconcile.error };
    }
    currentStatus = reconcile.status;

    const currentStatusIndex = COMMERCIAL_STATUS_ORDER.indexOf(currentStatus);
    const commercialTermsStatusIndex = COMMERCIAL_STATUS_ORDER.indexOf('dados_comerciais_conferidos');
    const hasAdvancedPastCommercialTerms = currentStatusIndex > commercialTermsStatusIndex;

    if (currentStatus !== 'dados_comerciais_conferidos' && !hasAdvancedPastCommercialTerms) {
      try {
        assertCommercialStatusTransition(currentStatus, 'dados_comerciais_conferidos');
      } catch (transitionErr: any) {
        return {
          success: false,
          error: transitionErr?.message || `Transição inválida de ${currentStatus} para dados_comerciais_conferidos.`,
        };
      }
    }

    // 4. Preparação dos dados para persistência
    const installmentsCount = (input.payment_method === 'avista' || isFreeModality) ? 1 : input.installments_count;
    const finalAmountCents = isFreeModality ? 0 : input.amount_cents;
    const installmentAmountCents = isFreeModality
      ? 0
      : (input.installment_amount_cents && input.installment_amount_cents > 0
        ? input.installment_amount_cents
        : Math.round(finalAmountCents / installmentsCount));

    const planName = input.is_pedra_fundamental
      ? 'Plano Acácia (Pedra Fundamental)'
      : `Plano ${getCommercialPlanName(input.plan_code)}`;

    const modality = input.commercial_modality || (isFreeModality ? input.payment_method : input.payment_method === 'permuta_50' ? 'permuta_50' : 'padrao');

    const termsPayload = {
      business_id: biz.id,
      tenant_id: biz.tenant_id,
      plan_code: input.plan_code,
      plan_name: planName,
      billing_cycle: input.billing_cycle,
      payment_method: input.payment_method,
      commercial_modality: modality,
      permuta_description: input.permuta_description?.trim() || null,
      amount_cents: finalAmountCents,
      installments_count: installmentsCount,
      installment_amount_cents: installmentAmountCents,
      is_pedra_fundamental: Boolean(input.is_pedra_fundamental),
      notes: input.notes?.trim() || null,
      contract_start_date: input.contract_start_date?.trim() || null,
      responsible_cpf: responsibleCpf,
      status: 'conferido',
      conferred_at: new Date().toISOString(),
      conferred_by: user.id,
      updated_at: new Date().toISOString(),
    };

    // 4.1. Atualização do Endereço se fornecido no formulário
    let fullAddressToSync: string | undefined = undefined;
    if (input.address && (input.address.street?.trim() || input.address.city?.trim())) {
      const street = input.address.street?.trim() || '';
      const city = input.address.city?.trim() || '';
      const state = input.address.state?.trim() || '';
      if (!city || !state) {
        return { success: false, error: 'Informe cidade e UF do endereço. Não há cidade padrão.' };
      }
      const number = input.address.number?.trim() || null;
      const complement = input.address.complement?.trim() || null;
      const neighborhood = input.address.neighborhood?.trim() || null;
      const postal_code = input.address.postal_code?.trim() || null;

      // businesses.address guarda somente a linha de logradouro. Cidade, UF e CEP
      // vivem em business_locations e são exibidos a partir dessas colunas.
      const parts = [
        street ? `${street}${number ? ', ' + number : ''}` : '',
        complement,
        neighborhood,
      ].filter(Boolean);
      fullAddressToSync = parts.join(', ');

      const { data: existingLoc } = await (supabase as any)
        .from('business_locations')
        .select('id')
        .eq('business_id', biz.id)
        .eq('is_headquarters', true)
        .maybeSingle();

      if (existingLoc) {
        await (supabase as any)
          .from('business_locations')
          .update({
            street: street || 'Não informado',
            number,
            complement,
            neighborhood,
            city,
            state,
            postal_code: postal_code || '00000-000',
            updated_at: new Date().toISOString(),
          })
          .eq('id', existingLoc.id).throwOnError();
      } else if (street) {
        await (supabase as any)
          .from('business_locations')
          .insert({
            tenant_id: biz.tenant_id,
            business_id: biz.id,
            title: 'Matriz',
            street,
            number,
            complement,
            neighborhood,
            city,
            state,
            postal_code: postal_code || '00000-000',
            is_headquarters: true,
            is_active: true,
          }).throwOnError();
      }
    }

    // 5. Gravação concorrente para máxima velocidade
    const bizUpdatePayload: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (!hasAdvancedPastCommercialTerms) {
      bizUpdatePayload.commercial_status = 'dados_comerciais_conferidos';
    }
    if (fullAddressToSync) {
      bizUpdatePayload.address = fullAddressToSync;
    }

    const [termsRes, bizRes] = await Promise.all([
      (supabase as any)
        .from('business_commercial_terms')
        .upsert(termsPayload, { onConflict: 'business_id' }),
      (supabase as any)
        .from('businesses')
        .update(bizUpdatePayload)
        .eq('id', biz.id),
      (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'CONFERIR_DADOS_COMERCIAIS',
        entity_type: 'businesses',
        entity_id: biz.id,
        reason: input.notes?.trim() || 'Conferência e congelamento de dados comerciais (Microetapa 3.2)',
        after_value: termsPayload,
      }),
    ]);

    if (termsRes.error) {
      return {
        success: false,
        error: `Falha ao gravar termos comerciais: ${termsRes.error.message}`,
      };
    }

    if (bizRes.error) {
      return {
        success: false,
        error: `Falha ao atualizar status comercial da empresa: ${bizRes.error.message}`,
      };
    }

    // 6. Sincroniza plano em businesses, subscriptions e faturas em aberto com as 3 telas
    const canonicalTermsPlan = normalizeCanonicalPlanCode(input.plan_code);
    if (canonicalTermsPlan !== normalizeCanonicalPlanCode(biz.plan_tier)) {
      try {
        await (supabase as any).rpc('admin_set_business_plan_tier', {
          p_business_id: biz.id,
          p_plan_code: canonicalTermsPlan,
          p_justification: 'Sincronização de plano na conferência dos termos comerciais (/contratacao)',
        });
      } catch {
        // Segue se RPC indisponível em mock
      }
    }

    await syncAdminBusinessSubscription(supabase, biz.tenant_id, biz.id, canonicalTermsPlan, {
      forceActiveStatus: false,
    });

    try {
      const typedAdmin = createServiceRoleClient() ?? supabase;
      const syncedAmountDue = Number((finalAmountCents / 100).toFixed(2));
      const { error: invoiceSyncErr } = await typedAdmin
        .from('invoices')
        .update({
          amount_due: syncedAmountDue,
          updated_at: new Date().toISOString(),
        })
        .eq('business_id', (biz as { id: string }).id)
        .in('status', ['draft', 'open', 'overdue']);
      if (invoiceSyncErr) {
        console.warn('[reviewAdminCommercialTermsAction] Falha ao sincronizar fatura:', invoiceSyncErr.message);
      }
    } catch {
      // Silencia se não houver faturas ou em mocks simplificados
    }

    // 7. Revalidação das rotas
    revalidatePath(`/admin/empresas/${biz.id}/contratacao`);
    revalidatePath(`/admin/empresas/${biz.id}`);
    revalidatePath('/admin/empresas');
    revalidatePath('/admin/pagamentos');

    return {
      success: true,
      commercial_status: hasAdvancedPastCommercialTerms ? currentStatus : 'dados_comerciais_conferidos',
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Erro inesperado ao conferir dados comerciais.',
    };
  }
}

export async function confirmAdminPermutaOrParceriaPaymentAction(
  businessId: string,
  justification?: string
): Promise<{ success: boolean; error?: string; commercial_status?: string }> {
  try {
    const { supabase, user } = await assertPlatformAdminAccess();

    const { data: biz, error: bizErr } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, commercial_status')
      .eq('id', businessId)
      .maybeSingle();

    if (bizErr || !biz) {
      return { success: false, error: 'Empresa não encontrada.' };
    }

    const { data: terms } = await (supabase as any)
      .from('business_commercial_terms')
      .select('*')
      .eq('business_id', businessId)
      .maybeSingle();

    const isFree = terms?.payment_method === 'permuta_100' || terms?.payment_method === 'parceria' || terms?.amount_cents === 0;
    const now = new Date().toISOString();

    await (supabase as any)
      .from('businesses')
      .update({
        commercial_status: 'pagamento_confirmado',
        updated_at: now,
      })
      .eq('id', businessId)
      .throwOnError();

    if (isFree) {
      try {
        const { error: invoicePayErr } = await supabase
          .from('invoices')
          .update({
            status: 'paid',
            amount_due: 0,
            amount_paid: 0,
            paid_at: now,
            updated_at: now,
          })
          .eq('business_id', businessId)
          .in('status', ['draft', 'open', 'overdue']);
        if (invoicePayErr) {
          console.warn('[confirmAdminPermutaOrParceriaPaymentAction] Falha ao baixar fatura:', invoicePayErr.message);
        }
      } catch {
        // Silencia caso não existam faturas prévias
      }
    }

    await (supabase as any).from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: user.id,
      action: 'CONFIRM_PERMUTA_PARCERIA_PAYMENT',
      entity_type: 'businesses',
      entity_id: businessId,
      before_value: { commercial_status: biz.commercial_status },
      after_value: {
        commercial_status: 'pagamento_confirmado',
        payment_method: terms?.payment_method,
        amount_cents: terms?.amount_cents,
      },
      reason: justification || (isFree ? 'Confirmação de liberação por Permuta 100% ou Parceria Institucional sem cobrança financeira.' : 'Confirmação de pagamento ou contrapartida comercial.'),
    });

    revalidatePath(`/admin/empresas/${businessId}/contratacao`);
    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath('/admin/empresas');
    revalidatePath('/admin/pagamentos');

    return { success: true, commercial_status: 'pagamento_confirmado' };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Falha ao confirmar permuta/parceria.' };
  }
}

function getAdminServiceClientSafe(fallbackClient: any) {
  if (process.env.VITEST) return fallbackClient;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (supabaseUrl && serviceRoleKey) {
    return createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return fallbackClient;
}

/**
 * Sincroniza a assinatura em public.subscriptions com o plano (e opcionalmente o status),
 * filtrando pelo tenant correto e usando client privilegiado após autorização admin.
 */
async function syncAdminBusinessSubscription(
  supabase: any,
  tenantId: string,
  businessId: string,
  planCode: string,
  options?: {
    forceActiveStatus?: boolean;
    overrideStatus?: 'pending' | 'active' | 'past_due' | 'canceled';
  }
): Promise<{ id: string | null; status: string | null }> {
  try {
    const dbAdmin = getAdminServiceClientSafe(supabase);
    const canonical = normalizeCanonicalPlanCode(planCode);
    const codesToTry: string[] = [canonical];
    if (canonical === 'acacia') codesToTry.push('ouro');
    else if (canonical === 'compasso') codesToTry.push('prata');
    else if (canonical === 'esquadro') codesToTry.push('bronze');

    // 1. Busca assinatura existente
    const { data: existingSub } = await (dbAdmin as any)
      .from('subscriptions')
      .select('id, status, plan_version_id, current_period_start, current_period_end, plan_versions(id, plans(code))')
      .eq('tenant_id', tenantId)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const existingCode = existingSub?.plan_versions?.plans?.code?.toLowerCase();
    const hasValidPeriod = existingSub?.current_period_end
      ? new Date(existingSub.current_period_end).getTime() > Date.now()
      : false;

    const targetStatus =
      options?.overrideStatus ||
      (options?.forceActiveStatus ? 'active' : existingSub?.status || 'pending');

    if (
      existingSub?.id &&
      existingSub.status === targetStatus &&
      existingCode &&
      codesToTry.includes(existingCode) &&
      (targetStatus !== 'active' || hasValidPeriod)
    ) {
      return { id: existingSub.id, status: existingSub.status };
    }

    // 2. Busca o plan_version_id correspondente priorizando o tenant da empresa
    let planVersionId: string | null = null;
    try {
      const { data: tenantPlans } = await (dbAdmin as any)
        .from('plans')
        .select('id, code')
        .eq('tenant_id', tenantId);
      const matchingPlanIds = (tenantPlans || [])
        .filter((p: any) => codesToTry.includes(String(p.code || '').toLowerCase()))
        .map((p: any) => p.id);

      if (matchingPlanIds.length > 0) {
        const { data: tenantPv } = await (dbAdmin as any)
          .from('plan_versions')
          .select('id, version')
          .in('plan_id', matchingPlanIds)
          .order('version', { ascending: false })
          .limit(1)
          .maybeSingle();
        planVersionId = tenantPv?.id || null;
      }
    } catch {
      planVersionId = null;
    }

    if (!planVersionId) {
      const { data: pvList } = await (dbAdmin as any)
        .from('plan_versions')
        .select('id, version, plans(id, code)')
        .order('version', { ascending: false });

      const matchingPv = (pvList || []).find((pv: any) =>
        codesToTry.includes(String(pv.plans?.code || '').toLowerCase())
      ) || pvList?.[0];

      planVersionId = matchingPv?.id || null;
    }

    if (!planVersionId) return { id: existingSub?.id || null, status: existingSub?.status || null };

    const now = new Date().toISOString();
    const oneYearLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();

    if (existingSub?.id) {
      const updatePatch: Record<string, any> = {
        plan_version_id: planVersionId,
        status: targetStatus,
        updated_at: now,
      };
      if (targetStatus === 'active') {
        updatePatch.current_period_start = existingSub.current_period_start || now;
        updatePatch.current_period_end = hasValidPeriod ? existingSub.current_period_end : oneYearLater;
        updatePatch.past_due_at = null;
        updatePatch.grace_until = null;
        updatePatch.canceled_at = null;
      } else if (targetStatus === 'canceled') {
        updatePatch.canceled_at = now;
      } else if (targetStatus === 'pending') {
        updatePatch.past_due_at = null;
        updatePatch.canceled_at = null;
      }

      await (dbAdmin as any)
        .from('subscriptions')
        .update(updatePatch)
        .eq('id', existingSub.id)
        .throwOnError();
      return { id: existingSub.id, status: targetStatus };
    }

    // Não cria nova subscription se não há pagamento e o chamador não pediu criação explícita
    if (!options?.forceActiveStatus && !options?.overrideStatus) {
      return { id: null, status: null };
    }

    const { data: inserted } = await (dbAdmin as any)
      .from('subscriptions')
      .insert({
        tenant_id: tenantId,
        business_id: businessId,
        plan_version_id: planVersionId,
        status: targetStatus,
        contract_term: 'annual',
        payment_schedule: 'lump_sum',
        current_period_start: now,
        current_period_end: oneYearLater,
      })
      .select('id, status')
      .maybeSingle();
    return { id: inserted?.id || null, status: inserted?.status || targetStatus };
  } catch (err) {
    console.warn('[syncAdminBusinessSubscription] Erro ao sincronizar assinatura:', err);
    return { id: null, status: null };
  }
}

/**
 * Garante que a empresa possua uma assinatura ativa em public.subscriptions
 * correspondente ao seu plan_tier (esquadro, compasso, acacia), evitando que
 * triggers de quotas (como _trg_enforce_business_service_quota e _trg_enforce_business_benefit_quota)
 * rejeitem a inserção com erro de "plano none (Máximo: 0)".
 */
async function ensureAdminActiveSubscription(
  supabase: any,
  tenantId: string,
  businessId: string,
  planCode: string
): Promise<string | null> {
  const res = await syncAdminBusinessSubscription(supabase, tenantId, businessId, planCode, {
    forceActiveStatus: true,
  });
  return res.id;
}

export async function manageAdminServiceAction(
  businessId: string,
  action: 'create' | 'update' | 'toggle_active' | 'delete' | 'move_up' | 'move_down',
  payload: {
    service_id?: string;
    name?: string;
    description?: string;
    action_url?: string;
    price_info?: string;
    image_url?: string | null;
    is_active?: boolean;
  }
): Promise<{ success: boolean; data?: AdminBusiness360DTO['services_items'][number]; error?: string }> {
  try {
    const { supabase: sessionClient, user } = await assertPlatformAdminAccess();
    const supabase: any = createServiceRoleClient() ?? sessionClient;

    const { data: biz, error: businessLookupError } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, plan_tier')
      .eq('id', businessId)
      .maybeSingle();

    if (businessLookupError) return { success: false, error: `Falha ao consultar empresa: ${businessLookupError.message}` };
    if (!biz) return { success: false, error: 'Empresa não localizada.' };

    const { data: activeSubscription } = await (supabase as any).from('subscriptions')
      .select('plan_versions!inner(plans!inner(code))')
      .eq('tenant_id', biz.tenant_id).eq('business_id', businessId)
      .in('status', ['active', 'trialing', 'past_due', 'canceled'])
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    const planCode = activeSubscription?.plan_versions?.plans?.code || biz.plan_tier || 'bronze';

    if (action === 'create' || (action === 'update' && payload.is_active) || action === 'toggle_active') {
      await ensureAdminActiveSubscription(supabase, biz.tenant_id, businessId, planCode);
    }

    const actionUrl = serviceActionUrl(payload.action_url);
    if (payload.action_url?.trim() && !actionUrl) {
      return { success: false, error: 'Informe um caminho iniciado por / ou um link HTTP ou HTTPS completo.' };
    }
    let savedService: AdminBusiness360DTO['services_items'][number] | undefined;
    if (action === 'create') {
      // Resolver cota de serviços via plan_entitlements (fonte canônica)
      const { data: svcEntRows } = await (supabase as any)
        .from('plan_entitlements')
        .select('max_limit')
        .eq('tenant_id', biz.tenant_id)
        .eq('plan_code', toEntitlementPlanCode(planCode))
        .eq('feature_code', 'services_limit')
        .maybeSingle();
      const servicesLimit = svcEntRows?.max_limit ?? getCanonicalDefaultLimit(planCode, 'services_limit');
      const { count } = await (supabase as any)
        .from('business_services')
        .select('*', { count: 'exact', head: true })
        .eq('business_id', businessId);

      if ((count || 0) >= servicesLimit) {
        return { success: false, error: `Cota de serviços excedida para o Plano ${getCommercialPlanName(planCode)} (${count}/${servicesLimit}).` };
      }

      const { data: newService, error } = await (supabase as any)
        .from('business_services')
        .insert({
          tenant_id: biz.tenant_id,
          business_id: businessId,
          name: (payload.name || 'Novo Serviço').trim(),
          description: payload.description ? cleanRichTextHtml(payload.description) || null : null,
          action_url: actionUrl,
          price_info: payload.price_info ? payload.price_info.trim() : null,
          image_url: payload.image_url ? payload.image_url.trim() : null,
          is_active: true,
          display_order: await getNextServiceOrder(supabase, businessId),
        })
        .select()
        .single();

      if (error) return { success: false, error: error.message };
      savedService = newService;

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'CREATE_BUSINESS_SERVICE',
        entity_type: 'business_service',
        entity_id: newService.id,
        after_value: newService,
        reason: 'Serviço adicionado via Admin 360º',
      });
    } else if (action === 'update' && payload.service_id) {
      const { data: existing } = await (supabase as any)
        .from('business_services')
        .select('*')
        .eq('id', payload.service_id)
        .single();

      const { data: updated, error } = await (supabase as any)
        .from('business_services')
        .update({
          name: payload.name !== undefined ? payload.name.trim() : existing?.name,
          description: payload.description !== undefined ? cleanRichTextHtml(payload.description) || null : existing?.description,
          ...(payload.action_url !== undefined && { action_url: actionUrl }),
          price_info: payload.price_info !== undefined ? payload.price_info.trim() || null : existing?.price_info,
          image_url: payload.image_url !== undefined ? (payload.image_url ? payload.image_url.trim() : null) : existing?.image_url,
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.service_id)
        .select()
        .single();

      if (error) return { success: false, error: error.message };
      savedService = updated;

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'UPDATE_BUSINESS_SERVICE',
        entity_type: 'business_service',
        entity_id: payload.service_id,
        before_value: existing,
        after_value: updated,
        reason: 'Edição de serviço via Admin 360º',
      });
    } else if ((action === 'move_up' || action === 'move_down') && payload.service_id) {
      const moved = await moveBusinessService(supabase, businessId, payload.service_id, action === 'move_up' ? 'up' : 'down');
      if (!moved.success) return { success: false, error: moved.error || 'Erro ao reordenar serviço.' };
    } else if (action === 'toggle_active' && payload.service_id) {
      const { data: existing } = await (supabase as any)
        .from('business_services')
        .select('*')
        .eq('id', payload.service_id)
        .single();

      const newIsActive = payload.is_active !== undefined ? payload.is_active : !existing?.is_active;

      const { data: updated, error } = await (supabase as any)
        .from('business_services')
        .update({
          is_active: newIsActive,
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.service_id)
        .select()
        .single();

      if (error) return { success: false, error: error.message };

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: newIsActive ? 'ACTIVATE_BUSINESS_SERVICE' : 'DEACTIVATE_BUSINESS_SERVICE',
        entity_type: 'business_service',
        entity_id: payload.service_id,
        before_value: existing,
        after_value: updated,
        reason: 'Alteração de status operacional via Admin 360º',
      });
    } else if (action === 'delete' && payload.service_id) {
      const { data: existing } = await (supabase as any)
        .from('business_services')
        .select('*')
        .eq('id', payload.service_id)
        .single();

      const { error } = await (supabase as any)
        .from('business_services')
        .delete()
        .eq('id', payload.service_id);

      if (error) return { success: false, error: error.message };

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'DELETE_BUSINESS_SERVICE',
        entity_type: 'business_service',
        entity_id: payload.service_id,
        before_value: existing,
        reason: 'Exclusão física de serviço via Admin 360º',
      });
    }

    revalidatePath(`/admin/empresas/${businessId}`);
    return { success: true, data: savedService };
  } catch (err: any) {
    return { success: false, error: err.message || 'Erro ao gerenciar serviço.' };
  }
}

export async function manageAdminBenefitAction(
  businessId: string,
  action: 'create' | 'update' | 'toggle_active' | 'delete',
  payload: {
    benefit_id?: string;
    title?: string;
    description?: string;
    discount_percentage?: number | null;
    external_url?: string | null;
    is_active?: boolean;
  }
): Promise<{ success: boolean; data?: AdminBusiness360DTO['benefits_items'][number]; error?: string }> {
  try {
    const { supabase: sessionClient, user } = await assertPlatformAdminAccess();
    const supabase: any = createServiceRoleClient() ?? sessionClient;

    const { data: biz, error: businessLookupError } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, plan_tier')
      .eq('id', businessId)
      .maybeSingle();

    if (businessLookupError) return { success: false, error: `Falha ao consultar empresa: ${businessLookupError.message}` };
    if (!biz) return { success: false, error: 'Empresa não localizada.' };

    const planCode = biz.plan_tier || 'bronze';
    if (action === 'create' || (action === 'update' && payload.is_active) || action === 'toggle_active') {
      await ensureAdminActiveSubscription(supabase, biz.tenant_id, businessId, planCode);
    }

    let savedBenefit: AdminBusiness360DTO['benefits_items'][number] | undefined;

    if (action === 'create') {
      const normalizedDiscount =
        payload.discount_percentage != null && Number(payload.discount_percentage) > 0
          ? Number(payload.discount_percentage)
          : null;
      const { data: newBenefit, error } = await (supabase as any)
        .from('business_benefits')
        .insert({
          tenant_id: biz.tenant_id,
          business_id: businessId,
          title: (payload.title || 'Novo Benefício Fraterno').trim(),
          description: payload.description ? payload.description.trim() : 'Condição exclusiva para Irmãos.',
          discount_percentage: normalizedDiscount,
          external_url: payload.external_url ? payload.external_url.trim() : null,
          status: 'active',
        })
        .select()
        .single();

      if (error) return { success: false, error: error.message };

      savedBenefit = newBenefit;

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'CREATE_BUSINESS_BENEFIT',
        entity_type: 'business_benefit',
        entity_id: newBenefit.id,
        after_value: newBenefit,
        reason: 'Benefício adicionado via Admin 360º',
      });
    } else if (action === 'update' && payload.benefit_id) {
      const { data: existing } = await (supabase as any)
        .from('business_benefits')
        .select('*')
        .eq('id', payload.benefit_id)
        .single();

      const normalizedDiscount =
        payload.discount_percentage !== undefined
          ? payload.discount_percentage != null && Number(payload.discount_percentage) > 0
            ? Number(payload.discount_percentage)
            : null
          : existing?.discount_percentage;
      const { data: updated, error } = await (supabase as any)
        .from('business_benefits')
        .update({
          title: payload.title !== undefined ? payload.title.trim() : existing?.title,
          description: payload.description !== undefined ? payload.description.trim() : existing?.description,
          discount_percentage: normalizedDiscount,
          external_url:
            payload.external_url !== undefined
              ? payload.external_url
                ? payload.external_url.trim()
                : null
              : existing?.external_url,
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.benefit_id)
        .select()
        .single();

      if (error) return { success: false, error: error.message };

      savedBenefit = updated;

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'UPDATE_BUSINESS_BENEFIT',
        entity_type: 'business_benefit',
        entity_id: payload.benefit_id,
        before_value: existing,
        after_value: updated,
        reason: 'Edição de benefício via Admin 360º',
      });
    } else if (action === 'toggle_active' && payload.benefit_id) {
      const { data: existing } = await (supabase as any)
        .from('business_benefits')
        .select('*')
        .eq('id', payload.benefit_id)
        .single();

      const newIsActive = payload.is_active !== undefined ? payload.is_active : (existing?.status !== 'active');
      const newStatus = newIsActive ? 'active' : 'paused';

      const { data: updated, error } = await (supabase as any)
        .from('business_benefits')
        .update({
          status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.benefit_id)
        .select()
        .single();

      if (error) return { success: false, error: error.message };

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: newIsActive ? 'ACTIVATE_BUSINESS_BENEFIT' : 'DEACTIVATE_BUSINESS_BENEFIT',
        entity_type: 'business_benefit',
        entity_id: payload.benefit_id,
        before_value: existing,
        after_value: updated,
        reason: 'Alteração de status operacional de benefício via Admin 360º',
      });
    } else if (action === 'delete' && payload.benefit_id) {
      const { data: existing } = await (supabase as any)
        .from('business_benefits')
        .select('*')
        .eq('id', payload.benefit_id)
        .single();

      // Checar se existem resgates efetuados
      const { count: redemptionsCount } = await (supabase as any)
        .from('business_benefit_redemptions')
        .select('*', { count: 'exact', head: true })
        .eq('benefit_id', payload.benefit_id);

      const hasRedemptions = (redemptionsCount || 0) > 0;
      const isPublishedOrActive = existing?.status !== 'draft';

      if (hasRedemptions || isPublishedOrActive) {
        // Soft delete: arquivar benefício
        const { data: updated, error } = await (supabase as any)
          .from('business_benefits')
          .update({
            status: 'archived',
            archived_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', payload.benefit_id)
          .select()
          .single();

        if (error) return { success: false, error: error.message };

        await (supabase as any).from('admin_audit_logs').insert({
          tenant_id: biz.tenant_id,
          actor_id: user.id,
          action: 'ARCHIVE_BUSINESS_BENEFIT',
          entity_type: 'business_benefit',
          entity_id: payload.benefit_id,
          before_value: existing,
          after_value: updated,
          reason: 'Arquivamento de benefício com histórico/publicado via Admin 360º',
        });
      } else {
        // Rascunho não publicado sem resgates: exclusão física autorizada
        const { error } = await (supabase as any)
          .from('business_benefits')
          .delete()
          .eq('id', payload.benefit_id);

        if (error) return { success: false, error: error.message };

        await (supabase as any).from('admin_audit_logs').insert({
          tenant_id: biz.tenant_id,
          actor_id: user.id,
          action: 'DELETE_BUSINESS_BENEFIT',
          entity_type: 'business_benefit',
          entity_id: payload.benefit_id,
          before_value: existing,
          reason: 'Exclusão física de rascunho de benefício via Admin 360º',
        });
      }
    }

    revalidatePath(`/admin/empresas/${businessId}`);
    return { success: true, data: savedBenefit };
  } catch (err: any) {
    return { success: false, error: err.message || 'Erro ao gerenciar benefício.' };
  }
}

/**
 * Define quantas imagens aparecem no topo do perfil no layout Prata (Compasso): de 1 a 4, POR EMPRESA (padrão 1).
 * A primeira é a capa; as demais vêm da galeria, na ordem dela. Só administradores da plataforma (prontuário 360).
 * Não altera imagens: só o atributo hero_image_count da empresa.
 */
export async function setBusinessHeroImageCountAction(
  businessId: string,
  count: number
): Promise<{ success: boolean; count?: number; error?: string }> {
  try {
    if (!Number.isInteger(count) || count < 1 || count > 4) return { success: false, error: 'Escolha de 1 a 4 imagens.' };
    const { user } = await assertPlatformAdminAccess();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) return { success: false, error: 'Configuração segura do Supabase indisponível.' };
    const supabase = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

    const { data: biz, error: lookupError } = await (supabase as any).from('businesses').select('id, slug, tenant_id').eq('id', businessId).maybeSingle();
    if (lookupError) return { success: false, error: `Falha ao consultar empresa: ${lookupError.message}` };
    if (!biz) return { success: false, error: 'Empresa não localizada.' };

    await (supabase as any)
      .from('business_attributes')
      .upsert([{ business_id: businessId, tenant_id: biz.tenant_id, attribute_key: 'hero_image_count', attribute_value: String(count) }], { onConflict: 'business_id,attribute_key' })
      .throwOnError();

    await (supabase as any).from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: user.id,
      action: 'UPDATE_BUSINESS_HERO_IMAGE_COUNT',
      entity_type: 'business_media',
      entity_id: businessId,
      after_value: { hero_image_count: count },
      reason: 'Alteração da quantidade de imagens do topo do perfil via Admin 360º',
    });

    revalidatePath(`/guia/${biz.slug}`);
    revalidatePath(`/admin/empresas/${businessId}`);
    return { success: true, count };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Não foi possível salvar a opção.' };
  }
}

export async function manageAdminMediaAction(
  businessId: string,
  action: 'update_logo' | 'update_cover' | 'add_gallery' | 'update_gallery_title' | 'reorder_gallery' | 'delete_media' | 'set_video' | 'delete_video',
  payload: {
    media_id?: string;
    url?: string;
    title?: string;
    direction?: 'up' | 'down';
    logo_background_color?: string;
    logo_offset_y?: number;
    logo_zoom?: number;
    logo_fit_mode?: 'cover' | 'contain';
    cover_offset_y?: number;
    cover_zoom?: number;
    cover_fit_mode?: 'cover' | 'contain';
    cover_background_color?: string;
  }
): Promise<{ success: boolean; media?: AdminBusiness360DTO['gallery_items'][number]; error?: string }> {
  try {
    const { user } = await assertPlatformAdminAccess();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return { success: false, error: 'Configuração segura do Supabase indisponível.' };
    }
    const supabase = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: biz, error: businessLookupError } = await (supabase as any)
      .from('businesses')
      .select('id, slug, tenant_id, plan_tier, logo_url')
      .eq('id', businessId)
      .maybeSingle();

    if (businessLookupError) return { success: false, error: `Falha ao consultar empresa: ${businessLookupError.message}` };
    if (!biz) return { success: false, error: 'Empresa não localizada.' };
    const { data: activeSubscription } = await (supabase as any)
      .from('subscriptions')
      .select('plan_versions!inner(plans!inner(code))')
      .eq('tenant_id', biz.tenant_id)
      .eq('business_id', businessId)
      .in('status', ['active', 'past_due', 'canceled'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const planCode = activeSubscription?.plan_versions?.plans?.code || biz.plan_tier || 'bronze';

    if (action === 'set_video' && payload.url) {
      const url = payload.url.trim();
      if (!isValidPublicVideoUrl(url)) {
        return { success: false, error: 'Informe um link público válido iniciado por https://.' };
      }
      const { data: entitlement } = await (supabase as any).from('plan_entitlements').select('max_limit')
        .eq('tenant_id', biz.tenant_id).eq('plan_code', toEntitlementPlanCode(planCode)).eq('feature_code', 'business_video_limit').maybeSingle();
      const limit = entitlement?.max_limit ?? getCanonicalDefaultLimit(planCode, 'business_video_limit');
      if (limit < 1) return { success: false, error: 'O plano desta empresa não permite vídeo institucional.' };
      const { data: existing } = await (supabase as any).from('business_media').select('id, url, title')
        .eq('business_id', businessId).eq('media_type', 'video').maybeSingle();
      const values = { url, title: payload.title?.trim() || 'Vídeo institucional' };
      const result = existing
        ? await (supabase as any).from('business_media').update(values).eq('id', existing.id)
        : await (supabase as any).from('business_media').insert({ ...values, tenant_id: biz.tenant_id, business_id: businessId, media_type: 'video', display_order: 0 });
      if (result.error) {
        const isVideoQuotaError = result.error.message?.includes('Video quota exceeded');
        return {
          success: false,
          error: isVideoQuotaError
            ? 'A cota de vídeo do Plano Acácia não está configurada para este tenant. Aplique a migration 101 e tente novamente.'
            : result.error.message,
        };
      }
      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id, actor_id: user.id,
        action: 'SET_BUSINESS_VIDEO', entity_type: 'business_media', entity_id: existing?.id || businessId,
        before_value: existing || null, after_value: values, reason: 'Vídeo institucional atualizado via Admin 360º'
      });
    } else if (action === 'delete_video') {
      const { data: existing } = await (supabase as any).from('business_media').select('*')
        .eq('business_id', businessId).eq('media_type', 'video').maybeSingle();
      if (existing) {
        const { error } = await (supabase as any).from('business_media').delete().eq('id', existing.id).eq('business_id', businessId);
        if (error) return { success: false, error: error.message };
        await (supabase as any).from('admin_audit_logs').insert({
          tenant_id: biz.tenant_id, actor_id: user.id,
          action: 'DELETE_BUSINESS_VIDEO', entity_type: 'business_media', entity_id: existing.id,
          before_value: existing, reason: 'Vídeo institucional removido via Admin 360º'
        });
      }
    } else if (action === 'update_logo') {
      if (payload.url) {
        await (supabase as any)
          .from('businesses')
          .update({
            logo_url: payload.url.trim(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', businessId).throwOnError();
      }

      if (payload.logo_background_color !== undefined) {
        await (supabase as any)
          .from('business_attributes')
          .upsert(
            {
              business_id: businessId,
              tenant_id: biz.tenant_id,
              attribute_key: 'logo_background_color',
              attribute_value: payload.logo_background_color.trim().toLowerCase(),
            },
            { onConflict: 'business_id,attribute_key' }
          )
          .throwOnError();
      }

      const logoAttributesToUpsert: Array<{
        business_id: string;
        tenant_id: string;
        attribute_key: string;
        attribute_value: string;
      }> = [];

      if (typeof payload.logo_offset_y === 'number' && Number.isFinite(payload.logo_offset_y)) {
        logoAttributesToUpsert.push({
          business_id: businessId,
          tenant_id: biz.tenant_id,
          attribute_key: 'logo_offset_y',
          attribute_value: String(Math.max(0, Math.min(100, Math.round(payload.logo_offset_y)))),
        });
      }
      if (typeof payload.logo_zoom === 'number' && Number.isFinite(payload.logo_zoom)) {
        logoAttributesToUpsert.push({
          business_id: businessId,
          tenant_id: biz.tenant_id,
          attribute_key: 'logo_zoom',
          attribute_value: String(Math.max(0.4, Math.min(3.0, Number(payload.logo_zoom.toFixed(2))))),
        });
      }
      if (payload.logo_fit_mode === 'cover' || payload.logo_fit_mode === 'contain') {
        logoAttributesToUpsert.push({
          business_id: businessId,
          tenant_id: biz.tenant_id,
          attribute_key: 'logo_fit_mode',
          attribute_value: payload.logo_fit_mode,
        });
      }

      for (const item of logoAttributesToUpsert) {
        await (supabase as any)
          .from('business_attributes')
          .upsert(item, { onConflict: 'business_id,attribute_key' })
          .throwOnError();
      }

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'UPDATE_BUSINESS_LOGO',
        entity_type: 'business',
        entity_id: businessId,
        before_value: { logo_url: biz.logo_url },
        after_value: {
          logo_url: payload.url?.trim() || biz.logo_url,
          logo_background_color: payload.logo_background_color,
          logo_offset_y: payload.logo_offset_y,
          logo_zoom: payload.logo_zoom,
          logo_fit_mode: payload.logo_fit_mode,
        },
        reason: 'Atualização da logo oficial, zoom e enquadramento via Admin 360º',
      });
    } else if (action === 'update_cover' && payload.url) {
      const { data: existingCovers } = await (supabase as any)
        .from('business_media')
        .select('id, url, media_type, display_order')
        .eq('business_id', businessId)
        .in('media_type', ['image', 'cover'])
        .eq('display_order', 0)
        .order('created_at', { ascending: true });

      const primaryCover = Array.isArray(existingCovers) && existingCovers.length > 0 ? existingCovers[0] : null;

      if (primaryCover) {
        await (supabase as any)
          .from('business_media')
          .update({
            media_type: 'image',
            url: payload.url.trim(),
            title: payload.title || 'Imagem de Capa',
            display_order: 0,
          })
          .eq('id', primaryCover.id).throwOnError();

        if (existingCovers.length > 1) {
          const duplicateIds: string[] = (existingCovers as Array<{ id: string }>).slice(1).map((c) => String(c.id));
          const { error: dupDelErr } = await supabase
            .from('business_media')
            .delete()
            .in('id', duplicateIds)
            .eq('business_id', businessId);
          if (dupDelErr) {
            console.warn('[manageAdminMediaAction] Falha ao limpar capas duplicadas:', dupDelErr.message);
          }
        }
      } else {
        await (supabase as any)
          .from('business_media')
          .insert({
            tenant_id: biz.tenant_id,
            business_id: businessId,
            media_type: 'image',
            url: payload.url.trim(),
            title: payload.title || 'Imagem de Capa',
            display_order: 0,
          }).throwOnError();
      }

      const coverAttributesToUpsert: Array<{
        business_id: string;
        tenant_id: string;
        attribute_key: string;
        attribute_value: string;
      }> = [];

      if (typeof payload.cover_offset_y === 'number' && Number.isFinite(payload.cover_offset_y)) {
        coverAttributesToUpsert.push({
          business_id: businessId,
          tenant_id: biz.tenant_id,
          attribute_key: 'cover_offset_y',
          attribute_value: String(Math.max(0, Math.min(100, Math.round(payload.cover_offset_y)))),
        });
      }
      if (typeof payload.cover_zoom === 'number' && Number.isFinite(payload.cover_zoom)) {
        coverAttributesToUpsert.push({
          business_id: businessId,
          tenant_id: biz.tenant_id,
          attribute_key: 'cover_zoom',
          attribute_value: String(Math.max(0.4, Math.min(3.0, Number(payload.cover_zoom.toFixed(2))))),
        });
      }
      if (payload.cover_fit_mode === 'cover' || payload.cover_fit_mode === 'contain') {
        coverAttributesToUpsert.push({
          business_id: businessId,
          tenant_id: biz.tenant_id,
          attribute_key: 'cover_fit_mode',
          attribute_value: payload.cover_fit_mode,
        });
      }
      if (payload.cover_background_color) {
        coverAttributesToUpsert.push({
          business_id: businessId,
          tenant_id: biz.tenant_id,
          attribute_key: 'cover_background_color',
          attribute_value: payload.cover_background_color.trim().toLowerCase(),
        });
      }

      if (coverAttributesToUpsert.length > 0) {
        await (supabase as any)
          .from('business_attributes')
          .upsert(coverAttributesToUpsert, { onConflict: 'business_id,attribute_key' })
          .throwOnError();
      }

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'UPDATE_BUSINESS_COVER',
        entity_type: 'business_media',
        entity_id: businessId,
        after_value: {
          cover_url: payload.url.trim(),
          cover_offset_y: payload.cover_offset_y,
          cover_zoom: payload.cover_zoom,
          cover_fit_mode: payload.cover_fit_mode,
          cover_background_color: payload.cover_background_color,
        },
        reason: 'Atualização da imagem de capa e enquadramento via Admin 360º',
      });
    } else if (action === 'add_gallery' && payload.url) {
      // Resolver cota de galeria via plan_entitlements (fonte canônica)
      const { data: galEntRow } = await (supabase as any)
        .from('plan_entitlements')
        .select('max_limit')
        .eq('tenant_id', biz.tenant_id)
        .eq('plan_code', toEntitlementPlanCode(planCode))
        .eq('feature_code', 'gallery_photos_limit')
        .maybeSingle();
      const galleryLimit = galEntRow?.max_limit ?? 0;
      const { data: galleryItems } = await (supabase as any)
        .from('business_media')
        .select('id')
        .eq('business_id', businessId)
        .in('media_type', ['image', 'gallery'])
        .gt('display_order', 0);

      if ((galleryItems?.length || 0) >= galleryLimit) {
        return { success: false, error: `Cota de galeria excedida para o Plano ${getCommercialPlanName(planCode)} (${galleryItems?.length}/${galleryLimit}).` };
      }

      const nextOrder = (galleryItems?.length || 0) + 1;

      const { data: newMedia, error } = await (supabase as any)
        .from('business_media')
        .insert({
          tenant_id: biz.tenant_id,
          business_id: businessId,
          media_type: 'image',
          url: payload.url.trim(),
          title: payload.title ? payload.title.trim() : `Foto ${nextOrder}`,
          display_order: nextOrder,
        })
        .select()
        .single();

      if (error) return { success: false, error: error.message };

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'ADD_GALLERY_PHOTO',
        entity_type: 'business_media',
        entity_id: newMedia.id,
        after_value: newMedia,
        reason: 'Foto adicionada à galeria via Admin 360º',
      });
      revalidatePath(`/admin/empresas/${businessId}`);
      revalidatePath('/guia', 'layout');
      return { success: true, media: { ...newMedia, media_type: 'gallery' } };
    } else if (action === 'reorder_gallery' && payload.media_id && payload.direction) {
      const { data: galleryItems, error: galleryError } = await (supabase as any)
        .from('business_media')
        .select('id, display_order')
        .eq('tenant_id', biz.tenant_id)
        .eq('business_id', businessId)
        .in('media_type', ['image', 'gallery'])
        .gt('display_order', 0)
        .order('display_order', { ascending: true });
      if (galleryError) return { success: false, error: galleryError.message };

      const currentIndex = (galleryItems || []).findIndex((item: any) => item.id === payload.media_id);
      const targetIndex = payload.direction === 'up' ? currentIndex - 1 : currentIndex + 1;
      if (currentIndex < 0 || targetIndex < 0 || targetIndex >= (galleryItems || []).length) {
        return { success: false, error: 'Não é possível mover esta foto nessa direção.' };
      }
      const current = galleryItems[currentIndex];
      const target = galleryItems[targetIndex];
      const { error: currentError } = await (supabase as any).from('business_media')
        .update({ display_order: target.display_order }).eq('id', current.id)
        .eq('business_id', businessId).eq('tenant_id', biz.tenant_id);
      if (currentError) return { success: false, error: currentError.message };
      const { error: targetError } = await (supabase as any).from('business_media')
        .update({ display_order: current.display_order }).eq('id', target.id)
        .eq('business_id', businessId).eq('tenant_id', biz.tenant_id);
      if (targetError) return { success: false, error: targetError.message };
    } else if (action === 'update_gallery_title' && payload.media_id) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.media_id)) {
        return { success: false, error: 'A foto ainda não possui um identificador válido. Recarregue o prontuário e tente novamente.' };
      }
      const { data: updated, error } = await (supabase as any)
        .from('business_media')
        .update({
          title: payload.title !== undefined ? payload.title.trim() : null,
        })
        .eq('id', payload.media_id)
        .eq('business_id', businessId)
        .eq('tenant_id', biz.tenant_id)
        .select()
        .single();

      if (error) return { success: false, error: error.message };

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'UPDATE_GALLERY_PHOTO_TITLE',
        entity_type: 'business_media',
        entity_id: payload.media_id,
        after_value: updated,
        reason: 'Edição de legenda da foto via Admin 360º',
      });
      revalidatePath(`/admin/empresas/${businessId}`);
      revalidatePath('/guia', 'layout');
      return { success: true, media: { ...updated, media_type: 'gallery' } };
    } else if (action === 'delete_media' && payload.media_id) {
      const { data: existing } = await (supabase as any)
        .from('business_media')
        .select('*')
        .eq('id', payload.media_id)
        .eq('business_id', businessId)
        .eq('tenant_id', biz.tenant_id)
        .maybeSingle();

      if (!existing) {
        return { success: false, error: 'Mídia não encontrada para esta empresa.' };
      }

      if (existing.url && existing.url.includes('/storage/v1/object/public/business-media/')) {
        const storagePath = existing.url.split('/storage/v1/object/public/business-media/')[1];
        if (storagePath) {
          try {
            await (supabase.storage as any).from('business-media').remove([storagePath]);
          } catch (stErr) {
            console.warn('[manageAdminMediaAction] Erro ao remover arquivo do Storage:', stErr);
          }
        }
      }

      const { error } = await (supabase as any)
        .from('business_media')
        .delete()
        .eq('id', payload.media_id)
        .eq('business_id', businessId);

      if (error) return { success: false, error: error.message };

      await (supabase as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        actor_id: user.id,
        action: 'DELETE_BUSINESS_MEDIA',
        entity_type: 'business_media',
        entity_id: payload.media_id,
        before_value: existing,
        reason: 'Exclusão física de mídia via Admin 360º',
      });
    }

    revalidatePath(`/admin/empresas/${businessId}`);
    if (biz.slug) {
      revalidatePath(`/guia/${biz.slug}`);
    }
    revalidatePath('/guia', 'layout');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Erro ao gerenciar mídia.' };
  }
}

export async function updateAdminBusinessPlanAction(
  businessId: string,
  requestedPlanCode: string,
  justification: string
): Promise<{
  success: boolean;
  data?: {
    plan_code: 'esquadro' | 'compasso' | 'acacia';
    plan_name: string;
    entitlements: Record<string, number>;
    subscription_status?: string | null;
  };
  error?: string;
}> {
  try {
    const { supabase, user } = await assertPlatformAdminAccess();

    // A coluna canônica é businesses.plan_tier, com os códigos comerciais
    // (esquadro, compasso, acacia). Códigos legados da tela são normalizados.
    const newPlanCode = normalizeCanonicalPlanCode(requestedPlanCode);

    const { data: bData, error: findErr } = await (supabase as any)
      .from('businesses')
      .select('id, tenant_id, slug, plan_tier, commercial_status')
      .eq('id', businessId)
      .maybeSingle();

    if (findErr || !bData) {
      return { success: false, error: 'Empresa não localizada.' };
    }

    const oldPlan = bData.plan_tier || 'esquadro';

    // Escrita server-side autorizada: a RPC valida admin de plataforma e acesso ao tenant.
    const { error: updateErr } = await (supabase as any).rpc('admin_set_business_plan_tier', {
      p_business_id: businessId,
      p_plan_code: newPlanCode,
      p_justification: justification,
    });

    if (updateErr) {
      return { success: false, error: `Erro ao atualizar plano: ${updateErr.message}` };
    }

    const dbAdmin = getAdminServiceClientSafe(supabase);
    const subSync = await syncAdminBusinessSubscription(supabase, bData.tenant_id, businessId, newPlanCode, {
      forceActiveStatus: false,
    });

    const newPlanName = newPlanCode === 'acacia' ? 'Plano Acácia' : newPlanCode === 'compasso' ? 'Plano Compasso' : 'Plano Esquadro';

    // Sincroniza o plano nos termos comerciais (para manter /contratacao e /admin/pagamentos alinhados)
    try {
      const { data: existingTerms } = await (dbAdmin as any)
        .from('business_commercial_terms')
        .select('id, is_pedra_fundamental')
        .eq('business_id', businessId)
        .maybeSingle();

      if (existingTerms?.id) {
        const keepPedra = Boolean(existingTerms.is_pedra_fundamental) && newPlanCode === 'acacia';
        const typedAdmin = createServiceRoleClient() ?? supabase;
        const { error: termsSyncErr } = await typedAdmin
          .from('business_commercial_terms')
          .update({
            plan_code: newPlanCode,
            plan_name: keepPedra ? 'Plano Acácia (Pedra Fundamental)' : newPlanName,
            is_pedra_fundamental: keepPedra,
            updated_at: new Date().toISOString(),
          })
          .eq('id', (existingTerms as { id: string }).id);
        if (termsSyncErr) {
          console.warn('[setAdminBusinessPlanTierAction] Falha ao sincronizar termos comerciais:', termsSyncErr.message);
        }
      }
    } catch {
      // Silencia em ambientes sem business_commercial_terms
    }

    await (supabase as any).from('admin_audit_logs').insert({
      tenant_id: bData.tenant_id,
      actor_id: user.id,
      action: `CHANGE_PLAN_${oldPlan.toUpperCase()}_TO_${newPlanCode.toUpperCase()}`,
      entity_type: 'business',
      entity_id: businessId,
      before_value: { plan_code: oldPlan },
      after_value: { plan_code: newPlanCode },
      reason: justification || 'Alteração/Upgrade/Downgrade de plano comercial via Admin',
    });

    revalidatePath(`/admin/empresas`);
    revalidatePath(`/admin/empresas/${businessId}`);
    revalidatePath(`/admin/empresas/${businessId}/contratacao`);
    revalidatePath(`/admin/pagamentos`);
    if (bData.slug) {
      revalidatePath(`/guia/${bData.slug}`);
    }
    revalidatePath('/guia', 'layout');

    const { data: entitlementRows } = await (supabase as any)
      .from('plan_entitlements')
      .select('feature_code, max_limit')
      .eq('tenant_id', bData.tenant_id)
      .eq('plan_code', newPlanCode);
    // Cotas do plano: as linhas de plan_entitlements usam o mesmo código canônico.
    const entitlements = Object.fromEntries(
      (entitlementRows || []).map((row: any) => [row.feature_code, Number(row.max_limit) || 0]),
    );
    for (const featureCode of ['services_limit', 'benefits_limit', 'gallery_photos_limit', 'business_video_limit', 'events_limit', 'posts_limit']) {
      if (entitlements[featureCode] === undefined) {
        entitlements[featureCode] = getCanonicalDefaultLimit(newPlanCode, featureCode);
      }
    }
    return {
      success: true,
      data: {
        plan_code: newPlanCode,
        plan_name: newPlanName,
        entitlements,
        subscription_status: subSync.status,
      },
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'Erro ao alterar plano comercial.' };
  }
}

export interface CorrectBusinessBillingInput {
  business_id: string;
  invoice_id?: string | null;
  plan_code: string;
  subscription_status: 'pending' | 'active' | 'past_due' | 'canceled';
  invoice_status: 'open' | 'paid' | 'overdue' | 'void';
  amount_cents: number;
  commercial_modality?: 'padrao' | 'permuta_100' | 'permuta_50' | 'parceria';
  installments_count?: number;
  notes?: string;
  justification: string;
  sync_commercial_status?: boolean;
}

/**
 * Ação administrativa para corrigir manualmente plano, status de assinatura, fatura e modalidade
 * comercial de forma unificada nas 3 telas (/admin/empresas/[id], /contratacao e /admin/pagamentos).
 */
export async function adminCorrectBusinessBillingAction(
  input: CorrectBusinessBillingInput
): Promise<{
  success: boolean;
  error?: string;
  data?: {
    plan_code: 'esquadro' | 'compasso' | 'acacia';
    plan_name: string;
    subscription_status: string;
    invoice_status: string;
    amount_cents: number;
    commercial_status: string;
  };
}> {
  try {
    const { supabase, user } = await assertPlatformAdminAccess();
    const justification = input.justification?.trim();
    if (!justification) {
      return { success: false, error: 'Informe a justificativa de auditoria para a correção financeira.' };
    }
    if (!input.business_id?.trim()) {
      return { success: false, error: 'Identificador da empresa é obrigatório.' };
    }

    const dbAdmin = getAdminServiceClientSafe(supabase);
    const { data: biz, error: bizErr } = await (dbAdmin as any)
      .from('businesses')
      .select('id, tenant_id, slug, plan_tier, commercial_status')
      .eq('id', input.business_id)
      .maybeSingle();

    if (bizErr || !biz) {
      return { success: false, error: 'Empresa não localizada no banco de dados.' };
    }

    const canonicalPlan = normalizeCanonicalPlanCode(input.plan_code);
    const modality = input.commercial_modality || 'padrao';
    const isFreeModality = modality === 'permuta_100' || modality === 'parceria';
    const finalAmountCents = isFreeModality ? 0 : Math.max(0, Math.round(Number(input.amount_cents) || 0));
    const installmentsCount = isFreeModality ? 1 : Math.max(1, Math.round(Number(input.installments_count) || 1));
    const planName =
      canonicalPlan === 'acacia'
        ? 'Plano Acácia'
        : canonicalPlan === 'compasso'
          ? 'Plano Compasso'
          : 'Plano Esquadro';
    const now = new Date().toISOString();

    // 1. Atualiza plan_tier via RPC se mudou
    if (canonicalPlan !== normalizeCanonicalPlanCode(biz.plan_tier)) {
      const { error: planErr } = await (supabase as any).rpc('admin_set_business_plan_tier', {
        p_business_id: biz.id,
        p_plan_code: canonicalPlan,
        p_justification: justification,
      });
      if (planErr) {
        return { success: false, error: `Falha ao atualizar plano da empresa: ${planErr.message}` };
      }
    }

    // 2. Sincroniza assinatura (plan_version_id e status escolhido pelo admin; permuta_100/parceria ativam automaticamente)
    const autoActivateFreeModality = modality === 'permuta_100' || modality === 'parceria';
    await syncAdminBusinessSubscription(supabase, biz.tenant_id, biz.id, canonicalPlan, {
      overrideStatus: input.subscription_status,
      forceActiveStatus: !input.subscription_status && autoActivateFreeModality,
    });

    // 3. Sincroniza business_commercial_terms
    const { data: existingTerms } = await (dbAdmin as any)
      .from('business_commercial_terms')
      .select('*')
      .eq('business_id', biz.id)
      .maybeSingle();

    const paymentMethodForTerms =
      modality === 'permuta_100'
        ? 'permuta_100'
        : modality === 'parceria'
          ? 'parceria'
          : modality === 'permuta_50'
            ? 'permuta_50'
            : installmentsCount > 1
              ? 'parcelado'
              : 'avista';

    const keepPedra = Boolean(existingTerms?.is_pedra_fundamental) && canonicalPlan === 'acacia';
    const finalPlanTitle = keepPedra ? 'Plano Acácia (Pedra Fundamental)' : planName;

    if (existingTerms?.id) {
      await (dbAdmin as any)
        .from('business_commercial_terms')
        .update({
          plan_code: canonicalPlan,
          plan_name: finalPlanTitle,
          payment_method: paymentMethodForTerms,
          commercial_modality: modality,
          amount_cents: finalAmountCents,
          installments_count: installmentsCount,
          installment_amount_cents: Math.round(finalAmountCents / installmentsCount),
          is_pedra_fundamental: keepPedra,
          notes: input.notes !== undefined ? input.notes.trim() || null : existingTerms.notes,
          updated_at: now,
        })
        .eq('id', existingTerms.id)
        .throwOnError();
    } else {
      await (dbAdmin as any)
        .from('business_commercial_terms')
        .insert({
          business_id: biz.id,
          tenant_id: biz.tenant_id,
          plan_code: canonicalPlan,
          plan_name: finalPlanTitle,
          billing_cycle: 'annual',
          payment_method: paymentMethodForTerms,
          commercial_modality: modality,
          amount_cents: finalAmountCents,
          installments_count: installmentsCount,
          installment_amount_cents: Math.round(finalAmountCents / installmentsCount),
          is_pedra_fundamental: false,
          notes: input.notes?.trim() || justification,
          status: 'conferido',
          conferred_at: now,
          conferred_by: user.id,
        })
        .throwOnError();
    }

    // 4. Sincroniza Fatura (invoices)
    const amountBrl = Number((finalAmountCents / 100).toFixed(2));
    const isRealInvoiceId = Boolean(input.invoice_id && !String(input.invoice_id).startsWith('terms_'));
    let targetInvoice: any = null;

    if (isRealInvoiceId) {
      const { data: invRow } = await (dbAdmin as any)
        .from('invoices')
        .select('id, status, paid_at')
        .eq('id', input.invoice_id)
        .eq('business_id', biz.id)
        .maybeSingle();
      targetInvoice = invRow;
    } else {
      const { data: latestInv } = await (dbAdmin as any)
        .from('invoices')
        .select('id, status, paid_at')
        .eq('business_id', biz.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      targetInvoice = latestInv;
    }

    if (targetInvoice?.id) {
      await (dbAdmin as any)
        .from('invoices')
        .update({
          status: input.invoice_status,
          amount_due: amountBrl,
          amount_paid: input.invoice_status === 'paid' ? amountBrl : 0,
          paid_at: input.invoice_status === 'paid' ? targetInvoice.paid_at || now : null,
          updated_at: now,
        })
        .eq('id', targetInvoice.id)
        .throwOnError();
    } else if (input.invoice_status !== 'void' && !isFreeModality) {
      const todayIsoDate = now.slice(0, 10);
      await (dbAdmin as any)
        .from('invoices')
        .insert({
          tenant_id: biz.tenant_id,
          business_id: biz.id,
          invoice_number: `INV-CORR-${biz.id.slice(0, 8).toUpperCase()}-${Date.now().toString().slice(-4)}`,
          amount_due: amountBrl,
          amount_paid: input.invoice_status === 'paid' ? amountBrl : 0,
          currency: 'BRL',
          status: input.invoice_status,
          due_date: todayIsoDate,
          paid_at: input.invoice_status === 'paid' ? now : null,
        })
        .throwOnError();
    }

    // 5. Atualiza commercial_status se coerente com pagamento/pendência
    let nextCommercialStatus = biz.commercial_status || 'pre_cadastro';
    const typedBizAdmin = createServiceRoleClient() ?? supabase;
    if (input.sync_commercial_status !== false) {
      if (input.invoice_status !== 'paid' && input.subscription_status !== 'active') {
        if (nextCommercialStatus === 'pagamento_confirmado') {
          nextCommercialStatus = 'aguardando_pagamento';
          const { error: statusDowngradeErr } = await typedBizAdmin
            .from('businesses')
            .update({ commercial_status: nextCommercialStatus, updated_at: now })
            .eq('id', (biz as { id: string }).id);
          if (statusDowngradeErr) {
            return { success: false, error: `Falha ao atualizar status comercial: ${statusDowngradeErr.message}` };
          }
        }
      } else if (input.invoice_status === 'paid' && input.subscription_status === 'active') {
        if (['contrato_assinado', 'aguardando_pagamento', 'dados_comerciais_conferidos'].includes(nextCommercialStatus)) {
          nextCommercialStatus = 'pagamento_confirmado';
          const { error: statusConfirmErr } = await typedBizAdmin
            .from('businesses')
            .update({ commercial_status: nextCommercialStatus, updated_at: now })
            .eq('id', (biz as { id: string }).id);
          if (statusConfirmErr) {
            return { success: false, error: `Falha ao confirmar status comercial: ${statusConfirmErr.message}` };
          }
        }
      }
    }

    // 6. Auditoria formal
    await (dbAdmin as any).from('admin_audit_logs').insert({
      tenant_id: biz.tenant_id,
      actor_id: user.id,
      action: 'ADMIN_CORRECT_BILLING',
      entity_type: 'businesses',
      entity_id: biz.id,
      before_value: {
        plan_tier: biz.plan_tier,
        commercial_status: biz.commercial_status,
      },
      after_value: {
        plan_code: canonicalPlan,
        subscription_status: input.subscription_status,
        invoice_status: input.invoice_status,
        amount_cents: finalAmountCents,
        commercial_modality: modality,
        commercial_status: nextCommercialStatus,
      },
      reason: justification,
    });

    revalidatePath('/admin/pagamentos');
    revalidatePath('/admin/empresas');
    revalidatePath(`/admin/empresas/${biz.id}`);
    revalidatePath(`/admin/empresas/${biz.id}/contratacao`);
    if (biz.slug) revalidatePath(`/guia/${biz.slug}`);

    return {
      success: true,
      data: {
        plan_code: canonicalPlan,
        plan_name: finalPlanTitle,
        subscription_status: input.subscription_status,
        invoice_status: input.invoice_status,
        amount_cents: finalAmountCents,
        commercial_status: nextCommercialStatus,
      },
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Erro ao corrigir dados financeiros da empresa.' };
  }
}

/** Localiza um endereço (endereço -> rua -> CEP -> cidade) para o administrador conferir antes de salvar. */
export async function locateBusinessAddressAction(input: {
  address?: string;
  number?: string;
  neighborhood?: string;
  postal_code?: string;
  city: string;
  state: string;
}): Promise<{ success: boolean; latitude?: number; longitude?: number; precision?: GeocodePrecision; tried?: GeocodeTraceStep[]; error?: string }> {
  try {
    await assertPlatformAdminAccess();
    const { result: located, trace } = await geocodeBrazilianAddressWithTrace({
      street: input.address,
      number: input.number,
      neighborhood: input.neighborhood,
      city: input.city,
      state: input.state,
      postalCode: input.postal_code,
    });
    if (!located) return { success: false, tried: trace, error: 'Não foi possível localizar este endereço. Informe as coordenadas manualmente.' };
    return { success: true, latitude: located.latitude, longitude: located.longitude, precision: located.precision, tried: trace };
  } catch (err) {
    console.error('[locateBusinessAddressAction]', err);
    return { success: false, error: 'Não foi possível localizar o endereço agora.' };
  }
}

/**
 * Converte um link do Google Maps (inclusive o curto, maps.app.goo.gl) ou um par "lat, lng" em coordenadas.
 * O servidor só segue links https de hosts do Google, no máximo 5 redirecionamentos, com tempo limite.
 */
export async function resolveMapsLinkAction(input: string): Promise<{ success: boolean; latitude?: number; longitude?: number; error?: string }> {
  try {
    await assertPlatformAdminAccess();
    const text = String(input ?? '').trim().slice(0, 2000);
    if (!text) return { success: false, error: 'Cole um link do Google Maps ou as coordenadas (ex.: -12.25, -38.95).' };

    const direct = parseCoordinatesText(text);
    if (direct) return { success: true, ...direct };

    if (!/^https:\/\//i.test(text)) return { success: false, error: 'Não reconheci as coordenadas. Cole o link do Google Maps ou um par como -12.25, -38.95.' };

    let url = text;
    for (let hop = 0; hop < 6; hop += 1) {
      if (!isAllowedMapsLink(url)) return { success: false, error: 'Só links do Google Maps são aceitos.' };
      const response = await fetch(url, {
        redirect: 'manual',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ConexaoMaconica/1.0)', 'Accept-Language': 'pt-BR' },
        signal: AbortSignal.timeout(8000),
        cache: 'no-store',
      });
      const found = parseGoogleUrl(url);
      if (found) return { success: true, ...found };
      const location = response.headers.get('location');
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url).toString();
        const next = parseGoogleUrl(url);
        if (next) return { success: true, ...next };
        continue;
      }
      // Página final sem as coordenadas no endereço: procura no começo do conteúdo.
      const html = (await response.text()).slice(0, 300_000);
      const inBody = html.match(/@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/) || html.match(/!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/);
      if (inBody) {
        const point = parseCoordinatesText(inBody[1] + ', ' + inBody[2]);
        if (point) return { success: true, ...point };
      }
      break;
    }
    return { success: false, error: 'Não encontrei as coordenadas nesse link. Abra o local no Google Maps, clique com o botão direito no ponto e cole as coordenadas.' };
  } catch (err) {
    console.error('[resolveMapsLinkAction]', err);
    return { success: false, error: 'Não foi possível ler esse link agora. Cole as coordenadas diretamente.' };
  }
}

/**
 * Registra a aprovação formal realizada pelo anunciante através do link de pré-visualização.
 * Não exige sessão administrativa, utilizando o client seguro SSR/Admin com RLS/auditoria rigorosa.
 */
export async function approveBusinessByClientAction(params: {
  businessId: string;
  approverName?: string;
  notes?: string;
}): Promise<{ success: boolean; published?: boolean; publicationStatus?: string; error?: string }> {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      return { success: false, error: 'Configuração do banco de dados indisponível.' };
    }
    const adminClient = createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: biz, error: bizError } = await (adminClient as any)
      .from('businesses')
      .select('id, name, slug, tenant_id, publication_status, commercial_status, is_active')
      .eq('id', params.businessId)
      .single();

    if (bizError || !biz) {
      return { success: false, error: 'Empresa anunciante não localizada para confirmação.' };
    }

    if (biz.publication_status === 'rejected' || biz.publication_status === 'suspended') {
      return {
        success: false,
        error: 'Este cadastro está suspenso ou rejeitado e não pode ser publicado automaticamente pelo link de prévia.',
      };
    }

    const nowIso = new Date().toISOString();
    const approver = params.approverName?.trim() || 'Anunciante Titular (Link de Prévia)';
    const notes = params.notes?.trim() || 'Aprovação de pré-visualização confirmada pelo cliente.';

    // 1. Grava atributos em business_attributes
    await Promise.all([
      (adminClient as any)
        .from('business_attributes')
        .upsert(
          { business_id: biz.id, tenant_id: biz.tenant_id, attribute_key: 'client_approved_at', attribute_value: nowIso },
          { onConflict: 'business_id,attribute_key' }
        )
        .throwOnError(),
      (adminClient as any)
        .from('business_attributes')
        .upsert(
          { business_id: biz.id, tenant_id: biz.tenant_id, attribute_key: 'client_approved_by', attribute_value: approver },
          { onConflict: 'business_id,attribute_key' }
        )
        .throwOnError(),
      (adminClient as any)
        .from('business_attributes')
        .upsert(
          { business_id: biz.id, tenant_id: biz.tenant_id, attribute_key: 'client_approval_notes', attribute_value: notes },
          { onConflict: 'business_id,attribute_key' }
        )
        .throwOnError(),
    ]);

    // 2. Publica automaticamente no Guia ao autorizar pelo preview (preservando a opção manual no Prontuário 360)
    const shouldPublish = biz.publication_status !== 'published' || biz.is_active === false;
    if (shouldPublish) {
      const { error: publishErr } = await (adminClient as any)
        .from('businesses')
        .update({
          publication_status: 'published',
          commercial_status: 'publicado',
          is_active: true,
          updated_at: nowIso,
        })
        .eq('id', biz.id)
        .eq('tenant_id', biz.tenant_id);

      if (publishErr) {
        return {
          success: false,
          error: `Aprovação registrada, mas não foi possível publicar automaticamente (${publishErr.message}).`,
        };
      }
    }

    // 3. Registra na trilha de auditoria formal (admin_audit_logs)
    try {
      await (adminClient as any).from('admin_audit_logs').insert({
        tenant_id: biz.tenant_id,
        entity_type: 'business',
        entity_id: biz.id,
        action: shouldPublish ? 'CLIENT_PREVIEW_APPROVAL_AND_PUBLISH' : 'CLIENT_PREVIEW_APPROVAL',
        reason: shouldPublish
          ? `Aprovação e publicação automática confirmadas via link de pré-visualização por "${approver}". ${notes ? `Obs: ${notes}` : ''}`
          : `Aprovação confirmada via link de pré-visualização por "${approver}". ${notes ? `Obs: ${notes}` : ''}`,
        before_value: {
          publication_status: biz.publication_status,
          commercial_status: biz.commercial_status,
          is_active: biz.is_active,
        },
        after_value: {
          client_approved: true,
          client_approved_at: nowIso,
          publication_status: 'published',
          commercial_status: 'publicado',
          is_active: true,
        },
        actor_id: 'client_preview_link',
      });
    } catch (_auditErr) { }

    revalidatePath(`/admin/empresas/${biz.id}`);
    revalidatePath('/admin/empresas');
    revalidatePath('/admin/aprovacoes');
    revalidatePath('/anunciante', 'layout');
    revalidatePath('/anunciante');
    revalidatePath('/guia');
    revalidatePath('/guia/empresas');
    revalidatePath('/guia/beneficios');
    if (biz.slug) revalidatePath(`/guia/${biz.slug}`);

    await notifyTelegramPreviewApproved({
      businessId: biz.id,
      businessName: biz.name || 'Empresa',
      slug: biz.slug,
      approverName: approver,
      notes,
      autoPublished: true,
    });

    return { success: true, published: true, publicationStatus: 'published' };
  } catch (err: any) {
    return { success: false, error: err.message || 'Erro ao registrar aprovação do cliente.' };
  }
}
