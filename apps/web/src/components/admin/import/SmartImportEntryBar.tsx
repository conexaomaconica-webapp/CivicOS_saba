'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FolderUp } from 'lucide-react';
import { SmartImportModal } from './SmartImportModal';
import type { ExistingBusinessContext } from '@/lib/import/smart-import-types';

interface SmartImportEntryBarProps {
  businessId: string;
  businessName: string;
  excelEnabled: boolean;
  existingContext: ExistingBusinessContext;
}

export function SmartImportEntryBar({
  businessId,
  businessName,
  excelEnabled,
  existingContext,
}: SmartImportEntryBarProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="mx-auto max-w-7xl px-4 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C9A227]/40 bg-[#FAF7F2] px-4 py-3">
          <div className="text-xs text-stone-700">
            <strong className="text-[#4B161B]">Central de Importação Inteligente (Piloto):</strong>{' '}
            Envie materiais de pasta local sem alterar o cadastro manual.
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#4B161B] hover:bg-[#301015] px-4 py-2 text-xs font-bold text-white transition-colors cursor-pointer"
          >
            <FolderUp className="w-4 h-4 text-[#C9A227]" aria-hidden="true" />
            <span>Importação inteligente</span>
          </button>
        </div>
      </div>

      <SmartImportModal
        isOpen={open}
        onClose={() => setOpen(false)}
        businessId={businessId}
        businessName={businessName}
        excelEnabled={excelEnabled}
        onImportCompleted={() => router.refresh()}
        existingContext={existingContext}
      />
    </>
  );
}

