/** @vitest-environment jsdom */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AdmZipOrManual from 'node:zlib';

const { mockAssertPlatformAdminAccess } = vi.hoisted(() => ({
  mockAssertPlatformAdminAccess: vi.fn(),
}));

vi.mock('@/lib/admin/admin-auth-helper', () => ({
  assertPlatformAdminAccess: mockAssertPlatformAdminAccess,
}));

import {
  SMART_IMPORT_TEMPLATE_FOLDERS,
  isAdvertiserSmartImportEnabled,
  isAdvertiserSmartImportExcelEnabled,
  isSmartImportAllowedForPilot,
} from '@/lib/import/smart-import-config';
import { buildAdvertiserImportTemplateZip } from '@/lib/import/zip-template';
import { scanLocalFolderFiles } from '@/lib/import/local-folder-scanner';
import { SmartImportModal } from '@/components/admin/import/SmartImportModal';
import { GET as getTemplateRoute } from '@/app/api/admin/import/template/route';

function makeLocalFile(
  name: string,
  relativePath: string,
  size = 1024,
  type = 'image/png',
): File {
  const header =
    type === 'image/webp'
      ? [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]
      : type === 'image/jpeg'
        ? [0xff, 0xd8, 0xff, 0xe0]
        : [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const file = new File([new Uint8Array([...header, ...new Array(24).fill(0)])], name, { type });
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

function parseZipEntryNames(zipBytes: Uint8Array): Array<{ name: string; externalAttrs: number }> {
  const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
  const decoder = new TextDecoder('utf-8');
  const entries: Array<{ name: string; externalAttrs: number }> = [];
  // Localiza End of Central Directory (0x06054b50)
  let eocdOffset = -1;
  for (let i = zipBytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error('EOCD não encontrado');
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let ptr = view.getUint32(eocdOffset + 16, true);
  for (let i = 0; i < totalEntries; i++) {
    const sig = view.getUint32(ptr, true);
    if (sig !== 0x02014b50) throw new Error('Central header inválido');
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const externalAttrs = view.getUint32(ptr + 38, true);
    const name = decoder.decode(zipBytes.slice(ptr + 46, ptr + 46 + nameLen));
    entries.push({ name, externalAttrs });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

describe('IMP-1 — Central de Importação Inteligente (feature flag, ZIP, scanner e prévia local)', () => {
  const originalFlag = process.env.ADVERTISER_SMART_IMPORT_ENABLED;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.ADVERTISER_SMART_IMPORT_ENABLED;
  });

  afterEach(() => {
    if (originalFlag === undefined) delete process.env.ADVERTISER_SMART_IMPORT_ENABLED;
    else process.env.ADVERTISER_SMART_IMPORT_ENABLED = originalFlag;
  });

  it('mantém a feature flag desativada por padrão e bloqueia endpoint /api/admin/import/template com 404', async () => {
    expect(isAdvertiserSmartImportEnabled()).toBe(false);
    const res = await getTemplateRoute();
    expect(res.status).toBe(404);

    process.env.ADVERTISER_SMART_IMPORT_ENABLED = 'false';
    expect(isAdvertiserSmartImportEnabled()).toBe(false);
  });

  it('exige autorização de admin de plataforma quando a flag está ativada (401/403) e serve o ZIP quando autorizado', async () => {
    process.env.ADVERTISER_SMART_IMPORT_ENABLED = 'true';
    expect(isAdvertiserSmartImportEnabled()).toBe(true);

    mockAssertPlatformAdminAccess.mockRejectedValueOnce(new Error('UNAUTHORIZED: Sessão expirada'));
    const unauthRes = await getTemplateRoute();
    expect(unauthRes.status).toBe(401);

    mockAssertPlatformAdminAccess.mockRejectedValueOnce(new Error('FORBIDDEN: Sem permissão'));
    const forbidRes = await getTemplateRoute();
    expect(forbidRes.status).toBe(403);

    mockAssertPlatformAdminAccess.mockResolvedValueOnce({ user: { id: 'admin-1' } });
    const okRes = await getTemplateRoute();
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('content-type')).toBe('application/zip');
    expect(okRes.headers.get('content-disposition')).toContain('modelo-importacao-anunciante.zip');
  });

  it('gera modelo-importacao-anunciante.zip preservando todas as pastas vazias e sem Produtos/Documentos/imagens fictícias', () => {
    void AdmZipOrManual;
    const zipBytes = buildAdvertiserImportTemplateZip();
    const entries = parseZipEntryNames(zipBytes);
    const names = entries.map((e) => e.name);

    for (const folder of SMART_IMPORT_TEMPLATE_FOLDERS) {
      expect(names).toContain(folder);
      const entry = entries.find((e) => e.name === folder);
      expect(entry?.externalAttrs).toBe(0x10); // MS-DOS directory attribute
    }
    expect(names).toContain('Empresa Anunciante/LEIA-ME.txt');
    expect(names.some((n) => /produtos|documentos|\.(png|jpg|jpeg|webp)$/i.test(n))).toBe(false);
  });

  it('lê pasta completa/parcial com nomes aleatórios, espaços, acentos, subpastas aninhadas e extensões desconhecidas sem upload', () => {
    const files = [
      makeLocalFile('marca final 2026.png', 'BayPro/Logomarca/marca final 2026.png', 2048, 'image/png'),
      makeLocalFile('WhatsApp Image.jpeg', 'BayPro/Galeria/WhatsApp Image.jpeg', 4096, 'image/jpeg'),
      makeLocalFile('apresentação.webp', 'BayPro/Serviços/01 - Proteção Veicular/apresentação.webp', 1024, 'image/webp'),
      makeLocalFile('arquivo_sem_extensao', 'BayPro/Outros/arquivo_sem_extensao', 512, ''),
    ];

    const result = scanLocalFolderFiles(files);
    expect(result.rootFolderName).toBe('BayPro');
    expect(result.totalFiles).toBe(4);
    expect(result.totalBytes).toBe(2048 + 4096 + 1024 + 512);
    expect(result.subfolders).toEqual([
      'Galeria',
      'Logomarca',
      'Outros',
      'Serviços/01 - Proteção Veicular',
    ]);
    expect(result.warnings.some((w) => w.includes('sem extensão'))).toBe(true);
    expect(result.blockedReason).toBeUndefined();
  });

  it('trata pasta vazia e bloqueia quantidade excessiva de arquivos', () => {
    const empty = scanLocalFolderFiles([]);
    expect(empty.totalFiles).toBe(0);
    expect(empty.warnings.length).toBeGreaterThan(0);

    const tooMany = Array.from({ length: 205 }, (_, i) =>
      makeLocalFile(`foto-${i}.jpg`, `Empresa/Galeria/foto-${i}.jpg`, 100),
    );
    const blocked = scanLocalFolderFiles(tooMany);
    expect(blocked.blockedReason).toContain('Quantidade excessiva');
  });

  it('abre modal, exibe prévia local sem disparar fetch/upload, permite limpar e cancelar', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onClose = vi.fn();

    render(
      <SmartImportModal
        isOpen={true}
        onClose={onClose}
        businessId="0023391c-798b-47e7-9f90-efa8bcf1a819"
        businessName="BayPro Proteção Veicular"
      />,
    );

    expect(screen.getByText('Importe os materiais do anunciante')).toBeTruthy();
    expect(screen.getByText('Selecionar pasta do anunciante')).toBeTruthy();
    expect(screen.getByText('Baixar modelo de pastas')).toBeTruthy();

    // Abre instruções de organização
    fireEvent.click(screen.getByText('Consultar instruções de organização'));
    expect(screen.getByText(/Instruções de organização das subpastas/i)).toBeTruthy();

    // Seleciona pasta localmente
    const input = screen.getByLabelText('Selecionar pasta do anunciante') as HTMLInputElement;
    const files = [
      makeLocalFile('marca_aprovada.png', 'BayPro/Logomarca/marca_aprovada.png', 1500, 'image/png'),
      makeLocalFile('capa.webp', 'BayPro/Capa/capa.webp', 2500, 'image/webp'),
    ];
    fireEvent.change(input, { target: { files } });

    expect(await screen.findByText(/Análise concluída\. Nenhum arquivo foi enviado ou alterado\./i)).toBeTruthy();
    expect(screen.getByText('marca_aprovada.png')).toBeTruthy();
    expect(screen.queryByText(/Confirmar importação/i)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Selecionar outra pasta limpa a prévia
    fireEvent.click(screen.getByText('Selecionar outra pasta'));
    expect(screen.getByText('Selecionar pasta do anunciante')).toBeTruthy();

    // Cancelar fecha o modal
    fireEvent.click(screen.getByText('Cancelar'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('restringe piloto controlado no servidor por businessId e userId (fail-closed)', () => {
    delete process.env.ADVERTISER_SMART_IMPORT_SCOPE;
    delete process.env.ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS;
    delete process.env.ADVERTISER_SMART_IMPORT_PILOT_USER_IDS;
    expect(isSmartImportAllowedForPilot({ businessId: 'qualquer', userId: 'qualquer' })).toBe(false);

    process.env.ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS = 'biz-piloto-1, biz-piloto-2';
    process.env.ADVERTISER_SMART_IMPORT_PILOT_USER_IDS = 'admin-piloto';
    expect(isSmartImportAllowedForPilot({ businessId: 'biz-piloto-1', userId: 'admin-piloto' })).toBe(true);
    expect(isSmartImportAllowedForPilot({ businessId: 'biz-outro', userId: 'admin-piloto' })).toBe(false);
    expect(isSmartImportAllowedForPilot({ businessId: 'biz-piloto-1', userId: 'admin-outro' })).toBe(false);

    process.env.ADVERTISER_SMART_IMPORT_SCOPE = 'all';
    expect(isSmartImportAllowedForPilot({ businessId: 'qualquer', userId: 'qualquer' })).toBe(true);
    delete process.env.ADVERTISER_SMART_IMPORT_SCOPE;
    expect(isAdvertiserSmartImportExcelEnabled()).toBe(false);
  });
});

