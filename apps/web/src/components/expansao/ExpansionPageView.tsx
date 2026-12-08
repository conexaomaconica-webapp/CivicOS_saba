import React from 'react';
import type {
  ExpansionPartnerFixture,
  ExpansionPlanPreview,
  ExpansionRegionConfig,
} from '@/lib/expansion/expansion-config';
import { ExpansionHeader } from './ExpansionHeader';
import { ExpansionHero } from './ExpansionHero';
import { ExpansionPurpose } from './ExpansionPurpose';
import { ExpansionFeatures } from './ExpansionFeatures';
import { ExpansionLaunch } from './ExpansionLaunch';
import { ExpansionApps } from './ExpansionApps';
import { ExpansionPartners } from './ExpansionPartners';
import { ExpansionPlans } from './ExpansionPlans';
import { ExpansionLodgeInvitation } from './ExpansionLodgeInvitation';
import { ExpansionRegionalMap } from './ExpansionRegionalMap';
import { ExpansionInterestForm } from './ExpansionInterestForm';
import { ExpansionFAQ } from './ExpansionFAQ';
import { ExpansionFinalCTA } from './ExpansionFinalCTA';
import { ExpansionClientShell } from './ExpansionClientShell';

export interface ExpansionPageViewProps {
  config: ExpansionRegionConfig;
  isDemoEnvironment: boolean;
  advertiseEnabled: boolean;
  plans?: ExpansionPlanPreview[];
  partners?: ExpansionPartnerFixture[];
}

/**
 * Composição Server-First da página /expansao:
 * Seções editoriais puras (Purpose, Partners, FAQ) permanecem Server Components;
 * apenas ilhas interativas são hidratadas no cliente.
 */
export function ExpansionPageView({
  config,
  isDemoEnvironment,
  advertiseEnabled,
  plans,
  partners,
}: ExpansionPageViewProps) {
  const v = config.sectionsVisibility;

  return (
    <div className="min-h-screen flex flex-col bg-[#301015] overflow-x-hidden">
      <ExpansionClientShell regionSlug={config.slug} />
      <ExpansionHeader />

      <main className="flex-1">
        {v.hero && <ExpansionHero config={config} />}
        {v.purpose && <ExpansionPurpose />}
        {v.lodgeInvitation && <ExpansionLodgeInvitation config={config} />}
        {v.platform && <ExpansionFeatures />}
        {v.launch && <ExpansionLaunch config={config} isDemoEnvironment={isDemoEnvironment} />}
        {v.apps && <ExpansionApps config={config} isDemoEnvironment={isDemoEnvironment} />}
        {v.partners && (
          <ExpansionPartners isDemoEnvironment={isDemoEnvironment} partners={partners} />
        )}
        {v.plans && <ExpansionPlans advertiseEnabled={advertiseEnabled} plans={plans} />}
        {v.regionalMap && <ExpansionRegionalMap config={config} />}
        {v.interestForm && <ExpansionInterestForm config={config} />}
        {v.faq && <ExpansionFAQ config={config} />}
        {v.closing && <ExpansionFinalCTA config={config} />}
      </main>
    </div>
  );
}

