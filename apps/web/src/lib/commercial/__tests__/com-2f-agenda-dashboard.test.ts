import { describe, expect, it } from 'vitest';
import {
  buildAlertIdempotencyKey,
  computeCommercialDashboardMetrics,
  resolveAgendaDisplayStatus,
} from '../agenda-dashboard-domain';

describe('COM-2F · Domínio de Dashboard, Indicadores, Agenda e Alertas', () => {
  it('retorna zeros coerentes para carteira vazia', () => {
    const m = computeCommercialDashboardMetrics({
      leads: [],
      activities: [],
      agendaItems: [],
    });
    expect(m.totalPortfolioLeads).toBe(0);
    expect(m.uniqueCompaniesCount).toBe(0);
    expect(m.qualifiedOverVisitsRatePct).toBe(0);
    expect(m.wonOverQualifiedRatePct).toBe(0);
  });

  it('calcula indicadores reais, empresas únicas, produtividade D05 e exclui históricas não validadas', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const m = computeCommercialDashboardMetrics({
      now,
      leads: [
        {
          id: 'l1',
          status: 'won',
          representative_id: 'rep1',
          protection_state: 'protected_qualified',
          protection_expires_at: '2026-12-29T12:00:00.000Z', // expiring_soon (3d)
          company_name: 'Empresa Alfa',
        },
        {
          id: 'l2',
          status: 'negotiation',
          representative_id: 'rep1',
          protection_state: 'reserved_visit',
          protection_expires_at: '2027-01-02T12:00:00.000Z',
          company_name: 'empresa alfa', // mesma empresa (dedup case-insensitive)
        },
        {
          id: 'l3',
          status: 'new',
          representative_id: null,
          protection_state: 'released',
          protection_expires_at: null,
          company_name: 'Empresa Beta',
        },
      ],
      activities: [
        {
          id: 'a1',
          lead_id: 'l1',
          activity_type: 'in_person_visit',
          responsible_user_id: 'partner-b',
          is_qualified_contact: true,
          source_origin: 'partner_on_behalf',
        },
        {
          id: 'a2',
          lead_id: 'l2',
          activity_type: 'in_person_visit',
          responsible_user_id: 'partner-a',
          is_qualified_contact: false,
          source_origin: 'import_pending', // deve ser ignorada
        },
      ],
      agendaItems: [
        {
          id: 'ag1',
          status: 'planned',
          scheduled_at: '2026-12-25T10:00:00.000Z', // atrasado
          item_type: 'planned_visit',
        },
        {
          id: 'ag2',
          status: 'planned',
          scheduled_at: '2026-12-27T10:00:00.000Z', // pendente
          item_type: 'commercial_return',
        },
      ],
    });

    expect(m.totalPortfolioLeads).toBe(3);
    expect(m.uniqueCompaniesCount).toBe(2);
    expect(m.availableLeads).toBe(1);
    expect(m.recentlyReleasedLeads).toBe(1);
    expect(m.activeReservations).toBe(1);
    expect(m.activeProtections).toBe(1);
    expect(m.expiringSoonProtections).toBe(1);
    expect(m.completedVisits).toBe(1);
    expect(m.qualifiedContacts).toBe(1);
    expect(m.closedSalesWon).toBe(1);
    expect(m.qualifiedOverVisitsRatePct).toBe(100);
    expect(m.wonOverQualifiedRatePct).toBe(100);
    expect(m.overdueReturns).toBe(1);
    expect(m.pendingReturns).toBe(1);
    expect(m.productivityByResponsible['partner-b']).toBe(1);
    expect(m.productivityByResponsible['partner-a']).toBeUndefined();
  });

  it('classifica compromisso atrasado em UTC e gera chave idempotente de alerta', () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    expect(resolveAgendaDisplayStatus('planned', '2026-12-26T11:59:00.000Z', now)).toBe('overdue');
    expect(resolveAgendaDisplayStatus('planned', '2026-12-26T13:00:00.000Z', now)).toBe('planned');
    expect(resolveAgendaDisplayStatus('completed', '2026-12-20T10:00:00.000Z', now)).toBe('completed');

    expect(
      buildAlertIdempotencyKey({
        alertType: 'protection_expiring_5d',
        entityId: 'lead-1',
        bucketDateIso: '2026-12-26T12:00:00.000Z',
      })
    ).toBe('protection_expiring_5d:lead-1:2026-12-26');
  });
});

