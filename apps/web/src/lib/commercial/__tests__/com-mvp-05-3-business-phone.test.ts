import { describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; columns: string }>,
}));

vi.mock('../commercial-secrets', () => ({
  dedupeKeyKey: () => 'test-only-key',
}));

vi.mock('../crm-pilot-access', () => ({
  requireCrmPilotActor: () => Promise.resolve({
    userId: 'pilot-user',
    tenantId: 'tenant-test',
    authorizedTerritoryIds: ['hq'],
    adminDb: {
      from: (table: string) => ({
        select: (columns: string) => {
          fixture.calls.push({ table, columns });
          return {
            eq: () => ({
              order: () => ({
                range: () => Promise.resolve(
                  table === 'businesses'
                    ? columns === 'id, name, cnpj, cnpj_cpf, phone, business_locations!fk_bus_loc_business(city)'
                      ? {
                          data: [{
                            id: 'business-test',
                            name: 'Empresa Teste',
                            cnpj: null,
                            cnpj_cpf: '12345678000190',
                            phone: '75999990000',
                            business_locations: [
                              { city: 'Feira de Santana' },
                            ],
                          }],
                          error: null,
                        }
                      : {
                          data: null,
                          error: {
                            message: 'Consulta incompatível com businesses',
                          },
                        }
                    : { data: [], error: null },
                ),
              }),
            }),
          };
        },
      }),
    },
  }),
}));

import { previewCommercialImportAction } from '../commercial-import-service';

describe('COM-MVP-05.3 - schema de contatos dos anunciantes', () => {
  it('consulta o telefone real e preserva a deduplicação', async () => {
    const csv = [
      'Empresa,CNPJ,Telefone,Cidade',
      'Empresa Teste,12345678000190,,Feira de Santana',
      'Outra Empresa,,75999990000,Salvador',
      'Prospect Novo,,71911112222,Salvador',
    ].join('\n');

    const form = new FormData();
    form.set('file', new File([csv], 'empresas.csv', {
      type: 'text/csv',
    }));
    form.set('mappingJson', JSON.stringify({
      company_name: 'Empresa',
      tax_id: 'CNPJ',
      phone: 'Telefone',
      city: 'Cidade',
    }));

    const result = await previewCommercialImportAction(form);

    expect(result.success).toBe(true);
    expect(result.data?.counts).toMatchObject({
      total: 3,
      new: 1,
      associated_existing: 1,
      pending_review: 1,
      error: 0,
    });

    expect(fixture.calls).toContainEqual({
      table: 'businesses',
      columns: 'id, name, cnpj, cnpj_cpf, phone, business_locations!fk_bus_loc_business(city)',
    });
  });
});
