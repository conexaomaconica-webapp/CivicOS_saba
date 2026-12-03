import { listMyBusinessConnectionsAction } from '@/app/actions/connections';
import { requireActiveAdvertiserPortal } from '@/lib/advertiser/advertiser-contracting-state';
import { ConnectionsClient } from './connections-client';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Conexões · Portal do Anunciante',
  robots: { index: false, follow: false },
};

export default async function AdvertiserConnectionsPage() {
  await requireActiveAdvertiserPortal();
  const result = await listMyBusinessConnectionsAction();
  return (
    <ConnectionsClient
      initialItems={result.items}
      metrics={result.metrics}
      businessName={result.businessName || null}
      loadError={result.success ? null : result.error || 'Não foi possível carregar as conexões.'}
    />
  );
}
