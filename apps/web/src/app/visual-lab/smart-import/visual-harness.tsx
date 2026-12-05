'use client';

import { useState } from 'react';
import { SmartImportModal } from '@/components/admin/import/SmartImportModal';
import type { ExistingBusinessContext, ImportAnalysisState } from '@/lib/import/smart-import-types';

const DEMO_CONTEXT: ExistingBusinessContext = {
  businessId: 'demo-imp9-biz',
  businessName: 'Confeitaria Acácia (Homologação IMP-9)',
  planCode: 'acacia',
  hasLogo: true,
  existingLogoUrl: '/icon.png',
  hasCover: true,
  existingCoverUrl: '/icon.png',
  galleryCount: 2,
  galleryLimit: 40,
  servicesCount: 1,
  servicesLimit: 30,
  benefitsCount: 1,
  benefitsLimit: 10,
  certificationsEnabled: true,
  certificationsCount: 1,
  certificationsLimit: 3,
  hasVideo: false,
};

const DEMO_ANALYSIS: ImportAnalysisState = {
  rootFolderName: 'Empresa-Acacia-IMP9',
  items: [
    {
      id: 'item-logo',
      name: 'marca-acacia.png',
      relativePath: 'Empresa-Acacia-IMP9/Logomarca/marca-acacia.png',
      extension: 'png',
      mimeType: 'image/png',
      sizeBytes: 42_100,
      sha256: 'sha-logo-1',
      category: 'logo',
      validationStatus: 'valid',
      validationMessages: ['PNG válido'],
      selected: true,
      order: 1,
      duplicateWithinCategory: false,
      duplicateAcrossCategories: false,
      subfolderPath: '',
    },
    {
      id: 'item-cover',
      name: 'fachada.jpg',
      relativePath: 'Empresa-Acacia-IMP9/Capa/fachada.jpg',
      extension: 'jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 185_000,
      sha256: 'sha-cover-1',
      category: 'cover',
      validationStatus: 'valid',
      validationMessages: ['JPEG válido'],
      selected: true,
      order: 1,
      duplicateWithinCategory: false,
      duplicateAcrossCategories: false,
      subfolderPath: '',
    },
    {
      id: 'item-gal-1',
      name: 'salao-01.jpg',
      relativePath: 'Empresa-Acacia-IMP9/Galeria/salao-01.jpg',
      extension: 'jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 210_000,
      sha256: 'sha-gal-1',
      category: 'gallery',
      validationStatus: 'valid',
      validationMessages: ['JPEG válido'],
      selected: true,
      order: 1,
      duplicateWithinCategory: false,
      duplicateAcrossCategories: false,
      subfolderPath: '',
    },
    {
      id: 'item-cert-1',
      name: 'selo-iso.png',
      relativePath: 'Empresa-Acacia-IMP9/Certificacoes/selo-iso.png',
      extension: 'png',
      mimeType: 'image/png',
      sizeBytes: 55_000,
      sha256: 'sha-cert-1',
      category: 'certifications',
      validationStatus: 'valid',
      validationMessages: ['PNG válido'],
      selected: true,
      order: 1,
      duplicateWithinCategory: false,
      duplicateAcrossCategories: false,
      subfolderPath: '',
    },
    {
      id: 'item-bad',
      name: 'script-malicioso.exe',
      relativePath: 'Empresa-Acacia-IMP9/Dados/script-malicioso.exe',
      extension: 'exe',
      mimeType: 'application/octet-stream',
      sizeBytes: 1024,
      sha256: 'sha-bad',
      category: 'incompatible',
      validationStatus: 'incompatible',
      validationMessages: ['Tipo de arquivo bloqueado por segurança.'],
      selected: false,
      order: 1,
      duplicateWithinCategory: false,
      duplicateAcrossCategories: false,
      subfolderPath: '',
    },
  ],
  services: [
    {
      key: 'svc-1',
      folderName: '01 - Bolos Artesanais',
      suggestedTitle: 'Bolos Artesanais',
      suggestedOrder: 1,
      title: 'Bolos Artesanais Sob Encomenda',
      description: 'Produção diária com ingredientes selecionados.',
      images: [],
      selectedImageId: null,
      textFiles: [],
      selectedTextFileId: null,
      pendingFields: [],
      selected: true,
    },
  ],
  benefits: [
    {
      key: 'ben-1',
      folderName: '01 - Desconto Fraterno',
      suggestedTitle: 'Desconto Fraterno',
      suggestedOrder: 1,
      title: '15% para Irmãos e Cunhadas',
      description: 'Válido mediante apresentação da credencial digital.',
      discountPercentage: 15,
      publishImmediately: false,
      images: [],
      selectedImageId: null,
      textFiles: [],
      selectedTextFileId: null,
      pendingFields: ['Regra de validade'],
      selected: true,
    },
  ],
  quotas: [
    { category: 'gallery', label: 'Galeria', existingCount: 2, selectedCount: 1, limit: 40, availableCount: 38, exceededBy: 0, allowedInPlan: true },
    { category: 'services', label: 'Serviços', existingCount: 1, selectedCount: 1, limit: 30, availableCount: 29, exceededBy: 0, allowedInPlan: true },
    { category: 'benefits', label: 'Benefícios', existingCount: 1, selectedCount: 1, limit: 10, availableCount: 9, exceededBy: 0, allowedInPlan: true },
    { category: 'certifications', label: 'Certificações', existingCount: 1, selectedCount: 1, limit: 3, availableCount: 2, exceededBy: 0, allowedInPlan: true },
  ],
  summary: {
    rootFolderName: 'Empresa-Acacia-IMP9',
    totalFilesFound: 5,
    validFilesCount: 4,
    selectedFilesCount: 4,
    duplicatesCount: 0,
    incompatibleCount: 1,
    unclassifiedCount: 0,
    categoriesDetected: ['logo', 'cover', 'gallery', 'certifications', 'services', 'benefits'],
    pendingItems: ['Benefício 01 aguarda validação de regra de validade'],
    ignoredSystemFilesCount: 0,
    quotaAlerts: [],
  },
  keepExistingLogo: false,
  keepExistingCover: false,
};

export function SmartImportVisualHarness({ excelEnabled }: { excelEnabled: boolean }) {
  const [open, setOpen] = useState(true);
  const [withInitial, setWithInitial] = useState(true);

  return (
    <main className="min-h-screen bg-[#FAF7F2] p-6 space-y-4">
      <div className="max-w-4xl mx-auto rounded-2xl border border-stone-200 bg-white p-6 space-y-3">
        <h1 className="font-serif text-xl font-bold text-[#4B161B]">
          Prontuário 360 — Harness Visual IMP-9 (Fixture Controlada)
        </h1>
        <p className="text-xs text-stone-600">
          Rota protegida por feature flag (`noindex`) para captura de evidências visuais desktop e mobile.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setWithInitial(false);
              setOpen(true);
            }}
            className="rounded-xl border border-[#4B161B] px-3 py-1.5 text-xs font-bold text-[#4B161B]"
          >
            Abrir Seleção de Pasta
          </button>
          <button
            type="button"
            onClick={() => {
              setWithInitial(true);
              setOpen(true);
            }}
            className="rounded-xl bg-[#4B161B] px-3 py-1.5 text-xs font-bold text-white"
          >
            Importação inteligente
          </button>
        </div>
      </div>

      <SmartImportModal
        isOpen={open}
        onClose={() => setOpen(false)}
        businessId="demo-imp9-biz"
        businessName="Confeitaria Acácia"
        existingContext={DEMO_CONTEXT}
        excelEnabled={excelEnabled}
        initialAnalysisState={withInitial ? DEMO_ANALYSIS : null}
      />
    </main>
  );
}

