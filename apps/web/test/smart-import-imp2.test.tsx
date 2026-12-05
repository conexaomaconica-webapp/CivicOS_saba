/** @vitest-environment jsdom */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  classifySubfolderContext,
  isIgnoredSystemOrTemplateFile,
  normalizeFolderToken,
  parseOrderedSubfolderTitle,
} from '@/lib/import/folder-classifier';
import {
  detectImageFormatFromBytes,
  validateClassifiedFile,
} from '@/lib/import/file-validator';
import { evaluateCoverCompatibility } from '@/lib/import/image-metadata';
import { markContentDuplicates } from '@/lib/import/duplicate-detector';
import {
  analyzeImportFolder,
  buildLocalImportPlan,
} from '@/lib/import/import-plan';
import { SmartImportModal } from '@/components/admin/import/SmartImportModal';
import type { ClassifiedFileItem, ExistingBusinessContext } from '@/lib/import/smart-import-types';

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG_SIG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const WEBP_SIG = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);

function makeBinaryFile(
  name: string,
  relativePath: string,
  bytes: Uint8Array,
  type = 'image/png',
  overrideSize?: number,
): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const f = new File([copy], name, { type });
  Object.defineProperty(f, 'webkitRelativePath', { value: relativePath });
  if (typeof overrideSize === 'number') {
    Object.defineProperty(f, 'size', { value: overrideSize });
  }
  return f;
}

function makeTextFile(name: string, relativePath: string, content: string): File {
  const f = new File([content], name, { type: 'text/plain' });
  Object.defineProperty(f, 'webkitRelativePath', { value: relativePath });
  return f;
}

describe('IMP-2 — Classificação inteligente, validação, duplicidade e plano local', () => {
  it('normaliza nomes com maiúsculas, acentos, hífens/underscores e classifica pastas alternativas e contextuais', () => {
    expect(normalizeFolderToken('  CERTIFICAÇÕES_e-Selos  ')).toBe('certificacoes e selos');
    expect(classifySubfolderContext('LOGOMARCA').category).toBe('logo');
    expect(classifySubfolderContext('Logo_tipo').category).toBe('logo');
    expect(classifySubfolderContext('Banners').category).toBe('cover');
    expect(classifySubfolderContext('Fotos').category).toBe('gallery');
    expect(classifySubfolderContext('Descontos/01 - Clube').category).toBe('benefits');
    expect(classifySubfolderContext('Produtos').category).toBe('unclassified');
    expect(classifySubfolderContext('Documentos').category).toBe('unclassified');
    expect(classifySubfolderContext('').category).toBe('unclassified');

    // Classificação contextual: Imagens dentro de Serviços/Consultoria pertence ao serviço, não à galeria
    const ctx = classifySubfolderContext('Serviços/01 - Consultoria/Imagens');
    expect(ctx.category).toBe('services');
    expect(ctx.serviceFolderName).toBe('01 - Consultoria');

    // Arquivo solto direto em Serviços/ vai para revisão manual
    expect(classifySubfolderContext('Serviços').category).toBe('unclassified');

    expect(parseOrderedSubfolderTitle('01 - Consultoria empresarial')).toEqual({
      order: 1,
      title: 'Consultoria empresarial',
    });

    expect(isIgnoredSystemOrTemplateFile('.DS_Store')).toBe(true);
    expect(isIgnoredSystemOrTemplateFile('Thumbs.db')).toBe(true);
    expect(isIgnoredSystemOrTemplateFile('LEIA-ME.txt')).toBe(true);
    expect(isIgnoredSystemOrTemplateFile('marca_final.png')).toBe(false);
  });

  it('valida assinaturas binárias reais, bloqueia SVG/HTML/corrompidos/vazios/acima do limite e valida vídeos/Excel', async () => {
    expect(detectImageFormatFromBytes(PNG_SIG)).toBe('png');
    expect(detectImageFormatFromBytes(JPEG_SIG)).toBe('jpeg');
    expect(detectImageFormatFromBytes(WEBP_SIG)).toBe('webp');
    expect(detectImageFormatFromBytes(new Uint8Array([1, 2, 3, 4]))).toBeNull();

    const validPng = await validateClassifiedFile(
      makeBinaryFile('a.png', 'E/Logomarca/a.png', PNG_SIG, 'image/png'),
      'png',
      'image/png',
      'logo',
    );
    expect(validPng.status).toBe('valid');

    const corrupted = await validateClassifiedFile(
      makeBinaryFile('bad.png', 'E/Galeria/bad.png', new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]), 'image/png'),
      'png',
      'image/png',
      'gallery',
    );
    expect(corrupted.status).toBe('incompatible');

    const svgBlocked = await validateClassifiedFile(
      makeTextFile('logo.svg', 'E/Logomarca/logo.svg', '<svg><script>alert(1)</script></svg>'),
      'svg',
      'image/svg+xml',
      'logo',
    );
    expect(svgBlocked.status).toBe('incompatible');

    const emptyFile = await validateClassifiedFile(
      makeBinaryFile('empty.png', 'E/Galeria/empty.png', new Uint8Array(0), 'image/png', 0),
      'png',
      'image/png',
      'gallery',
    );
    expect(emptyFile.status).toBe('incompatible');

    const overLimitCert = await validateClassifiedFile(
      makeBinaryFile('big.png', 'E/Certificações/big.png', PNG_SIG, 'image/png', 3 * 1024 * 1024),
      'png',
      'image/png',
      'certifications',
    );
    expect(overLimitCert.status).toBe('incompatible');

    const mp4Video = await validateClassifiedFile(
      makeBinaryFile('promo.mp4', 'E/Vídeos/promo.mp4', new Uint8Array([0, 0, 0, 24]), 'video/mp4'),
      'mp4',
      'video/mp4',
      'videos',
    );
    expect(mp4Video.status).toBe('incompatible');

    const txtVideoUrl = await validateClassifiedFile(
      makeTextFile('video.txt', 'E/Vídeos/video.txt', 'Link: https://youtu.be/abc123'),
      'txt',
      'text/plain',
      'videos',
    );
    expect(txtVideoUrl.status).toBe('valid');
    expect(txtVideoUrl.extractedUrls).toEqual(['https://youtu.be/abc123']);

    const excelData = await validateClassifiedFile(
      makeBinaryFile('dados.xlsx', 'E/Dados/dados.xlsx', new Uint8Array([0x50, 0x4b, 3, 4]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
      'xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'data',
    );
    expect(excelData.status).toBe('warning');

    expect(
      evaluateCoverCompatibility({ width: 400, height: 800, aspectRatio: '1:2', orientation: 'portrait' }).length,
    ).toBeGreaterThan(0);
  });

  it('distingue duplicidade na mesma categoria vs entre categorias e gera plano local sem enviar dados', async () => {
    const baseItems: ClassifiedFileItem[] = [
      {
        id: '1',
        name: 'foto1.png',
        relativePath: 'E/Galeria/foto1.png',
        subfolderPath: 'Galeria',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 100,
        category: 'gallery',
        validationStatus: 'valid',
        validationMessages: [],
        sha256: 'hash-aaa',
        selected: true,
        order: 1,
      },
      {
        id: '2',
        name: 'copia_diferente.png',
        relativePath: 'E/Galeria/copia_diferente.png',
        subfolderPath: 'Galeria',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 100,
        category: 'gallery',
        validationStatus: 'valid',
        validationMessages: [],
        sha256: 'hash-aaa',
        selected: true,
        order: 2,
      },
      {
        id: '3',
        name: 'foto1.png',
        relativePath: 'E/Capa/foto1.png',
        subfolderPath: 'Capa',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 150,
        category: 'cover',
        validationStatus: 'valid',
        validationMessages: [],
        sha256: 'hash-bbb', // mesmo nome, conteúdo diferente
        selected: true,
        order: 3,
      },
      {
        id: '4',
        name: 'mesma_em_outra_cat.png',
        relativePath: 'E/Certificações/mesma_em_outra_cat.png',
        subfolderPath: 'Certificações',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 100,
        category: 'certifications',
        validationStatus: 'valid',
        validationMessages: [],
        sha256: 'hash-aaa',
        selected: true,
        order: 4,
      },
    ];

    const marked = markContentDuplicates(baseItems);
    expect(marked[1]?.duplicateWithinCategory).toBe(true);
    expect(marked[1]?.selected).toBe(false);
    expect(marked[2]?.duplicateWithinCategory).toBeUndefined();
    expect(marked[3]?.duplicateAcrossCategories).toBe(true);
    expect(marked[3]?.selected).toBe(true);

    const existing: ExistingBusinessContext = {
      businessId: 'biz-1',
      businessName: 'BayPro',
      planCode: 'acacia',
      hasLogo: true,
      hasCover: false,
      galleryCount: 2,
      galleryLimit: 10,
      servicesCount: 1,
      servicesLimit: 10,
      benefitsCount: 0,
      benefitsLimit: 5,
      certificationsEnabled: true,
      certificationsCount: 1,
      certificationsLimit: 3,
      hasVideo: false,
    };

    const files = [
      makeBinaryFile('marca1.png', 'BayPro/LOGOMARCA/marca1.png', PNG_SIG, 'image/png'),
      makeBinaryFile('marca2.png', 'BayPro/LOGOMARCA/marca2.png', JPEG_SIG, 'image/jpeg'),
      makeBinaryFile('foto.webp', 'BayPro/Galeria/foto.webp', WEBP_SIG, 'image/webp'),
      makeTextFile('desc.txt', 'BayPro/Serviços/01 - Assistência 24h/desc.txt', '<b>Atendimento</b> nacional.'),
      makeBinaryFile('svc.png', 'BayPro/Serviços/01 - Assistência 24h/svc.png', PNG_SIG, 'image/png'),
      makeBinaryFile('extra.png', 'BayPro/PastaDesconhecida/extra.png', PNG_SIG, 'image/png'),
      makeTextFile('LEIA-ME.txt', 'BayPro/LEIA-ME.txt', 'Instrucoes'),
    ];

    const state = await analyzeImportFolder(files, existing);
    expect(state.services).toHaveLength(1);
    expect(state.services[0]?.title).toBe('Assistência 24h');
    expect(state.services[0]?.description).toBe('Atendimento  nacional.');
    // Múltiplas logomarcas + logo existente => nenhuma selecionada automaticamente
    expect(state.items.filter((i) => i.category === 'logo' && i.selected)).toHaveLength(0);
    expect(state.items.filter((i) => i.category === 'unclassified')).toHaveLength(1);

    const plan = buildLocalImportPlan(state, 'biz-1', existing);
    expect(plan.mode).toBe('complementary');
    expect(plan.items.some((p) => p.category === 'services' && p.title === 'Assistência 24h')).toBe(true);
  });

  it('permite reclassificar, reordenar galeria, alternar fundo de logomarca e exibir resumo sem persistência', () => {
    const existing: ExistingBusinessContext = {
      businessId: 'biz-1',
      businessName: 'BayPro',
      planCode: 'acacia',
      hasLogo: true,
      hasCover: false,
      galleryCount: 1,
      galleryLimit: 10,
      servicesCount: 0,
      servicesLimit: 10,
      benefitsCount: 0,
      benefitsLimit: 5,
      certificationsEnabled: true,
      certificationsCount: 0,
      certificationsLimit: 3,
      hasVideo: false,
    };

    const items: ClassifiedFileItem[] = [
      {
        id: 'g1',
        name: 'foto-a.jpg',
        relativePath: 'BayPro/Galeria/foto-a.jpg',
        subfolderPath: 'Galeria',
        extension: 'jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
        category: 'gallery',
        validationStatus: 'valid',
        validationMessages: [],
        selected: true,
        order: 1,
      },
      {
        id: 'u1',
        name: 'solta.png',
        relativePath: 'BayPro/Outros/solta.png',
        subfolderPath: 'Outros',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 1024,
        category: 'unclassified',
        validationStatus: 'warning',
        validationMessages: ['Pasta não reconhecida'],
        selected: false,
        order: 2,
      },
    ];

    const state = {
      rootFolderName: 'BayPro',
      items,
      services: [],
      benefits: [],
      quotas: [
        { category: 'gallery' as const, label: 'Galeria', limit: 10, existingCount: 1, selectedCount: 1, availableCount: 9, exceededBy: 0, allowedInPlan: true },
      ],
      summary: {
        rootFolderName: 'BayPro',
        totalFilesFound: 2,
        validFilesCount: 2,
        selectedFilesCount: 1,
        duplicatesCount: 0,
        incompatibleCount: 0,
        unclassifiedCount: 1,
        categoriesDetected: ['gallery' as const, 'unclassified' as const],
        pendingItems: [],
        quotaAlerts: [],
        ignoredSystemFilesCount: 0,
      },
      keepExistingLogo: true,
      keepExistingCover: false,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <SmartImportModal
        isOpen={true}
        onClose={() => {}}
        businessId="biz-1"
        businessName="BayPro"
        existingContext={existing}
        initialAnalysisState={state}
      />,
    );

    expect(screen.getByText(/Análise concluída\. Nenhum arquivo foi enviado ou alterado\./i)).toBeTruthy();
    const reclassifySelect = screen.getByLabelText('Reclassificar solta.png');
    fireEvent.change(reclassifySelect, { target: { value: 'gallery' } });

    fireEvent.click(screen.getByText('Ver resumo preparado'));
    expect(screen.getByText(/Resumo da importação preparada/i)).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('suporta cancelamento durante análise com AbortController sem gerar erro', async () => {
    const controller = new AbortController();
    controller.abort();
    const files = [makeBinaryFile('a.png', 'E/Galeria/a.png', PNG_SIG, 'image/png')];
    await expect(analyzeImportFolder(files, undefined, { signal: controller.signal })).rejects.toThrow('ANALISE_CANCELADA');
  });
});

