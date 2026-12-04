import BenefitValidationClient from './validation-client';
import { getAdvertiserFeaturesAction } from '@/lib/advertiser/advertiser-entitlements';
import { requireActiveAdvertiserPortal } from '@/lib/advertiser/advertiser-contracting-state';
import { FeatureLockedNotice } from '@/components/advertiser/FeatureLockedNotice';

export const metadata = {
  title: 'Validar benefício · Portal do Anunciante',
  robots: { index: false, follow: false },
};

export default async function BenefitValidationPage() {
  await requireActiveAdvertiserPortal();
  const features = await getAdvertiserFeaturesAction();
  if (features && !features.allows.benefits) return <FeatureLockedNotice feature="Benefícios e Ofertas" planName={features.planName} />;
  return <BenefitValidationClient />;
}
