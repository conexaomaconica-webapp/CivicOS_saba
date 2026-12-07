import React from 'react';
import { notFound } from 'next/navigation';
import { getAdminBusiness360Action } from '@/lib/admin/admin-businesses-service';
import { getAdminBusinessSeoAction } from '@/app/actions/admin-business-seo';
import { getAdminAdvertiserAccessAction } from '@/lib/admin/admin-advertiser-access-service';
import { AdminAdvertiserAccessPanel } from '@/components/admin/AdminAdvertiserAccessPanel';
import { SmartImportEntryBar } from '@/components/admin/import/SmartImportEntryBar';
import {
  isAdvertiserSmartImportEnabled,
  isAdvertiserSmartImportExcelEnabled,
  isSmartImportAllowedForPilot,
} from '@/lib/import/smart-import-config';
import Company360Client from './company-360-client';
import BusinessSeoPanel from './seo-panel';

type AdminEmpresa360PageProps = {
  params: Promise<{
    id: string;
  }>;
};

export async function generateMetadata({ params }: AdminEmpresa360PageProps) {
  const { id } = await params;
  try {
    const dto = await getAdminBusiness360Action(id);
    if (!dto) return { title: 'Empresa não encontrada · Admin CM' };
    return { title: `Prontuário 360º: ${dto.business.name} · Conexão Maçônica Admin` };
  } catch {
    return { title: 'Prontuário 360º · Conexão Maçônica Admin' };
  }
}

export default async function AdminEmpresa360Page({ params }: AdminEmpresa360PageProps) {
  const { id } = await params;
  try {
    const dto = await getAdminBusiness360Action(id);
    if (!dto) {
      notFound();
    }
    const [seo, advertiserAccessRes] = await Promise.all([
      getAdminBusinessSeoAction(id),
      getAdminAdvertiserAccessAction(id),
    ]);
    const smartImportEnabled =
      isAdvertiserSmartImportEnabled() && isSmartImportAllowedForPilot({ businessId: id });
    const smartImportExcelEnabled = isAdvertiserSmartImportExcelEnabled();
    return (
      <>
        {smartImportEnabled ? (
          <SmartImportEntryBar
            businessId={dto.business.id}
            businessName={dto.business.name}
            excelEnabled={smartImportExcelEnabled}
            existingContext={{
              businessId: dto.business.id,
              businessName: dto.business.name,
              planCode: dto.business.plan_code || 'esquadro',
              hasLogo: Boolean(dto.business.logo_url),
              existingLogoUrl: dto.business.logo_url || null,
              hasCover: Boolean(dto.cover_item?.url),
              existingCoverUrl: dto.cover_item?.url || null,
              galleryCount: dto.gallery_items.length,
              galleryLimit: dto.subscription.entitlements.gallery_limit,
              servicesCount: dto.services_items.length,
              servicesLimit: dto.subscription.entitlements.services_limit,
              benefitsCount: dto.benefits_items.length,
              benefitsLimit: dto.subscription.entitlements.benefits_limit,
              certificationsEnabled: dto.certifications_enabled,
              certificationsCount: (dto.certifications_items || []).length,
              certificationsLimit: dto.certifications_enabled ? 3 : 0,
              hasVideo: Boolean(dto.business_video?.url),
            }}
          />
        ) : null}
        <Company360Client initialData={dto} />
        {advertiserAccessRes.success && advertiserAccessRes.data ? (
          <div className="px-4 pb-8">
            <AdminAdvertiserAccessPanel initialData={advertiserAccessRes.data} />
          </div>
        ) : null}
        {seo ? (
          <div className="px-4 pb-10">
            <BusinessSeoPanel data={seo} />
          </div>
        ) : null}
      </>
    );
  } catch {
    notFound();
  }
}
