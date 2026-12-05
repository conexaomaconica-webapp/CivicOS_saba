import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isAdvertiserSmartImportEnabled, isAdvertiserSmartImportExcelEnabled } from '@/lib/import/smart-import-config';
import { SmartImportVisualHarness } from './visual-harness';

export const metadata: Metadata = {
  title: 'Visual Lab — Importação Inteligente (IMP-9)',
  robots: { index: false, follow: false },
};

export default function SmartImportVisualLabPage() {
  if (process.env.NODE_ENV === 'production' || !isAdvertiserSmartImportEnabled()) {
    notFound();
  }

  return <SmartImportVisualHarness excelEnabled={isAdvertiserSmartImportExcelEnabled()} />;
}

