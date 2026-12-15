import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SMART_ROTATION_SETTINGS,
  computeRotationDistribution,
  normalizePlanCode,
  simulateRotationCycles,
  validateRotationSettings,
  type RotationCandidateInput,
} from '../smart-rotation-engine';

function makeSyntheticBusinesses(count: number, categories = ['advocacia', 'saude', 'tecnologia', 'construcao', 'alimentacao', 'servicos']): RotationCandidateInput[] {
  const plans = ['esquadro', 'compasso', 'acacia', 'ouro', 'prata', 'bronze'];
  const baseDate = new Date('2025-06-01T12:00:00Z').getTime();
  return Array.from({ length: count }, (_, idx) => ({
    id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
    name: `Empresa ${String(idx + 1).padStart(5, '0')}`,
    category_slug: categories[idx % categories.length] ?? null,
    plan_code: plans[idx % plans.length] ?? 'esquadro',
    published_at: new Date(baseDate + idx * 86_400_000).toISOString(),
    weighted_impressions: (idx * 7) % 120,
  }));
}

describe('IMPULSO — Validação de Configurações', () => {
  it('mantém todas as funcionalidades novas desligadas por padrão e pesos 40/35/15/10/0', () => {
    expect(DEFAULT_SMART_ROTATION_SETTINGS.rotation_enabled).toBe(false);
    expect(DEFAULT_SMART_ROTATION_SETTINGS.smart_boost_enabled).toBe(false);
    expect(DEFAULT_SMART_ROTATION_SETTINGS.consider_plan_priority).toBe(false);
    expect(DEFAULT_SMART_ROTATION_SETTINGS.apply_on_home).toBe(true);
    expect(DEFAULT_SMART_ROTATION_SETTINGS.apply_on_directory_without_search).toBe(false);
    expect(DEFAULT_SMART_ROTATION_SETTINGS.weights).toEqual({
      impressions_deficit: 40,
      time_without_exposure: 35,
      plan_priority: 0,
      new_business: 15,
      controlled_random: 10,
    });
  });

  it('impede smart_boost_enabled=true quando rotation_enabled=false', () => {
    const res = validateRotationSettings({
      rotation_enabled: false,
      smart_boost_enabled: true,
    });
    expect(res.valid).toBe(false);
    expect(res.normalized.smart_boost_enabled).toBe(false);
    expect(res.errors.some((e) => e.includes('rotatividade automática'))).toBe(true);
  });

  it('rejeita soma de pesos diferente de 100%', () => {
    const res = validateRotationSettings({
      rotation_enabled: true,
      weights: {
        impressions_deficit: 50,
        time_without_exposure: 25,
        plan_priority: 20,
        new_business: 15,
        controlled_random: 10,
      },
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('100%'))).toBe(true);
  });

  it('normaliza aliases legados de planos comerciais', () => {
    expect(normalizePlanCode('ouro')).toBe('acacia');
    expect(normalizePlanCode('acacia')).toBe('acacia');
    expect(normalizePlanCode('prata')).toBe('compasso');
    expect(normalizePlanCode('compasso')).toBe('compasso');
    expect(normalizePlanCode('bronze')).toBe('esquadro');
    expect(normalizePlanCode('esquadro')).toBe('esquadro');
    expect(normalizePlanCode(null)).toBe('esquadro');
  });
});

describe('IMPULSO-1 — Rotatividade Equilibrada', () => {
  it('cobre 100% das 36 empresas em 3 ciclos com 12 posições e sem repetições consecutivas', () => {
    const candidates = makeSyntheticBusinesses(36);
    const settings = {
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      rotation_enabled: true,
      smart_boost_enabled: false,
      diversify_segments: false,
      avoid_consecutive_first_page: true,
      first_page_size: 12,
      renewal_interval_hours: 3 as const,
    };

    const sim = simulateRotationCycles({
      candidates,
      settings,
      durationHours: 9, // 3 ciclos de 3h
      baseSeed: 'test-36',
    });

    expect(sim.totalCycles).toBe(3);
    expect(sim.firstPageCoverageCount).toBe(36);
    expect(sim.firstPageCoveragePct).toBe(100);
    expect(sim.minFirstPageAppearances).toBe(1);
    expect(sim.maxFirstPageAppearances).toBe(1);
    expect(sim.maxConsecutiveFirstPage).toBe(1);
  });

  it('mantém determinismo para o mesmo ciclo e semente e varia entre ciclos', () => {
    const candidates = makeSyntheticBusinesses(24);
    const settings = { ...DEFAULT_SMART_ROTATION_SETTINGS, rotation_enabled: true };

    const c1a = computeRotationDistribution({ candidates, settings, cycleNumber: 1, seed: 's1' });
    const c1b = computeRotationDistribution({ candidates, settings, cycleNumber: 1, seed: 's1' });
    const c2 = computeRotationDistribution({ candidates, settings, cycleNumber: 2, seed: 's2' });

    expect(c1a.map((i) => i.business_id)).toEqual(c1b.map((i) => i.business_id));
    expect(c1a.map((i) => i.business_id)).not.toEqual(c2.map((i) => i.business_id));
    expect(new Set(c1a.map((i) => i.business_id)).size).toBe(24);
  });

  it('trata corretamente conjuntos menores (5) e iguais (12) ao tamanho da página', () => {
    const settings = { ...DEFAULT_SMART_ROTATION_SETTINGS, rotation_enabled: true, first_page_size: 12 };

    const small = computeRotationDistribution({
      candidates: makeSyntheticBusinesses(5),
      settings,
      cycleNumber: 1,
      seed: 'small',
    });
    expect(small).toHaveLength(5);
    expect(small.every((x) => x.is_first_page)).toBe(true);

    const exact = computeRotationDistribution({
      candidates: makeSyntheticBusinesses(12),
      settings,
      cycleNumber: 1,
      seed: 'exact',
    });
    expect(exact).toHaveLength(12);
    expect(exact.every((x) => x.is_first_page)).toBe(true);
  });
});

describe('IMPULSO-2 — Algoritmo de Impulsionamento Inteligente', () => {
  it('prioriza empresa com baixa exposição sobre empresa com alta exposição', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    const candidates: RotationCandidateInput[] = [
      {
        id: 'high-exp',
        name: 'Alta Exposição',
        category_slug: 'saude',
        plan_code: 'esquadro',
        published_at: '2025-01-01T00:00:00Z',
        weighted_impressions: 500,
        first_page_appearances: 10,
        last_first_page_cycle_number: 9,
      },
      {
        id: 'low-exp',
        name: 'Baixa Exposição',
        category_slug: 'tecnologia',
        plan_code: 'esquadro',
        published_at: '2025-01-01T00:00:00Z',
        weighted_impressions: 2,
        first_page_appearances: 0,
        last_first_page_cycle_number: null,
      },
    ];

    const settings = {
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      rotation_enabled: true,
      smart_boost_enabled: true,
    };

    const result = computeRotationDistribution({
      candidates,
      settings,
      cycleNumber: 10,
      seed: 'boost-test',
      now,
    });

    expect(result[0]!.business_id).toBe('low-exp');
    expect(result[0]!.score).toBeGreaterThan(result[1]!.score);
  });

  it('aplica prioridade decrescente para empresas recém-publicadas sem zerar antigas', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    const candidates: RotationCandidateInput[] = [
      {
        id: 'old-biz',
        name: 'Antiga',
        category_slug: 'saude',
        plan_code: 'esquadro',
        published_at: '2025-01-01T00:00:00Z',
        weighted_impressions: 70, // 10/dia na janela de 7 dias
      },
      {
        id: 'new-biz',
        name: 'Recém Publicada',
        category_slug: 'tecnologia',
        plan_code: 'esquadro',
        published_at: '2026-06-14T12:00:00Z',
        weighted_impressions: 10, // 10/dia em 1 dia de publicação
      },
    ];

    const settings = {
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      rotation_enabled: true,
      smart_boost_enabled: true,
      prioritize_new_businesses: true,
      new_business_priority_days: 15,
    };

    const result = computeRotationDistribution({
      candidates,
      settings,
      cycleNumber: 1,
      seed: 'new-biz',
      now,
    });

    expect(result[0]!.business_id).toBe('new-biz');
    expect(result[0]!.breakdown.new_business_norm).toBeGreaterThan(0.9);
    expect(result[1]!.breakdown.new_business_norm).toBe(0);
  });

  it('redistribui pesos proporcionalmente quando métricas estão ausentes (sem NaN)', () => {
    const candidates = makeSyntheticBusinesses(15).map((c) => ({ ...c, weighted_impressions: 0 }));
    const settings = {
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      rotation_enabled: true,
      smart_boost_enabled: true,
    };

    const result = computeRotationDistribution({
      candidates,
      settings,
      cycleNumber: 1,
      seed: 'no-metrics',
    });

    expect(result).toHaveLength(15);
    expect(result.every((r) => Number.isFinite(r.score))).toBe(true);
  });

  it('diversifica segmentos sem excluir empresas quando há concentração em uma categoria', () => {
    const candidates = makeSyntheticBusinesses(12, ['advocacia', 'advocacia', 'advocacia', 'saude']);
    const settings = {
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      rotation_enabled: true,
      smart_boost_enabled: true,
      diversify_segments: true,
      first_page_size: 12,
    };

    const result = computeRotationDistribution({
      candidates,
      settings,
      cycleNumber: 1,
      seed: 'div-test',
    });

    expect(result).toHaveLength(12);
    // Primeiras posições devem intercalar 'saude' em vez de colocar todas no fim
    expect(result.slice(0, 6).some((r) => r.category_slug === 'saude')).toBe(true);
  });
});

describe('IMPULSO — Simulações Sintéticas (5 a 10.000 empresas)', () => {
  it('simula 24h, 7 dias e 30 dias em múltiplos volumes sem degradação de performance', () => {
    const volumes = [5, 12, 24, 30, 36, 50, 100, 1000, 10000];
    const settings = {
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      rotation_enabled: true,
      smart_boost_enabled: true,
      consider_plan_priority: true,
      renewal_interval_hours: 3 as const,
    };

    const report: Array<{ volume: number; horizon: string; coveragePct: number; ms: number }> = [];

    for (const volume of volumes) {
      const candidates = makeSyntheticBusinesses(volume);
      const horizons = volume <= 100 ? [24, 168, 720] : [24, 168];
      for (const hours of horizons) {
        const sim = simulateRotationCycles({
          candidates,
          settings,
          durationHours: hours,
          baseSeed: `sim-${volume}`,
        });
        expect(sim.totalBusinesses).toBe(volume);
        expect(sim.processingMs).toBeLessThan(45000);
        if (volume <= 100 && hours === 720) {
          expect(sim.firstPageCoveragePct).toBe(100);
        }
        report.push({
          volume,
          horizon: `${hours}h`,
          coveragePct: sim.firstPageCoveragePct,
          ms: sim.processingMs,
        });
      }
    }

    expect(report.length).toBeGreaterThan(0);
  });
});

describe('IMPULSO-2.1 — Cenários Obrigatórios A–F e Invariância Comercial', () => {
  const baseSettings = {
    ...DEFAULT_SMART_ROTATION_SETTINGS,
    rotation_enabled: true,
    smart_boost_enabled: false,
    consider_plan_priority: false,
    diversify_segments: false,
    avoid_consecutive_first_page: true,
    first_page_size: 12,
    renewal_interval_hours: 3 as const,
  };

  function runScenario(label: string, mutator: (item: RotationCandidateInput, idx: number) => RotationCandidateInput) {
    const base = makeSyntheticBusinesses(36).map((c) => ({ ...c, plan_code: 'esquadro' }));
    const candidates = base.map(mutator);
    const sim = simulateRotationCycles({
      candidates,
      settings: baseSettings,
      durationHours: 9, // 3 ciclos de 3h
      baseSeed: 'invariance-seed',
    });
    expect(sim.totalCycles, label).toBe(3);
    expect(sim.firstPageCoveragePct, label).toBe(100);
    expect(sim.minFirstPageAppearances, label).toBe(1);
    expect(sim.maxFirstPageAppearances, label).toBe(1);
    expect(sim.maxConsecutiveFirstPage, label).toBe(1);

    const cycle1 = computeRotationDistribution({
      candidates,
      settings: baseSettings,
      cycleNumber: 1,
      seed: 'invariance-seed:cycle:1',
    });
    return cycle1.map((x) => x.business_id);
  }

  it('cobre 100% em 3 ciclos e produz ordem idêntica nos Cenários A, B, C, D, E e F', () => {
    const orderA = runScenario('Cenário A (36 Pedra Fundamental)', (c) => ({
      ...c,
      is_pedra_fundamental: true,
    }));
    const orderB = runScenario('Cenário B (30 Pedra + 6 comuns)', (c, idx) => ({
      ...c,
      is_pedra_fundamental: idx < 30,
    }));
    const orderC = runScenario('Cenário C (6 Pedra + 30 comuns)', (c, idx) => ({
      ...c,
      is_pedra_fundamental: idx < 6,
    }));
    const orderD = runScenario('Cenário D (0 Pedra Fundamental)', (c) => ({
      ...c,
      is_pedra_fundamental: false,
    }));
    const orderE = runScenario('Cenário E (combinações is_founder + is_pedra_fundamental)', (c, idx) => ({
      ...c,
      is_founder: idx % 2 === 0,
      is_pedra_fundamental: idx % 3 === 0,
    }));
    const orderF = runScenario('Cenário F (Esquadro/Compasso/Acácia com prioridade desligada)', (c, idx) => ({
      ...c,
      plan_code: ['esquadro', 'compasso', 'acacia'][idx % 3] ?? 'esquadro',
    }));

    expect(orderA).toEqual(orderD);
    expect(orderB).toEqual(orderD);
    expect(orderC).toEqual(orderD);
    expect(orderE).toEqual(orderD);
    expect(orderF).toEqual(orderD);
  });

  it('garante invariância estrita no modo inteligente ao alterar is_founder e is_pedra_fundamental', () => {
    const now = new Date('2026-06-15T12:00:00Z');
    const smartSettings = {
      ...DEFAULT_SMART_ROTATION_SETTINGS,
      rotation_enabled: true,
      smart_boost_enabled: true,
      consider_plan_priority: false,
    };
    const base = makeSyntheticBusinesses(36);
    const mutated = base.map((c, idx) => ({
      ...c,
      is_founder: idx % 2 === 0,
      is_pedra_fundamental: idx < 18,
    }));

    const resBase = computeRotationDistribution({
      candidates: base,
      settings: smartSettings,
      cycleNumber: 2,
      seed: 'smart-invariance',
      now,
    });
    const resMutated = computeRotationDistribution({
      candidates: mutated,
      settings: smartSettings,
      cycleNumber: 2,
      seed: 'smart-invariance',
      now,
    });

    expect(resMutated.map((x) => x.business_id)).toEqual(resBase.map((x) => x.business_id));
    expect(resMutated.map((x) => x.score)).toEqual(resBase.map((x) => x.score));
  });
});
