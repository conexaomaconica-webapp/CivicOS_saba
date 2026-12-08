import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { fetchTenantPlans } from '@/lib/billing/plans-service';
import {
  EXPANSION_DEMO_PARTNERS,
  EXPANSION_PLANS_PREVIEW,
  type ExpansionEditorialOverrides,
  type ExpansionPartnerFixture,
  type ExpansionPlanPreview,
} from './expansion-config';

const SEAL_MAP: Record<'bronze' | 'prata' | 'ouro', { sealSrc: string; sealAlt: string }> = {
  bronze: { sealSrc: '/selos/plano-esquadro.webp', sealAlt: 'Selo Oficial Plano Esquadro' },
  prata: { sealSrc: '/selos/plano-compasso.webp', sealAlt: 'Selo Oficial Plano Compasso' },
  ouro: { sealSrc: '/selos/plano-acacia.webp', sealAlt: 'Selo Oficial Plano Acácia' },
};

/**
 * Carrega planos públicos a partir da fonte canônica (`plan_payment_rules` via `fetchTenantPlans`),
 * com fallback seguro para `EXPANSION_PLANS_PREVIEW` em ambientes sem banco local.
 */
export async function loadExpansionPublicPlans(): Promise<ExpansionPlanPreview[]> {
  try {
    const supabase = await createServerSideClient();
    const commercialPlans = await fetchTenantPlans(supabase);
    if (!commercialPlans || commercialPlans.length === 0) {
      return EXPANSION_PLANS_PREVIEW;
    }

    const mapped: ExpansionPlanPreview[] = commercialPlans.map((plan) => {
      const seal = SEAL_MAP[plan.tier];
      const installmentsMax = plan.installmentsMax ?? 12;
      const annualPriceCents = plan.annualPriceCents;
      const pixPriceCents = plan.pixPriceCents ?? plan.payInFullCents ?? annualPriceCents;
      const installmentValueCents =
        plan.installmentValueCents ??
        (installmentsMax > 0 ? Math.round((plan.installmentTotalCents ?? annualPriceCents) / installmentsMax) : annualPriceCents);
      return {
        tier: plan.tier,
        name: plan.name,
        tagline: plan.tagline,
        sealSrc: seal.sealSrc,
        sealAlt: seal.sealAlt,
        highlighted: plan.tier === 'ouro' || Boolean(plan.isPopular),
        summary: `Plano anual (${installmentsMax}x) conforme condições vigentes na plataforma.`,
        annualPriceCents,
        pixPriceCents,
        installmentValueCents,
        installmentsMax,
      };
    });

    const order: Record<'prata' | 'ouro' | 'bronze', number> = {
      prata: 0,
      ouro: 1,
      bronze: 2,
    };
    return mapped.sort((a, b) => order[a.tier] - order[b.tier]);
  } catch {
    return EXPANSION_PLANS_PREVIEW;
  }
}

/**
 * Carrega parceiros elegíveis (empresas ativas e publicadas com reconhecimento Pedra Fundamental),
 * expondo exclusivamente campos públicos não sensíveis.
 */
export async function loadExpansionEligiblePartners(
  isDemoEnvironment: boolean,
): Promise<ExpansionPartnerFixture[]> {
  try {
    let db: any = null;
    try {
      db = createServiceRoleClient();
    } catch {
      db = null;
    }
    if (!db) {
      db = await createServerSideClient();
    }

    const fetchLogoColors = async (ids: string[]): Promise<Map<string, string>> => {
      const colorMap = new Map<string, string>();
      if (ids.length === 0) return colorMap;
      try {
        const { data: attrRows } = await db
          .from('business_attributes')
          .select('business_id, attribute_key, attribute_value')
          .in('business_id', ids)
          .in('attribute_key', ['logo_background_color', 'logo_bg_color']);
        if (Array.isArray(attrRows)) {
          for (const attr of attrRows as Array<{ business_id?: string; attribute_value?: string }>) {
            if (attr?.business_id && typeof attr.attribute_value === 'string' && attr.attribute_value.trim()) {
              colorMap.set(attr.business_id, attr.attribute_value.trim());
            }
          }
        }
      } catch {
        // Opcional em ambientes/mocks sem tabela business_attributes
      }
      return colorMap;
    };

    // business_recognitions ainda não consta em database.types.ts (mesmo padrão de institutional-recognitions.ts)
    const { data: recRows, error: recErr } = await db
      .from('business_recognitions')
      .select('business_id')
      .eq('recognition_key', 'pedra_fundamental')
      .eq('is_active', true)
      .limit(48);

    if (!recErr && Array.isArray(recRows) && recRows.length > 0) {
      const businessIds = (recRows as Array<{ business_id?: string | null }>)
        .map((r) => r.business_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      if (businessIds.length > 0) {
        const { data: bizRows, error: bizErr } = await db
          .from('businesses')
          .select('id, name, slug, category, description, logo_url, is_active, publication_status')
          .in('id', businessIds)
          .eq('is_active', true)
          .eq('publication_status', 'published')
          .order('name', { ascending: true })
          .limit(24);

        if (!bizErr && Array.isArray(bizRows) && bizRows.length > 0) {
          const validRows = (bizRows as any[]).filter(
            (row) => typeof row.name === 'string' && typeof row.slug === 'string',
          );
          const colorMap = await fetchLogoColors(validRows.map((r) => String(r.id)));
          return validRows.map((row) => ({
            id: row.id,
            name: row.name,
            city: 'Brasil',
            category: row.category || 'Parceiro Pedra Fundamental',
            slug: row.slug as string,
            logoUrl: row.logo_url ?? null,
            logoBackgroundColor: colorMap.get(String(row.id)) ?? null,
            shortDescription: row.description ? String(row.description).slice(0, 200) : null,
            isDemoFixture: false,
          }));
        }
      }
    }

    // Fallback idêntico ao guia-home.tsx quando business_recognitions não retornar linhas
    const { data: flagRows, error: flagErr } = await db
      .from('businesses')
      .select('id, name, slug, category, description, logo_url')
      .eq('is_pedra_fundamental', true)
      .eq('is_active', true)
      .eq('publication_status', 'published')
      .order('name', { ascending: true })
      .limit(24);

    if (!flagErr && Array.isArray(flagRows) && flagRows.length > 0) {
      const validRows = (flagRows as any[]).filter(
        (row) => typeof row.name === 'string' && typeof row.slug === 'string',
      );
      const colorMap = await fetchLogoColors(validRows.map((r) => String(r.id)));
      return validRows.map((row) => ({
        id: row.id,
        name: row.name,
        city: 'Brasil',
        category: row.category || 'Parceiro Pedra Fundamental',
        slug: row.slug as string,
        logoUrl: row.logo_url ?? null,
        logoBackgroundColor: colorMap.get(String(row.id)) ?? null,
        shortDescription: row.description ? String(row.description).slice(0, 200) : null,
        isDemoFixture: false,
      }));
    }
  } catch {
    // Fallback controlado abaixo
  }

  return isDemoEnvironment ? EXPANSION_DEMO_PARTNERS : [];
}

export async function loadExpansionEditorialOverrides(
  regionSlug = 'expansao-bahia',
): Promise<ExpansionEditorialOverrides | null> {
  try {
    const db = createServiceRoleClient() as any;
    const { data, error } = await db
      .from('expansion_regions')
      .select('editorial_config')
      .eq('slug', regionSlug)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data?.editorial_config || typeof data.editorial_config !== 'object') {
      return null;
    }

    const cfg = data.editorial_config as Record<string, unknown>;
    return {
      heroVideoUrl: typeof cfg.heroVideoUrl === 'string' && cfg.heroVideoUrl.trim() ? cfg.heroVideoUrl.trim() : undefined,
      conceptualMapImageUrl:
        typeof cfg.conceptualMapImageUrl === 'string' && cfg.conceptualMapImageUrl.trim()
          ? cfg.conceptualMapImageUrl.trim()
          : undefined,
      officialPdfUrl:
        typeof cfg.officialPdfUrl === 'string' && cfg.officialPdfUrl.trim() ? cfg.officialPdfUrl.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export async function loadExpansionPublicData(isDemoEnvironment: boolean, regionSlug = 'expansao-bahia') {
  const [plans, partners, editorialOverrides] = await Promise.all([
    loadExpansionPublicPlans(),
    loadExpansionEligiblePartners(isDemoEnvironment),
    loadExpansionEditorialOverrides(regionSlug),
  ]);
  return { plans, partners, editorialOverrides };
}
