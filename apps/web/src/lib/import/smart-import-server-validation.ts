import { createHash } from 'node:crypto';
import { createClient as createSupabaseAdminClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { assertPlatformAdminAccess } from '@/lib/admin/admin-auth-helper';
import { getCanonicalDefaultLimit, toEntitlementPlanCode } from '@/lib/billing/plans-service';
import { MAX_BUSINESS_CERTIFICATIONS, planAllowsCertifications } from '@/lib/business/certifications';
import { CATEGORY_IMAGE_MAX_BYTES, detectImageFormatFromBytes } from './file-validator';
import {
  isAdvertiserSmartImportEnabled,
  isSmartImportAllowedForPilot,
} from './smart-import-config';
import type { ImportCategory } from './smart-import-types';

export interface VerifiedServerBusinessContext {
  userId: string;
  businessId: string;
  tenantId: string;
  planCode: string;
  hasLogo: boolean;
  hasCover: boolean;
  galleryCount: number;
  galleryLimit: number;
  servicesCount: number;
  servicesLimit: number;
  benefitsCount: number;
  benefitsLimit: number;
  certificationsCount: number;
  certificationsLimit: number;
  certificationsAllowed: boolean;
}

interface UntypedSelectChain<TRow = Record<string, unknown>> {
  eq: (col: string, val: string) => UntypedSelectChain<TRow> & Promise<{ data?: TRow[] | null; count?: number | null; error?: { message: string } | null }>;
}

interface UntypedTableClient {
  from: <TRow = Record<string, unknown>>(table: string) => {
    select: (
      columns: string,
      opts?: { count?: 'exact'; head?: boolean },
    ) => UntypedSelectChain<TRow>;
  };
}

export function getSmartImportAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error('CONFIG_UNAVAILABLE: Configuração segura do servidor indisponível.');
  }
  return createSupabaseAdminClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function verifySmartImportBusinessContext(
  businessId: string,
): Promise<VerifiedServerBusinessContext> {
  if (!isAdvertiserSmartImportEnabled()) {
    throw new Error('FEATURE_DISABLED: Importação inteligente desativada.');
  }

  const { user } = await assertPlatformAdminAccess();
  const cleanBusinessId = (businessId || '').trim();
  if (!cleanBusinessId) {
    throw new Error('INVALID_BUSINESS: Identificador da empresa obrigatório.');
  }
  if (!isSmartImportAllowedForPilot({ businessId: cleanBusinessId, userId: user.id })) {
    throw new Error('PILOT_RESTRICTED: Importação inteligente restrita ao anunciante/administrador do piloto.');
  }

  const adminClient = getSmartImportAdminClient();
  const { data: business, error: bizError } = await adminClient
    .from('businesses')
    .select('id, tenant_id, plan_tier, logo_url')
    .eq('id', cleanBusinessId)
    .maybeSingle();

  if (bizError) {
    throw new Error(`DB_ERROR: Falha ao consultar empresa: ${bizError.message}`);
  }
  if (!business) {
    throw new Error('NOT_FOUND: Empresa não localizada.');
  }

  const { data: activeSubscription } = await adminClient
    .from('subscriptions')
    .select('plan_versions!inner(plans!inner(code))')
    .eq('tenant_id', business.tenant_id)
    .eq('business_id', cleanBusinessId)
    .in('status', ['active', 'trialing', 'past_due', 'canceled'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const subPlanCode = (
    activeSubscription as unknown as {
      plan_versions?: { plans?: { code?: string | null } | null } | null;
    } | null
  )?.plan_versions?.plans?.code;

  const planCode = subPlanCode || business.plan_tier || 'bronze';
  const entPlanCode = toEntitlementPlanCode(planCode);
  const untypedClient = adminClient as unknown as UntypedTableClient;

  const [entRes, mediaRes, certRes, svcRes, benRes] = await Promise.all([
    untypedClient
      .from<{ feature_code?: string; max_limit?: number }>('plan_entitlements')
      .select('feature_code, max_limit')
      .eq('tenant_id', business.tenant_id)
      .eq('plan_code', entPlanCode),
    adminClient
      .from('business_media')
      .select('id, media_type, display_order')
      .eq('tenant_id', business.tenant_id)
      .eq('business_id', cleanBusinessId),
    untypedClient
      .from('business_certifications')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', business.tenant_id)
      .eq('business_id', cleanBusinessId),
    untypedClient
      .from('business_services')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', business.tenant_id)
      .eq('business_id', cleanBusinessId),
    untypedClient
      .from('business_benefits')
      .select('id', { count: 'exact', head: true })
      .eq('tenant_id', business.tenant_id)
      .eq('business_id', cleanBusinessId),
  ]);

  const entMap: Record<string, number> = {};
  for (const row of entRes.data || []) {
    if (row.feature_code && typeof row.max_limit === 'number') {
      entMap[row.feature_code] = row.max_limit;
    }
  }

  const mediaRows = (mediaRes.data || []) as Array<{
    id: string;
    media_type: string;
    display_order: number | null;
  }>;
  const hasCover = mediaRows.some(
    (m) => m.media_type === 'cover' || (m.media_type === 'image' && (m.display_order ?? 0) === 0),
  );
  const galleryCount = mediaRows.filter(
    (m) => m.media_type === 'image' && (m.display_order ?? 0) > 0,
  ).length;

  return {
    userId: user.id,
    businessId: cleanBusinessId,
    tenantId: business.tenant_id,
    planCode,
    hasLogo: Boolean(business.logo_url),
    hasCover,
    galleryCount,
    galleryLimit: entMap['gallery_photos_limit'] ?? getCanonicalDefaultLimit(planCode, 'gallery_photos_limit'),
    servicesCount: svcRes.count ?? 0,
    servicesLimit: entMap['services_limit'] ?? getCanonicalDefaultLimit(planCode, 'services_limit'),
    benefitsCount: benRes.count ?? 0,
    benefitsLimit: entMap['benefits_limit'] ?? getCanonicalDefaultLimit(planCode, 'benefits_limit'),
    certificationsCount: certRes.count ?? 0,
    certificationsLimit: MAX_BUSINESS_CERTIFICATIONS,
    certificationsAllowed: planAllowsCertifications(planCode),
  };
}

export async function validateUploadedImageOnServer(
  file: File,
  category: ImportCategory,
): Promise<{ bytes: Uint8Array; sha256: string; format: 'png' | 'jpeg' | 'webp' }> {
  if (!(file instanceof File) || file.size <= 0) {
    throw new Error('INVALID_FILE: Arquivo inválido ou vazio.');
  }

  const maxBytes = CATEGORY_IMAGE_MAX_BYTES[category] ?? 5 * 1024 * 1024;
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`FILE_TOO_LARGE: Arquivo excede o limite de ${maxMb} MB para ${category}.`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const format = detectImageFormatFromBytes(bytes);
  if (!format) {
    throw new Error('INVALID_IMAGE_SIGNATURE: Assinatura binária inválida (use PNG, JPG ou WebP).');
  }

  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { bytes, sha256, format };
}
