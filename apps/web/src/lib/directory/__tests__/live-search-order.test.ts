import { beforeEach, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/directory/live-search/route';

const { rpc, views } = vi.hoisted(() => ({ rpc: vi.fn(), views: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSideClient: async () => ({ rpc }) }));
vi.mock('@/lib/tenant/tenant-policy', () => ({ getRequestHost: async () => 'tenant.example.test' }));
vi.mock('@/lib/analytics/canonical-views-reader', () => ({ resolveCanonicalViewsCountsMap: views }));

beforeEach(() => vi.resetAllMocks());

it('preserves server ordering and totals while enriching canonical views', async () => {
  rpc.mockResolvedValueOnce({
    data: { items: [
      { id: 'service-match', slug: 'alpha', name: 'Alpha', sql_rank: 1 },
      { id: 'name-match', slug: 'beta', name: 'Inventário Beta', sql_rank: 2 },
    ], total: 25 },
    error: null,
  }).mockResolvedValueOnce({
    data: { alpha: { name: 'Responsável fictício', community_label: 'Representante' } }, error: null,
  });
  views.mockResolvedValue({ 'service-match': 17 });

  const response = await GET(new Request('https://tenant.example.test/api/directory/live-search?q=Invent%C3%A1rio'));
  const data = await response.json();
  expect(response.status).toBe(200);
  expect(data.total).toBe(25);
  expect(data.items.map((item: { id: string }) => item.id)).toEqual(['service-match', 'name-match']);
  expect(data.items[0]).toMatchObject({ views_count: 17, responsible_name: 'Responsável fictício' });
  expect(data.items[0]).not.toHaveProperty('sql_rank');
  expect(rpc).toHaveBeenNthCalledWith(1, 'public_businesses_search', expect.objectContaining({
    p_host: 'tenant.example.test', p_sort: 'relevance',
  }));
});

it('returns a valid empty search result without a second search path', async () => {
  rpc.mockResolvedValue({ data: { items: [], total: 0 }, error: null });
  const response = await GET(new Request('https://tenant.example.test/api/directory/live-search?q=sem-resultados'));
  await expect(response.json()).resolves.toEqual({ items: [], total: 0 });
  expect(rpc).toHaveBeenCalledTimes(1);
  expect(views).not.toHaveBeenCalled();
});
