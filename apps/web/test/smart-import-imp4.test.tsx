import { describe, expect, it, vi } from 'vitest';
import { executeFullImportBatch } from '@/lib/import/smart-import-executor';
import { importSingleBenefitItem, importSingleServiceItem } from '@/lib/import/smart-import-catalog-service';
import * as serverValidation from '@/lib/import/smart-import-server-validation';
import * as adminService from '@/lib/admin/admin-businesses-service';
import type { BenefitProposal, ServiceProposal } from '@/lib/import/smart-import-types';

describe('IMP-4 — Importação de Serviços e Benefícios', () => {
  it('importSingleServiceItem bloqueia título curto e cota excedida', async () => {
    const fdShort = new FormData();
    fdShort.append('businessId', 'biz-1');
    fdShort.append('title', 'A');
    const resShort = await importSingleServiceItem(fdShort);
    expect(resShort.success).toBe(false);
    expect(resShort.status).toBe('failed');

    vi.spyOn(serverValidation, 'verifySmartImportBusinessContext').mockResolvedValueOnce({
      businessId: 'biz-1',
      tenantId: 't-1',
      planTier: 'prata',
      galleryCount: 0,
      galleryLimit: 10,
      servicesCount: 5,
      servicesLimit: 5,
      benefitsCount: 0,
      benefitsLimit: 2,
      certificationsCount: 0,
      certificationsLimit: 2,
      existingLogoUrl: null,
      existingCoverUrl: null,
    });

    const fdQuota = new FormData();
    fdQuota.append('businessId', 'biz-1');
    fdQuota.append('title', 'Consultoria Jurídica');
    const resQuota = await importSingleServiceItem(fdQuota);
    expect(resQuota.status).toBe('skipped');
    expect(resQuota.message).toContain('Cota de serviços atingida');
  });

  it('importSingleServiceItem ignora serviço duplicado por título normalizado', async () => {
    vi.spyOn(serverValidation, 'verifySmartImportBusinessContext').mockResolvedValueOnce({
      businessId: 'biz-1',
      tenantId: 't-1',
      planTier: 'ouro',
      galleryCount: 0,
      galleryLimit: 10,
      servicesCount: 1,
      servicesLimit: 10,
      benefitsCount: 0,
      benefitsLimit: 5,
      certificationsCount: 0,
      certificationsLimit: 5,
      existingLogoUrl: null,
      existingCoverUrl: null,
    });

    vi.spyOn(serverValidation, 'getSmartImportAdminClient').mockReturnValue({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            eq: (
              table === 'business_import_operations'
                ? () => ({
                    eq: () => ({
                      maybeSingle: async () => ({
                        data: null,
                        error: { message: 'business_import_operations does not exist' },
                      }),
                    }),
                  })
                : async () => ({ data: [{ id: 's-1', name: 'Assessoria Contábil' }] })
            ),
          }),
        }),
      }),
    } as never);

    const fd = new FormData();
    fd.append('businessId', 'biz-1');
    fd.append('title', 'assessoria contabil');
    const res = await importSingleServiceItem(fd);
    expect(res.success).toBe(true);
    expect(res.status).toBe('skipped');
    expect(res.deduplicated).toBe(true);
  });

  it('importSingleBenefitItem salva como rascunho quando falta descrição e desconto', async () => {
    vi.spyOn(serverValidation, 'verifySmartImportBusinessContext').mockResolvedValueOnce({
      businessId: 'biz-1',
      tenantId: 't-1',
      planTier: 'ouro',
      galleryCount: 0,
      galleryLimit: 10,
      servicesCount: 0,
      servicesLimit: 10,
      benefitsCount: 0,
      benefitsLimit: 5,
      certificationsCount: 0,
      certificationsLimit: 5,
      existingLogoUrl: null,
      existingCoverUrl: null,
    });

    vi.spyOn(serverValidation, 'getSmartImportAdminClient').mockReturnValue({
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            eq: (
              table === 'business_import_operations'
                ? () => ({
                    eq: () => ({
                      maybeSingle: async () => ({
                        data: null,
                        error: { message: 'business_import_operations does not exist' },
                      }),
                    }),
                  })
                : async () => ({ data: [] })
            ),
          }),
        }),
      }),
    } as never);

    const createSpy = vi
      .spyOn(adminService, 'manageAdminBenefitAction')
      .mockResolvedValueOnce({ success: true } as never);

    const fd = new FormData();
    fd.append('businessId', 'biz-1');
    fd.append('title', 'Clube VIP');
    fd.append('isActive', 'true');
    const res = await importSingleBenefitItem(fd);

    expect(res.success).toBe(true);
    expect(res.status).toBe('imported');
    expect(res.message).toContain('rascunho');
    expect(createSpy).toHaveBeenCalledWith(
      'biz-1',
      'create',
      expect.objectContaining({
        title: 'Clube VIP',
        is_active: false,
      }),
    );
  });

  it('executeFullImportBatch envia serviços e benefícios selecionados sequencialmente', async () => {
    const services: ServiceProposal[] = [
      {
        key: 'svc-1',
        folderName: '01-Consultoria',
        suggestedTitle: 'Consultoria',
        suggestedOrder: 1,
        title: 'Consultoria Empresarial',
        description: 'Atendimento completo',
        images: [],
        selectedImageId: null,
        textFiles: [],
        selectedTextFileId: null,
        pendingFields: [],
        selected: true,
      },
    ];
    const benefits: BenefitProposal[] = [
      {
        key: 'ben-1',
        folderName: '01-Desconto',
        suggestedTitle: 'Desconto',
        suggestedOrder: 1,
        title: 'Desconto Fraterno',
        description: '15% na primeira consulta',
        discountPercentage: 15,
        externalUrl: 'https://exemplo.com.br',
        publishImmediately: true,
        images: [],
        selectedImageId: null,
        textFiles: [],
        selectedTextFileId: null,
        pendingFields: [],
        selected: true,
      },
    ];

    const mediaFn = vi.fn();
    const svcFn = vi.fn(async () => ({
      success: true,
      status: 'imported' as const,
      category: 'services' as const,
      message: 'Serviço OK',
    }));
    const benFn = vi.fn(async () => ({
      success: true,
      status: 'imported' as const,
      category: 'benefits' as const,
      message: 'Benefício OK',
    }));

    const { results, summary } = await executeFullImportBatch({
      businessId: 'biz-1',
      items: [],
      services,
      benefits,
      mediaActionFn: mediaFn,
      serviceActionFn: svcFn,
      benefitActionFn: benFn,
    });

    expect(mediaFn).not.toHaveBeenCalled();
    expect(svcFn).toHaveBeenCalledTimes(1);
    expect(benFn).toHaveBeenCalledTimes(1);
    expect(results).toHaveLength(2);
    expect(summary.importedCount).toBe(2);
    expect(summary.updatedCategories).toContain('services');
    expect(summary.updatedCategories).toContain('benefits');
  });
});

