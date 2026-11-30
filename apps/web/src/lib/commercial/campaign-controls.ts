import 'server-only';

export function isCampaignAdminEnabled() {
  return process.env.FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED === 'true';
}

export function isCampaignPreviewReadOnly() {
  return process.env.VERCEL_ENV === 'preview' || process.env.PEDRA_CAMPAIGN_READ_ONLY === 'true';
}

export function canWriteCampaignControls() {
  return isCampaignAdminEnabled() && !isCampaignPreviewReadOnly();
}

export async function isCampaignCutoverReady(client: {
  rpc: (name: 'pedra_campaign_cutover_ready') => PromiseLike<{ data: unknown; error: unknown }>;
}) {
  const { data, error } = await client.rpc('pedra_campaign_cutover_ready');
  return !error && data === true;
}
