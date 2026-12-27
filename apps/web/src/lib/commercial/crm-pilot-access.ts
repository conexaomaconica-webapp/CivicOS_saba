import 'server-only';
import { crmRows, crmRequiredText } from './crm-read-values';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { createServerSideClient } from '@/lib/supabase/server';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import { isComCrmPortfolioEnvEnabled } from './feature-flag';

/** MVP pilot: only an effective Master with an active shared-HQ membership.
 * No implicit grants for regular authenticated users. Non-master partners are
 * intentionally deferred until the per-operation territorial matrix is implemented.
 */
export async function requireCrmPilotActor() {
  if (!isComCrmPortfolioEnvEnabled()) throw new Error('FEATURE_DISABLED: CRM desativado.');
  const supabase = await createServerSideClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth?.user) throw new Error('UNAUTHORIZED: Sessão expirada.');
  const tenantId: unknown = await resolveStrictDomainTenantId(supabase, await getRequestHost());
  if (typeof tenantId !== 'string' || !tenantId.trim()) throw new Error('FORBIDDEN: Tenant inválido.');
  const { data: master, error: masterError } = await supabase.rpc('has_global_platform_role', { p_role: 'master' });
  if (masterError || master !== true) throw new Error('FORBIDDEN: CRM em homologação restrita aos sócios Master vinculados.');
  const adminDb = createServiceRoleClient();
  if (!adminDb) throw new Error('SERVICE_UNAVAILABLE: Cliente administrativo indisponível.');
  const { data: settings, error: settingsError } = await adminDb.from('commercial_settings')
    .select('module_enabled').eq('tenant_id', tenantId).maybeSingle();
  if (settingsError || settings?.module_enabled !== true) throw new Error('FEATURE_DISABLED: Módulo comercial desativado no tenant.');
  const userId: unknown = auth.user.id;
  if (typeof userId !== 'string' || !userId.trim()) throw new Error('UNAUTHORIZED: Usuário inválido.');
  const now = new Date().toISOString();
  const { data: memberships, error: membershipError } = await adminDb.from('commercial_territory_memberships')
    .select('territory_id, ends_at, can_log_for_other_partner')
    .eq('tenant_id', tenantId).eq('user_id', userId).eq('role', 'hq_partner')
    .eq('status', 'active').is('revoked_at', null).lte('starts_at', now);
  if (membershipError) throw new Error(membershipError.message);
  const valid = crmRows(memberships).filter(m => m.ends_at === null || (typeof m.ends_at === 'string' && Date.parse(m.ends_at) > Date.parse(now)));
  if (!valid.length) throw new Error('FORBIDDEN: Sem vínculo de sócio vigente.');
  const { data: territories, error: territoriesError } = await adminDb.from('commercial_territories').select('id')
    .eq('tenant_id', tenantId).eq('status', 'active').eq('is_hq_shared', true)
    .in('id', valid.map(m => crmRequiredText(m.territory_id, 'territory_id')));
  if (territoriesError) throw new Error(territoriesError.message);
  const authorizedTerritoryIds = crmRows(territories).map(t => crmRequiredText(t.id, 'territory_id'));
  if (!authorizedTerritoryIds.length) throw new Error('FORBIDDEN: Sem região sede compartilhada ativa.');
  return { userId, tenantId, adminDb, isCentralAdmin: true,
    authorizedTerritoryIds, hasCanLogForOtherPartner: valid.some(m =>
      authorizedTerritoryIds.includes(crmRequiredText(m.territory_id, 'territory_id')) && m.can_log_for_other_partner === true) };
}
