import { describe, expect, it } from 'vitest';
import {
  classifyImportRowDuplication,
  cleanPreservingLeadingZeros,
  detectColumnMapping,
  generateImportTemplateCsv,
  normalizeTaxId,
  sanitizeCsvCell,
  type ExistingEntityFingerprint,
  type NormalizedImportRow,
} from '../commercial-import-domain';

function makeRow(overrides: Partial<NormalizedImportRow> = {}): NormalizedImportRow {
  return {
    rowNumber: 2,
    companyName: 'Alfa Materiais Ltda',
    legalName: null,
    tradeName: null,
    contactName: 'Joao Silva',
    taxIdRaw: '01.234.567/0001-89',
    taxIdType: 'cnpj',
    taxIdNormalized: '01234567000189',
    countryCode: 'BR',
    adminDivision: 'BA',
    city: 'Feira de Santana',
    neighborhood: null,
    address: null,
    postalCode: '04401-000',
    phone: '07532210000',
    whatsapp: '75999990000',
    email: 'alfa@exemplo.com',
    segment: 'Construcao',
    website: null,
    socialLinks: null,
    prospectorName: 'Eduardo',
    visitorName: null,
    visitDate: null,
    contactOutcome: null,
    commercialStatus: null,
    notes: null,
    sourceOrigin: 'planilha_teste',
    hasHistoricalVisit: false,
    ...overrides,
  };
}

describe('COM-2A — Domínio de Importação Comercial Inteligente', () => {
  it('preserva zeros iniciais de documentos, telefones e CEPs e neutraliza CSV injection', () => {
    expect(cleanPreservingLeadingZeros('01234567000189')).toBe('01234567000189');
    expect(cleanPreservingLeadingZeros('04401-000')).toBe('04401-000');
    expect(normalizeTaxId('01.234.567/0001-89', null, 'BR')).toEqual({
      type: 'cnpj',
      normalized: '01234567000189',
    });
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(generateImportTemplateCsv()).toContain('Nome da empresa');
  });

  it('reconhece cabeçalhos com variações de nomes automaticamente', () => {
    const map = detectColumnMapping(['Empresa', 'CNPJ/CPF', 'Zap', 'UF', 'Municipio', 'Quem Visitou', 'Data Visita']);
    expect(map.company_name).toBe('Empresa');
    expect(map.tax_id).toBe('CNPJ/CPF');
    expect(map.whatsapp).toBe('Zap');
    expect(map.admin_division).toBe('UF');
    expect(map.city).toBe('Municipio');
    expect(map.visitor_name).toBe('Quem Visitou');
    expect(map.visit_date).toBe('Data Visita');
  });

  it('executa deduplicação conservadora preservando filiais distintas e separando match forte de duvidoso', () => {
    const existing: ExistingEntityFingerprint[] = [
      {
        id: 'biz-1',
        kind: 'business',
        companyName: 'Alfa Materiais Matriz',
        countryCode: 'BR',
        taxIdType: 'cnpj',
        taxIdNormalized: '01234567000189',
        city: 'Feira de Santana',
        phoneDigits: '75999990000',
      },
      {
        id: 'lead-1',
        kind: 'lead',
        companyName: 'Beta Servicos',
        countryCode: 'BR',
        taxIdType: null,
        taxIdNormalized: null,
        city: 'Salvador',
        phoneDigits: '71988887777',
      },
    ];

    // Match forte com empresa já cadastrada -> associated_existing
    const matchBusiness = classifyImportRowDuplication(makeRow(), existing, []);
    expect(matchBusiness.decision).toBe('associated_existing');
    expect(matchBusiness.matchedBusinessId).toBe('biz-1');

    // Filial distinta (/0002-70) -> NÃO é duplicata forte!
    const distinctBranch = classifyImportRowDuplication(
      makeRow({
        companyName: 'Alfa Materiais Filial 2',
        taxIdRaw: '01.234.567/0002-70',
        taxIdNormalized: '01234567000270',
        whatsapp: '75988881111',
        phone: null,
      }),
      existing,
      [],
    );
    expect(distinctBranch.decision).toBe('new');

    // Match duvidoso (mesmo nome + cidade sem CNPJ) -> pending_review (nunca fusão automática)
    const weakMatch = classifyImportRowDuplication(
      makeRow({
        companyName: 'Beta Serviços',
        taxIdRaw: null,
        taxIdType: null,
        taxIdNormalized: null,
        city: 'Salvador',
        whatsapp: '71911112222',
      }),
      existing,
      [],
    );
    expect(weakMatch.decision).toBe('pending_review');
    expect(weakMatch.matchedLeadId).toBe('lead-1');
  });
});

