import { resolveCanonicalAdminTenant } from '@/lib/admin/admin-tenant-context';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import {
  deriveAdvertiserContractingState,
  type ContractingStatus,
} from '@/lib/advertiser/advertiser-contracting-state';
import { deriveCanonicalBillingStatus } from '@/lib/payment/canonical-billing-status';

export interface AdminContractingFunnelItem {
  businessId: string;
  businessName: string;
  city: string | null;
  planName: string;
  planCode: string;
  status: ContractingStatus;
  statusLabel: string;
  masonicStatus: string;
  hasSignedContract: boolean;
  billingStatus: string;
  paymentUrl: string | null;
  createdAt: string | null;
}

export interface AdminContractingFunnelDTO {
  tenantId: string;
  counts: {
    pendingReview: number;
    pendingContract: number;
    pendingSignature: number;
    pendingPayment: number;
    active: number;
    attention: number;
  };
  items: AdminContractingFunnelItem[];
}

export async function getAdminContractingFunnel(): Promise<AdminContractingFunnelDTO> {
  const { supabase, tenantId } = await resolveCanonicalAdminTenant();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = (createServiceRoleClient() ?? supabase) as any;

  const { data: businesses } = await db
    .from('businesses')
    .select(
      'id, tenant_id, name, slug, city, plan_tier, commercial_status, publication_status, is_active, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(200);

  const bizList = Array.isArray(businesses) ? businesses : [];
  if (bizList.length === 0) {
    return {
      tenantId,
      counts: {
        pendingReview: 0,
        pendingContract: 0,
        pendingSignature: 0,
        pendingPayment: 0,
        active: 0,
        attention: 0,
      },
      items: [],
    };
  }

  const bizIds = bizList.map((b: any) => b.id);

  const [masonicRes, contractsRes, acceptancesRes, invoicesRes] = await Promise.all([
    db
      .from('business_masonic_links')
      .select('business_id, status')
      .in('business_id', bizIds),
    db
      .from('contracts')
      .select('id, business_id, status')
      .in('business_id', bizIds)
      .not('status', 'in', '("voided","superseded")'),
    db
      .from('contract_acceptances')
      .select('contract_id, business_id, accepted_at')
      .in('business_id', bizIds),
    db
      .from('invoices')
      .select('id, business_id, status, payment_url, created_at')
      .in('business_id', bizIds)
      .order('created_at', { ascending: false }),
  ]);

  const masonicByBiz = new Map<string, string>();
  for (const row of masonicRes?.data || []) {
    masonicByBiz.set(row.business_id, row.status);
  }

  const contractByBiz = new Map<string, { id: string; status: string }>();
  for (const row of contractsRes?.data || []) {
    if (!contractByBiz.has(row.business_id) || row.status === 'signed') {
      contractByBiz.set(row.business_id, row);
    }
  }

  const acceptedBizIds = new Set<string>(
    (acceptancesRes?.data || []).map((a: any) => a.business_id).filter(Boolean),
  );

  const invoiceByBiz = new Map<string, { status: string; payment_url?: string | null }>();
  for (const inv of invoicesRes?.data || []) {
    if (!invoiceByBiz.has(inv.business_id)) {
      invoiceByBiz.set(inv.business_id, inv);
    }
  }

  const items: AdminContractingFunnelItem[] = bizList.map((b: any) => {
    const contract = contractByBiz.get(b.id);
    const inv = invoiceByBiz.get(b.id);
    const billing = deriveCanonicalBillingStatus({
      invoiceStatus: inv?.status ?? null,
      hasInvoices: Boolean(inv),
    });

    const derived = deriveAdvertiserContractingState({
      businessId: b.id,
      tenantId: b.tenant_id,
      businessName: b.name,
      businessSlug: b.slug || '',
      planTier: b.plan_tier,
      commercialStatus: b.commercial_status,
      publicationStatus: b.publication_status,
      isActive: b.is_active,
      masonicStatus: (masonicByBiz.get(b.id) as any) || 'pending',
      hasContractDraft: Boolean(contract),
      hasSignedContract: acceptedBizIds.has(b.id) || contract?.status === 'signed',
      billingStatus: billing.status,
      paymentUrl: inv?.payment_url ?? null,
      submittedAt: b.created_at ?? null,
    });

    return {
      businessId: b.id,
      businessName: b.name,
      city: b.city ?? null,
      planName: derived.planName,
      planCode: derived.planCode,
      status: derived.status,
      statusLabel: derived.statusLabel,
      masonicStatus: derived.masonicStatus,
      hasSignedContract: derived.hasSignedContract,
      billingStatus: derived.billingStatus,
      paymentUrl: derived.paymentUrl,
      createdAt: b.created_at ?? null,
    };
  });

  const counts = {
    pendingReview: items.filter((i) => i.status === 'pending_review').length,
    pendingContract: items.filter((i) => i.status === 'pending_contract').length,
    pendingSignature: items.filter((i) => i.status === 'pending_signature').length,
    pendingPayment: items.filter(
      (i) => i.status === 'pending_payment' || i.status === 'payment_processing',
    ).length,
    active: items.filter((i) => i.status === 'active').length,
    attention: items.filter((i) =>
      ['correction_required', 'rejected', 'expired', 'suspended', 'cancelled'].includes(i.status),
    ).length,
  };

  return { tenantId, counts, items };
}

