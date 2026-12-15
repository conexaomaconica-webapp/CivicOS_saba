import { NextResponse } from 'next/server';
import { createServerSideClient } from '@/lib/supabase/server';
import { getRequestHost } from '@/lib/tenant/tenant-policy';
import { resolveSearchQuery } from '@/lib/directory/normalize-search';
import { resolveCanonicalViewsCountsMap } from '@/lib/analytics/canonical-views-reader';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const rawQ = searchParams.get('q')?.trim() || '';
    const city = searchParams.get('city')?.trim() || null;
    const cat = searchParams.get('cat')?.trim() || null;
    const limit = Math.min(12, Math.max(1, Number(searchParams.get('limit') || 6) || 6));

    const supabase = await createServerSideClient();
    const host = await getRequestHost();

    const resolvedQ = resolveSearchQuery(rawQ);

    if (!resolvedQ && !city && !cat) return NextResponse.json({ items: [], total: 0 });

    // These public projections are ahead of the generated Supabase type snapshot.
    const publicSearch = supabase as unknown as {
      rpc: (
        name: 'public_businesses_search' | 'public_business_responsibles',
        args: Record<string, unknown>,
      ) => PromiseLike<{ data: unknown; error: unknown }>;
    };
    const { data, error } = await publicSearch.rpc('public_businesses_search', {
      p_host: host,
      p_query: resolvedQ || undefined,
      p_city: city || undefined,
      p_category_slug: cat || undefined,
      p_sort: 'relevance',
      p_page: 1,
      p_page_size: limit,
      p_origin: 'live_search',
    });
    if (error) {
      throw error instanceof Error ? error : new Error('Erro ao consultar live search');
    }

    const payload = data as { items?: Array<Record<string, unknown>>; total?: number } | null;
    const rows = Array.isArray(payload?.items) ? payload.items : [];
    const slugs = rows.flatMap((row) => typeof row.slug === 'string' ? [row.slug] : []);
    const responsibleResult = slugs.length
      ? await Promise.resolve(publicSearch.rpc('public_business_responsibles', { p_host: host, p_slugs: slugs }))
          .catch(() => null)
      : null;
    const publicNames = responsibleResult?.data as Record<string, { name?: string; community_label?: string }> | null;
    const businessIds = rows.flatMap((row) => typeof row.id === 'string' ? [row.id] : []);
    const views = businessIds.length
      ? await resolveCanonicalViewsCountsMap(businessIds, supabase).catch((): Record<string, number> => ({}))
      : {};
    const items = rows.map((row) => ({
      ...(typeof row.id === 'string' && typeof views[row.id] === 'number' ? { views_count: views[row.id] } : {}),
      id: row.id,
      slug: row.slug,
      name: row.name,
      logo_url: row.logo_url,
      category_name: row.category_name,
      city: row.city,
      state: row.state,
      is_verified: row.is_verified,
      is_founder: row.is_founder,
      is_pedra_fundamental: row.is_pedra_fundamental,
      effective_plan_code: row.effective_plan_code,
      responsible_name: typeof row.slug === 'string' ? publicNames?.[row.slug]?.name ?? null : null,
      responsible_label: typeof row.slug === 'string' ? publicNames?.[row.slug]?.community_label ?? null : null,
      reference_mason_name: null,
    }));
    return NextResponse.json({ items, total: payload?.total ?? items.length });
  } catch (error) {
    console.error('Erro no endpoint de live search:', error);
    return NextResponse.json({ items: [], total: 0 }, { status: 500 });
  }
}
