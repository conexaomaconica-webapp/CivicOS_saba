import { describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildAdvertiserExcelTemplateBytes,
  MAX_EXCEL_FILE_BYTES,
  parseAdvertiserSpreadsheetBuffer,
  sanitizeBusinessDetailsPayload,
} from '@/lib/import/smart-import-excel';
import { buildAdvertiserImportTemplateZip } from '@/lib/import/zip-template';
import { importBusinessDetailsFromSheet } from '@/lib/import/smart-import-details-service';
import * as serverValidation from '@/lib/import/smart-import-server-validation';
import * as adminService from '@/lib/admin/admin-businesses-service';
import * as seoActions from '@/app/actions/admin-business-seo';

describe('IMP-5 — Importação de Dados Cadastrais via Excel', () => {
  it('template ZIP inclui Dados/dados-anunciante.xlsx válido', () => {
    const zipBytes = buildAdvertiserImportTemplateZip();
    const text = new TextDecoder().decode(zipBytes);
    expect(text).toContain('Dados/dados-anunciante.xlsx');

    const xlsxBytes = buildAdvertiserExcelTemplateBytes();
    const parsed = parseAdvertiserSpreadsheetBuffer(xlsxBytes, xlsxBytes.byteLength);
    expect(parsed.success).toBe(true);
    expect(parsed.sheetName).toBe('Dados Anunciante');
    expect(parsed.fields).toHaveLength(0); // valores vazios no modelo não sobrescrevem nada
  });

  it('extrai campos permitidos, ignora colunas protegidas e normaliza UF', () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['Campo', 'Valor'],
      ['Nome Fantasia', 'Confeitaria Acácia'],
      ['Estado (UF)', 'ba'],
      ['plan_tier', 'diamante'],
      ['tenant_id', 'hack-tenant'],
      ['Telefone', ''],
      ['Título SEO', 'Confeitaria Acácia em Feira'],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, 'Dados');
    const buf = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);

    const res = parseAdvertiserSpreadsheetBuffer(buf, buf.byteLength);
    expect(res.success).toBe(true);
    expect(res.ignoredProtectedColumns).toEqual(['plan_tier', 'tenant_id']);
    expect(res.fields.find((f) => f.field === 'name')?.value).toBe('Confeitaria Acácia');
    expect(res.fields.find((f) => f.field === 'state')?.value).toBe('BA');
    expect(res.fields.find((f) => f.field === 'phone')).toBeUndefined();
    expect(res.fields.find((f) => f.field === 'seo_title')?.value).toBe('Confeitaria Acácia em Feira');
  });

  it('rejeita arquivo acima do limite de 1 MB', () => {
    const res = parseAdvertiserSpreadsheetBuffer(new Uint8Array(10), MAX_EXCEL_FILE_BYTES + 1);
    expect(res.success).toBe(false);
    expect(res.error).toContain('1 MB');
  });

  it('sanitizeBusinessDetailsPayload bloqueia campos protegidos e __proto__', () => {
    const clean = sanitizeBusinessDetailsPayload({
      name: '  Oficina Ordem ',
      plan_tier: 'ouro',
      publication_status: 'published',
      is_active: 'true',
      phone: '   ',
      state: 'sp',
    });
    expect(clean).toEqual({ name: 'Oficina Ordem', state: 'SP' });
  });

  it('importBusinessDetailsFromSheet atualiza cadastro e SEO mantendo flags existentes', async () => {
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

    const detailsSpy = vi
      .spyOn(adminService, 'updateAdminBusinessDetailsAction')
      .mockResolvedValueOnce({ success: true } as never);
    vi.spyOn(seoActions, 'getAdminBusinessSeoAction').mockResolvedValueOnce({
      businessId: 'biz-1',
      slug: 'biz-1',
      name: 'Teste',
      category: null,
      description: null,
      city: null,
      state: null,
      publicationStatus: 'published',
      overrides: {
        seo_title: 'Antigo',
        seo_description: 'Desc antiga',
        seo_og_image_url: 'https://cdn/og.png',
        seo_indexable: true,
      },
      score: {} as never,
      suggestions: {} as never,
    });
    const seoSpy = vi
      .spyOn(seoActions, 'updateAdminBusinessSeoAction')
      .mockResolvedValueOnce({ success: true });

    const res = await importBusinessDetailsFromSheet({
      businessId: 'biz-1',
      fields: {
        name: 'Nova Empresa',
        plan_tier: 'diamante',
        seo_title: 'Novo Título SEO',
      },
    });

    expect(res.success).toBe(true);
    expect(res.status).toBe('imported');
    expect(res.updatedFields).toEqual(['name', 'seo_title']);
    expect(detailsSpy).toHaveBeenCalledWith('biz-1', { name: 'Nova Empresa' });
    expect(seoSpy).toHaveBeenCalledWith('biz-1', {
      seo_title: 'Novo Título SEO',
      seo_description: 'Desc antiga',
      seo_og_image_url: 'https://cdn/og.png',
      seo_indexable: true,
    });
  });
});

