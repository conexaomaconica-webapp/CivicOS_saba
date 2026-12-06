import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_EXCEL_FIELD_SPECS,
  buildAdvertiserExcelTemplateBytes,
  buildXlsxFromAoa,
  MAX_EXCEL_FILE_BYTES,
  parseAdvertiserSpreadsheetBuffer,
  sanitizeBusinessDetailsPayload,
} from '@/lib/import/smart-import-excel';
import { buildZipArchive } from '@/lib/import/zip-archive';
import { buildAdvertiserImportTemplateZip } from '@/lib/import/zip-template';
import { importBusinessDetailsFromSheet } from '@/lib/import/smart-import-details-service';
import * as serverValidation from '@/lib/import/smart-import-server-validation';
import * as adminService from '@/lib/admin/admin-businesses-service';
import * as seoActions from '@/app/actions/admin-business-seo';

describe('IMP-5 / IMP-9 — Parser Excel Endurecido (Zero xlsx@0.18.5)', () => {
  const prevSmartFlag = process.env.ADVERTISER_SMART_IMPORT_ENABLED;
  const prevExcelFlag = process.env.ADVERTISER_SMART_IMPORT_EXCEL_ENABLED;

  afterEach(() => {
    process.env.ADVERTISER_SMART_IMPORT_ENABLED = prevSmartFlag;
    process.env.ADVERTISER_SMART_IMPORT_EXCEL_ENABLED = prevExcelFlag;
    vi.restoreAllMocks();
  });

  it('template ZIP inclui Dados/dados-anunciante.xlsx válido sem campos preenchidos', async () => {
    const zipBytes = buildAdvertiserImportTemplateZip();
    const text = new TextDecoder().decode(zipBytes);
    expect(text).toContain('Dados/dados-anunciante.xlsx');

    const xlsxBytes = buildAdvertiserExcelTemplateBytes();
    const parsed = await parseAdvertiserSpreadsheetBuffer(xlsxBytes, xlsxBytes.byteLength);
    expect(parsed.success).toBe(true);
    expect(parsed.sheetName).toBe('Dados Anunciante');
    expect(parsed.fields).toHaveLength(0);
    expect(ALLOWED_EXCEL_FIELD_SPECS).toHaveLength(27);
  });

  it('preserva zeros iniciais em CNPJ/CPF, WhatsApp e CEP e ignora campos protegidos e fórmulas', async () => {
    const buf = buildXlsxFromAoa([
      ['Campo', 'Valor'],
      ['Nome Fantasia', 'Confeitaria Acácia'],
      ['CNPJ / CPF', '00123456000190'],
      ['WhatsApp', '07599990000'],
      ['CEP', '01310-100'],
      ['Estado (UF)', 'ba'],
      ['plan_tier', 'diamante'],
      ['tenant_id', 'hack-tenant'],
      ['publication_status', 'published'],
      ['slug', 'slug-forjado'],
      ['Telefone', ''],
      ['Website', '=HYPERLINK("https://evil.test","clique")'],
      ['Título SEO', 'Confeitaria Acácia em Feira'],
    ]);

    const res = await parseAdvertiserSpreadsheetBuffer(buf, buf.byteLength);
    expect(res.success).toBe(true);
    expect(res.ignoredProtectedColumns).toEqual([
      'plan_tier',
      'tenant_id',
      'publication_status',
      'slug',
    ]);
    expect(res.ignoredFormulaColumns).toContain('Website');
    expect(res.fields.find((f) => f.field === 'name')?.value).toBe('Confeitaria Acácia');
    expect(res.fields.find((f) => f.field === 'cnpj_cpf')?.value).toBe('00123456000190');
    expect(res.fields.find((f) => f.field === 'whatsapp')?.value).toBe('07599990000');
    expect(res.fields.find((f) => f.field === 'postal_code')?.value).toBe('01310-100');
    expect(res.fields.find((f) => f.field === 'state')?.value).toBe('BA');
    expect(res.fields.find((f) => f.field === 'phone')).toBeUndefined();
    expect(res.fields.find((f) => f.field === 'website')).toBeUndefined();
    expect(res.fields.find((f) => f.field === 'seo_title')?.value).toBe('Confeitaria Acácia em Feira');
  });

  it('suporta CSV UTF-8 com delimitador ; preservando zeros iniciais', async () => {
    const csv = '\uFEFFCampo;Valor\nCNPJ / CPF;00987654000100\nTelefone;07532210000\nCidade;Feira de Santana\n';
    const bytes = new TextEncoder().encode(csv);
    const res = await parseAdvertiserSpreadsheetBuffer(bytes, bytes.byteLength);
    expect(res.success).toBe(true);
    expect(res.sheetName).toBe('CSV');
    expect(res.fields.find((f) => f.field === 'cnpj_cpf')?.value).toBe('00987654000100');
    expect(res.fields.find((f) => f.field === 'phone')?.value).toBe('07532210000');
  });

  it('rejeita arquivo > 1 MB, arquivo corrompido e formato legado .xls', async () => {
    const tooBig = await parseAdvertiserSpreadsheetBuffer(new Uint8Array(10), MAX_EXCEL_FILE_BYTES + 1);
    expect(tooBig.success).toBe(false);
    expect(tooBig.error).toContain('1 MB');

    const malformedZip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x01, 0x02]);
    const badRes = await parseAdvertiserSpreadsheetBuffer(malformedZip, malformedZip.byteLength);
    expect(badRes.success).toBe(false);

    const legacyXls = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    const xlsRes = await parseAdvertiserSpreadsheetBuffer(legacyXls, legacyXls.byteLength);
    expect(xlsRes.success).toBe(false);
    expect(xlsRes.error).toContain('.xls');
  });

  it('bloqueia macros (vbaProject.bin), links externos, XXE e excesso de entradas ZIP', async () => {
    const enc = new TextEncoder();

    const withMacro = buildZipArchive([
      { name: 'xl/worksheets/sheet1.xml', data: enc.encode('<worksheet><sheetData/></worksheet>') },
      { name: 'xl/vbaProject.bin', data: new Uint8Array([1, 2, 3]) },
    ]);
    const macroRes = await parseAdvertiserSpreadsheetBuffer(withMacro, withMacro.byteLength);
    expect(macroRes.success).toBe(false);
    expect(macroRes.error).toContain('macro');

    const withExtLink = buildZipArchive([
      { name: 'xl/worksheets/sheet1.xml', data: enc.encode('<worksheet><sheetData/></worksheet>') },
      { name: 'xl/externalLinks/externalLink1.xml', data: enc.encode('<externalLink/>') },
    ]);
    const extRes = await parseAdvertiserSpreadsheetBuffer(withExtLink, withExtLink.byteLength);
    expect(extRes.success).toBe(false);
    expect(extRes.error).toContain('vínculo externo');

    const withXxe = buildZipArchive([
      {
        name: 'xl/worksheets/sheet1.xml',
        data: enc.encode('<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><worksheet/>'),
      },
    ]);
    const xxeRes = await parseAdvertiserSpreadsheetBuffer(withXxe, withXxe.byteLength);
    expect(xxeRes.success).toBe(false);
    expect(xxeRes.error).toContain('DOCTYPE');

    const tooManyEntries = buildZipArchive(
      Array.from({ length: 70 }, (_, idx) => ({
        name: `entry_${idx}.txt`,
        data: enc.encode('ok'),
      })),
    );
    const bombRes = await parseAdvertiserSpreadsheetBuffer(tooManyEntries, tooManyEntries.byteLength);
    expect(bombRes.success).toBe(false);
    expect(bombRes.error).toContain('64');
  });

  it('bloqueia fórmula XML (<f>) sem executar conteúdo', async () => {
    const enc = new TextEncoder();
    const withFormula = buildZipArchive([
      {
        name: 'xl/worksheets/sheet1.xml',
        data: enc.encode(
          '<worksheet><sheetData>' +
            '<row r="1"><c r="A1" t="inlineStr"><is><t>Campo</t></is></c><c r="B1" t="inlineStr"><is><t>Valor</t></is></c></row>' +
            '<row r="2"><c r="A2" t="inlineStr"><is><t>Nome Fantasia</t></is></c><c r="B2"><f>1+1</f><v>2</v></c></row>' +
            '</sheetData></worksheet>',
        ),
      },
    ]);
    const res = await parseAdvertiserSpreadsheetBuffer(withFormula, withFormula.byteLength);
    expect(res.success).toBe(true);
    expect(res.fields).toHaveLength(0);
    expect(res.ignoredFormulaColumns).toContain('células com fórmula XML');
  });

  it('sanitizeBusinessDetailsPayload bloqueia campos protegidos, fórmulas e __proto__', () => {
    const clean = sanitizeBusinessDetailsPayload({
      name: '  Oficina Ordem ',
      plan_tier: 'ouro',
      publication_status: 'published',
      is_active: 'true',
      slug: 'outro-slug',
      phone: '   ',
      website: '=CMD()',
      state: 'sp',
    });
    expect(clean).toEqual({ name: 'Oficina Ordem', state: 'SP' });
  });

  it('respeita feature flag ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false e trata falha parcial cadastro vs SEO', async () => {
    process.env.ADVERTISER_SMART_IMPORT_ENABLED = 'true';
    process.env.ADVERTISER_SMART_IMPORT_EXCEL_ENABLED = 'false';

    const blocked = await importBusinessDetailsFromSheet({
      businessId: 'biz-1',
      fields: { name: 'Empresa X' },
    });
    expect(blocked.success).toBe(false);
    expect(blocked.status).toBe('skipped');

    process.env.ADVERTISER_SMART_IMPORT_EXCEL_ENABLED = 'true';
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

    vi.spyOn(adminService, 'updateAdminBusinessDetailsAction').mockResolvedValueOnce({
      success: true,
    } as never);
    vi.spyOn(seoActions, 'getAdminBusinessSeoAction').mockResolvedValueOnce(null);
    vi.spyOn(seoActions, 'updateAdminBusinessSeoAction').mockResolvedValueOnce({
      success: false,
      error: 'Falha simulada no SEO',
    });

    const partial = await importBusinessDetailsFromSheet({
      businessId: 'biz-1',
      fields: { name: 'Empresa Salva', seo_title: 'Título Falhou' },
    });
    expect(partial.success).toBe(false);
    expect(partial.partialSuccess).toBe(true);
    expect(partial.updatedFields).toEqual(['name']);
    expect(partial.message).toContain('Dados cadastrais salvos');
  });
});
