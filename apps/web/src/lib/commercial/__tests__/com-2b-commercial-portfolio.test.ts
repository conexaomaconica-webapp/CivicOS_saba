import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPortfolioExportCsv,
  clampPagination,
  deriveAvailabilityState,
  groupPortfolioByKanban,
  type PortfolioLeadItem,
} from '../portfolio-domain';

function makeLead(overrides: Partial<PortfolioLeadItem> = {}): PortfolioLeadItem {
  return {
    id: 'lead-1',
    tenant_id: 'tenant-a',
    territory_id: 'terr-fsa',
    company_name: 'Empresa Teste FSA',
    contact_name: 'Maria',
    contact_email: 'maria@teste.com',
    contact_phone: '75999990000',
    country_code: 'BR',
    state: 'BA',
    city: 'Feira de Santana',
    tax_id_type: 'cnpj',
    tax_id_normalized: '01234567000189',
    funnel_stage: 'new',
    availability_state: 'free',
    assigned_representative_id: null,
    assigned_label: 'Não atribuída',
    has_pending_historical_visit: false,
    is_existing_advertiser: false,
    has_pending_dedup_review: false,
    notes: null,
    created_at: '2026-12-25T10:00:00.000Z',
    ...overrides,
  };
}

describe('COM-2B — Carteira Compartilhada e Central de Prospecção', () => {
  it('aplica limites de paginação server-side com máximo de 100 registros por página', () => {
    expect(clampPagination(0, 500)).toEqual({ page: 1, pageSize: 100, from: 0, to: 99 });
    expect(clampPagination(2, 25)).toEqual({ page: 2, pageSize: 25, from: 25, to: 49 });
  });

  it('nunca cria proteção automática para lead importado ou atribuído e identifica anunciante existente', () => {
    expect(deriveAvailabilityState({ isExistingAdvertiser: false, assignedRepresentativeId: null })).toBe('free');
    expect(deriveAvailabilityState({ isExistingAdvertiser: false, assignedRepresentativeId: 'rep-1' })).toBe('assigned');
    expect(deriveAvailabilityState({ isExistingAdvertiser: true, assignedRepresentativeId: null })).toBe(
      'active_advertiser',
    );
  });

  it('agrupa oportunidades corretamente no Kanban e protege exportação contra CSV injection', () => {
    const leads = [
      makeLead({ id: 'l1', funnel_stage: 'identified', company_name: '=HYPERLINK("http://evil")' }),
      makeLead({ id: 'l2', funnel_stage: 'negotiating', company_name: 'Comercio Central' }),
    ];
    const kanban = groupPortfolioByKanban(leads);
    expect(kanban.new).toHaveLength(1);
    expect(kanban.negotiating).toHaveLength(1);

    const csv = buildPortfolioExportCsv(leads);
    expect(csv).toContain('"\'=HYPERLINK(""http://evil"")"');
    expect(csv).toContain('Comercio Central');
  });

  it('garante autorização server-side por papéis/vínculos reais sem nomes hardcoded', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/commercial/portfolio-service.ts'), 'utf8');
    expect(src).toContain('requireCrmPilotActor()');
    const guard = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/commercial/crm-pilot-access.ts'), 'utf8');
    expect(guard).toContain('isComCrmPortfolioEnvEnabled()');
    expect(guard).toContain('resolveStrictDomainTenantId');
    expect(guard).toContain('commercial_territory_memberships');
    expect(src).not.toMatch(/Eduardo|Henrique|Douglas/i);
  });
});

