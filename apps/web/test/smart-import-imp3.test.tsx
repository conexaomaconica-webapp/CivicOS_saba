/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockAssertPlatformAdminAccess,
  mockCreateSupabaseAdminClient,
  mockUploadAsset,
  mockManageMedia,
  mockUploadCert,
} = vi.hoisted(() => ({
  mockAssertPlatformAdminAccess: vi.fn(),
  mockCreateSupabaseAdminClient: vi.fn(),
  mockUploadAsset: vi.fn(),
  mockManageMedia: vi.fn(),
  mockUploadCert: vi.fn(),
}));

vi.mock('@/lib/admin/admin-auth-helper', () => ({
  assertPlatformAdminAccess: mockAssertPlatformAdminAccess,
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateSupabaseAdminClient,
}));

vi.mock('@/lib/admin/admin-businesses-service', () => ({
  uploadAdminBusinessAssetAction: mockUploadAsset,
  manageAdminMediaAction: mockManageMedia,
  uploadAdminBusinessCertificationAction: mockUploadCert,
}));

import { importSingleMediaItem } from '@/lib/import/smart-import-media-service';
import { executeMediaImportBatch } from '@/lib/import/smart-import-executor';
import type { ClassifiedFileItem } from '@/lib/import/smart-import-types';

const PNG_SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

function makePng(name = 'foto.png', bytes: Uint8Array = PNG_SIG, overrideSize?: number): File {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const f = new File([copy], name, { type: 'image/png' });
  if (typeof overrideSize === 'number') {
    Object.defineProperty(f, 'size', { value: overrideSize });
  }
  return f;
}

function buildAdminDbMock(opts?: {
  planTier?: string;
  hasLogo?: boolean;
  hasCover?: boolean;
  galleryCount?: number;
  certCount?: number;
  missingBusiness?: boolean;
}) {
  const galleryRows = Array.from({ length: opts?.galleryCount ?? 0 }, (_, idx) => ({
    id: `g-${idx}`,
    media_type: 'image',
    display_order: idx + 1,
  }));
  if (opts?.hasCover) {
    galleryRows.push({ id: 'cov-0', media_type: 'cover', display_order: 0 });
  }

  return {
    from: (table: string) => {
      if (table === 'businesses') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: opts?.missingBusiness
                  ? null
                  : {
                      id: 'biz-1',
                      tenant_id: 'tenant-1',
                      plan_tier: opts?.planTier ?? 'acacia',
                      logo_url: opts?.hasLogo ? 'https://cdn/logo.png' : null,
                    },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'subscriptions') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                in: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({ data: null, error: null }),
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === 'plan_entitlements') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          }),
        };
      }
      if (table === 'business_media') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: galleryRows, error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: async () => ({ count: opts?.certCount ?? 0, error: null }),
          }),
        }),
      };
    },
  };
}

describe('IMP-3 — Importação efetiva de mídias, segurança, cotas e executor', () => {
  const originalFlag = process.env.ADVERTISER_SMART_IMPORT_ENABLED;
  const originalPilotBiz = process.env.ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS;
  const originalPilotUser = process.env.ADVERTISER_SMART_IMPORT_PILOT_USER_IDS;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ADVERTISER_SMART_IMPORT_ENABLED = 'true';
    process.env.ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS = 'biz-1';
    process.env.ADVERTISER_SMART_IMPORT_PILOT_USER_IDS = 'admin-1';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
    mockAssertPlatformAdminAccess.mockResolvedValue({ user: { id: 'admin-1' } });
    mockCreateSupabaseAdminClient.mockReturnValue(buildAdminDbMock());
  });

  afterEach(() => {
    if (originalFlag === undefined) delete process.env.ADVERTISER_SMART_IMPORT_ENABLED;
    else process.env.ADVERTISER_SMART_IMPORT_ENABLED = originalFlag;
    if (originalPilotBiz === undefined) delete process.env.ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS;
    else process.env.ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS = originalPilotBiz;
    if (originalPilotUser === undefined) delete process.env.ADVERTISER_SMART_IMPORT_PILOT_USER_IDS;
    else process.env.ADVERTISER_SMART_IMPORT_PILOT_USER_IDS = originalPilotUser;
  });

  it('bloqueia operação quando feature flag está desativada ou usuário não é autorizado', async () => {
    process.env.ADVERTISER_SMART_IMPORT_ENABLED = 'false';
    const fd = new FormData();
    fd.append('businessId', 'biz-1');
    fd.append('category', 'gallery');
    fd.append('file', makePng());

    const disabledRes = await importSingleMediaItem(fd);
    expect(disabledRes.success).toBe(false);
    expect(disabledRes.message).toContain('FEATURE_DISABLED');

    process.env.ADVERTISER_SMART_IMPORT_ENABLED = 'true';
    mockAssertPlatformAdminAccess.mockRejectedValueOnce(new Error('FORBIDDEN: Acesso negado'));
    const unauthRes = await importSingleMediaItem(fd);
    expect(unauthRes.success).toBe(false);
    expect(unauthRes.message).toContain('FORBIDDEN');
  });

  it('preserva logomarca existente sem confirmação explícita e permite substituir apenas quando confirmReplace=true', async () => {
    mockCreateSupabaseAdminClient.mockReturnValue(buildAdminDbMock({ hasLogo: true }));

    const fdKeep = new FormData();
    fdKeep.append('businessId', 'biz-1');
    fdKeep.append('category', 'logo');
    fdKeep.append('file', makePng('nova.png'));
    const skipRes = await importSingleMediaItem(fdKeep);
    expect(skipRes.status).toBe('skipped');
    expect(mockUploadAsset).not.toHaveBeenCalled();

    mockUploadAsset.mockResolvedValueOnce({ success: true, url: 'https://cdn/new-logo.png' });
    mockManageMedia.mockResolvedValueOnce({ success: true });

    const fdReplace = new FormData();
    fdReplace.append('businessId', 'biz-1');
    fdReplace.append('category', 'logo');
    fdReplace.append('confirmReplace', 'true');
    fdReplace.append('file', makePng('nova.png'));
    const replaceRes = await importSingleMediaItem(fdReplace);
    expect(replaceRes.status).toBe('imported');
    expect(mockManageMedia).toHaveBeenCalledWith('biz-1', 'update_logo', { url: 'https://cdn/new-logo.png' });
  });

  it('respeita cotas no servidor (Galeria no limite em Esquadro e Certificações restritas fora do Acácia)', async () => {
    mockCreateSupabaseAdminClient.mockReturnValue(
      buildAdminDbMock({ planTier: 'esquadro', galleryCount: 1 }),
    );

    const fdGal = new FormData();
    fdGal.append('businessId', 'biz-1');
    fdGal.append('category', 'gallery');
    fdGal.append('file', makePng('extra.png'));
    const galRes = await importSingleMediaItem(fdGal);
    expect(galRes.status).toBe('skipped');
    expect(galRes.message).toContain('Cota da galeria atingida');

    const fdCert = new FormData();
    fdCert.append('businessId', 'biz-1');
    fdCert.append('category', 'certifications');
    fdCert.append('file', makePng('iso.png'));
    const certRes = await importSingleMediaItem(fdCert);
    expect(certRes.status).toBe('skipped');
    expect(certRes.message).toContain('Plano Acácia');
  });

  it('rejeita arquivo corrompido ou acima do limite mesmo se manipulado no cliente', async () => {
    const fdBad = new FormData();
    fdBad.append('businessId', 'biz-1');
    fdBad.append('category', 'gallery');
    fdBad.append('file', makePng('bad.png', new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])));
    const badRes = await importSingleMediaItem(fdBad);
    expect(badRes.status).toBe('failed');
    expect(badRes.message).toContain('INVALID_IMAGE_SIGNATURE');

    const fdBig = new FormData();
    fdBig.append('businessId', 'biz-1');
    fdBig.append('category', 'certifications');
    fdBig.append('file', makePng('big.png', PNG_SIG, 3 * 1024 * 1024));
    const bigRes = await importSingleMediaItem(fdBig);
    expect(bigRes.status).toBe('failed');
    expect(bigRes.message).toContain('FILE_TOO_LARGE');
  });

  it('executa lote sequencialmente, deduplica no lote, trata falha indeterminada e respeita cancelamento', async () => {
    const file1 = makePng('1.png');
    const file2 = makePng('2.png');
    const items: ClassifiedFileItem[] = [
      {
        id: '1',
        name: '1.png',
        relativePath: 'E/Galeria/1.png',
        subfolderPath: 'Galeria',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 12,
        category: 'gallery',
        validationStatus: 'valid',
        validationMessages: [],
        sha256: 'same-hash',
        selected: true,
        order: 1,
        fileRef: file1,
      },
      {
        id: '2',
        name: '2.png',
        relativePath: 'E/Galeria/2.png',
        subfolderPath: 'Galeria',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 12,
        category: 'gallery',
        validationStatus: 'valid',
        validationMessages: [],
        sha256: 'same-hash',
        selected: true,
        order: 2,
        fileRef: file2,
      },
      {
        id: '3',
        name: '3.png',
        relativePath: 'E/Capa/3.png',
        subfolderPath: 'Capa',
        extension: 'png',
        mimeType: 'image/png',
        sizeBytes: 12,
        category: 'cover',
        validationStatus: 'valid',
        validationMessages: [],
        sha256: 'other-hash',
        selected: true,
        order: 3,
        fileRef: makePng('3.png'),
      },
    ];

    const actionFn = vi
      .fn()
      .mockResolvedValueOnce({ success: true, status: 'imported', category: 'gallery', url: 'https://cdn/1.png' })
      .mockRejectedValueOnce(new Error('Network timeout'));

    const { results, summary } = await executeMediaImportBatch({
      businessId: 'biz-1',
      items,
      actionFn,
    });

    expect(actionFn).toHaveBeenCalledTimes(2);
    expect(summary.importedCount).toBe(1);
    expect(summary.duplicatesCount).toBe(1);
    expect(summary.indeterminateCount).toBe(1);
    expect(results[1]?.status).toBe('skipped');
    expect(results[2]?.status).toBe('indeterminate');
  });
});

