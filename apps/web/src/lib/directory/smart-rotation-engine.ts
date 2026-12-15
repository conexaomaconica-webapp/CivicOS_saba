/**
 * IMPULSO-1 & IMPULSO-2 — Motor Puro de Rotatividade Equilibrada e Impulsionamento Inteligente
 *
 * Responsável por:
 * 1. Validação estrita de configurações administrativas e pesos (soma = 100).
 * 2. Cálculo determinístico de distribuição (modo equilibrado e modo inteligente).
 * 3. Pré-visualização administrativa (dry-run sem efeitos colaterais).
 * 4. Simulações sintéticas de cobertura e equidade (10 a 10.000 empresas).
 */

export const VALID_RENEWAL_INTERVALS = [1, 2, 3, 4, 6, 12, 24] as const;
export const VALID_IMPRESSIONS_WINDOWS = [1, 3, 7, 15, 30] as const;

export type RenewalIntervalHours = (typeof VALID_RENEWAL_INTERVALS)[number];
export type ImpressionsWindowDays = (typeof VALID_IMPRESSIONS_WINDOWS)[number];

export interface PlanMultipliers {
  esquadro: number;
  compasso: number;
  acacia: number;
}

export interface SmartRotationWeights {
  impressions_deficit: number;
  time_without_exposure: number;
  plan_priority: number;
  new_business: number;
  controlled_random: number;
}

export interface SmartRotationSettings {
  rotation_enabled: boolean;
  smart_boost_enabled: boolean;
  renewal_interval_hours: RenewalIntervalHours;
  impressions_window_days: ImpressionsWindowDays;
  prioritize_new_businesses: boolean;
  new_business_priority_days: number;
  prioritize_low_exposure: boolean;
  consider_plan_priority: boolean;
  diversify_segments: boolean;
  avoid_consecutive_first_page: boolean;
  apply_on_home: boolean;
  apply_on_directory_without_search: boolean;
  apply_on_web: boolean;
  apply_on_android: boolean;
  apply_on_ios: boolean;
  weights: SmartRotationWeights;
  plan_multipliers: PlanMultipliers;
  first_page_size: number;
  timezone: string;
}

export const DEFAULT_SMART_ROTATION_SETTINGS: SmartRotationSettings = {
  rotation_enabled: false,
  smart_boost_enabled: false,
  renewal_interval_hours: 3,
  impressions_window_days: 7,
  prioritize_new_businesses: true,
  new_business_priority_days: 15,
  prioritize_low_exposure: true,
  consider_plan_priority: false,
  diversify_segments: true,
  avoid_consecutive_first_page: true,
  apply_on_home: true,
  apply_on_directory_without_search: false,
  apply_on_web: true,
  apply_on_android: true,
  apply_on_ios: true,
  weights: {
    impressions_deficit: 40,
    time_without_exposure: 35,
    plan_priority: 0,
    new_business: 15,
    controlled_random: 10,
  },
  plan_multipliers: {
    esquadro: 1.0,
    compasso: 1.5,
    acacia: 2.0,
  },
  first_page_size: 12,
  timezone: 'America/Sao_Paulo',
};

export interface RotationCandidateInput {
  id: string;
  name: string;
  category_slug: string | null;
  plan_code: string | null;
  published_at: string | Date;
  weighted_impressions?: number;
  first_page_appearances?: number;
  last_first_page_cycle_number?: number | null;
  is_pedra_fundamental?: boolean;
  is_founder?: boolean;
}

export interface RotationScoredItem {
  business_id: string;
  name: string;
  category_slug: string | null;
  plan_code: string;
  position: number;
  is_first_page: boolean;
  score: number;
  breakdown: {
    impressions_deficit_norm: number;
    time_without_exposure_norm: number;
    plan_priority_norm: number;
    new_business_norm: number;
    controlled_random_norm: number;
    consecutive_penalty: number;
  };
}

export interface RotationValidationResult {
  valid: boolean;
  errors: string[];
  normalized: SmartRotationSettings;
}

export function normalizePlanCode(raw: string | null | undefined): 'esquadro' | 'compasso' | 'acacia' {
  const code = String(raw || '').trim().toLowerCase();
  if (code === 'acacia' || code === 'ouro') return 'acacia';
  if (code === 'compasso' || code === 'prata') return 'compasso';
  return 'esquadro';
}

export function validateRotationSettings(
  input: Partial<SmartRotationSettings>,
): RotationValidationResult {
  const errors: string[] = [];

  const rotationEnabled = Boolean(input.rotation_enabled ?? DEFAULT_SMART_ROTATION_SETTINGS.rotation_enabled);
  let smartBoostEnabled = Boolean(input.smart_boost_enabled ?? DEFAULT_SMART_ROTATION_SETTINGS.smart_boost_enabled);

  if (!rotationEnabled && smartBoostEnabled) {
    errors.push('O impulsionamento inteligente exige que a rotatividade automática esteja ativada.');
    smartBoostEnabled = false;
  }

  const rawInterval = Number(input.renewal_interval_hours ?? DEFAULT_SMART_ROTATION_SETTINGS.renewal_interval_hours);
  const renewalInterval = (VALID_RENEWAL_INTERVALS.includes(rawInterval as RenewalIntervalHours)
    ? rawInterval
    : 3) as RenewalIntervalHours;
  if (!VALID_RENEWAL_INTERVALS.includes(rawInterval as RenewalIntervalHours)) {
    errors.push('Intervalo de renovação inválido. Opções permitidas: 1h, 2h, 3h, 4h, 6h, 12h ou 24h.');
  }

  const rawWindow = Number(input.impressions_window_days ?? DEFAULT_SMART_ROTATION_SETTINGS.impressions_window_days);
  const impressionsWindow = (VALID_IMPRESSIONS_WINDOWS.includes(rawWindow as ImpressionsWindowDays)
    ? rawWindow
    : 7) as ImpressionsWindowDays;
  if (!VALID_IMPRESSIONS_WINDOWS.includes(rawWindow as ImpressionsWindowDays)) {
    errors.push('Período de análise das impressões inválido. Opções permitidas: 1, 3, 7, 15 ou 30 dias.');
  }

  const newBizDays = Number(input.new_business_priority_days ?? DEFAULT_SMART_ROTATION_SETTINGS.new_business_priority_days);
  if (!Number.isFinite(newBizDays) || newBizDays < 1 || newBizDays > 90) {
    errors.push('O período de prioridade para novas empresas deve estar entre 1 e 90 dias.');
  }

  const firstPageSize = Number(input.first_page_size ?? DEFAULT_SMART_ROTATION_SETTINGS.first_page_size);
  if (!Number.isFinite(firstPageSize) || firstPageSize < 1 || firstPageSize > 100) {
    errors.push('O tamanho da primeira página deve estar entre 1 e 100.');
  }

  const w = {
    impressions_deficit: Number(input.weights?.impressions_deficit ?? DEFAULT_SMART_ROTATION_SETTINGS.weights.impressions_deficit),
    time_without_exposure: Number(input.weights?.time_without_exposure ?? DEFAULT_SMART_ROTATION_SETTINGS.weights.time_without_exposure),
    plan_priority: Number(input.weights?.plan_priority ?? DEFAULT_SMART_ROTATION_SETTINGS.weights.plan_priority),
    new_business: Number(input.weights?.new_business ?? DEFAULT_SMART_ROTATION_SETTINGS.weights.new_business),
    controlled_random: Number(input.weights?.controlled_random ?? DEFAULT_SMART_ROTATION_SETTINGS.weights.controlled_random),
  };

  for (const [key, val] of Object.entries(w)) {
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      errors.push(`Peso "${key}" inválido: deve estar entre 0 e 100.`);
    }
  }

  const sumWeights = Math.round(
    (w.impressions_deficit + w.time_without_exposure + w.plan_priority + w.new_business + w.controlled_random) * 100,
  ) / 100;

  if (Math.abs(sumWeights - 100) > 0.01) {
    errors.push(`A soma dos pesos deve ser exatamente 100% (atual: ${sumWeights}%).`);
  }

  const mult = {
    esquadro: Number(input.plan_multipliers?.esquadro ?? DEFAULT_SMART_ROTATION_SETTINGS.plan_multipliers.esquadro),
    compasso: Number(input.plan_multipliers?.compasso ?? DEFAULT_SMART_ROTATION_SETTINGS.plan_multipliers.compasso),
    acacia: Number(input.plan_multipliers?.acacia ?? DEFAULT_SMART_ROTATION_SETTINGS.plan_multipliers.acacia),
  };

  for (const [key, val] of Object.entries(mult)) {
    if (!Number.isFinite(val) || val < 0.5 || val > 10) {
      errors.push(`Multiplicador do plano "${key}" inválido: deve estar entre 0.5 e 10.0.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      rotation_enabled: rotationEnabled,
      smart_boost_enabled: smartBoostEnabled,
      renewal_interval_hours: renewalInterval,
      impressions_window_days: impressionsWindow,
      prioritize_new_businesses: Boolean(input.prioritize_new_businesses ?? DEFAULT_SMART_ROTATION_SETTINGS.prioritize_new_businesses),
      new_business_priority_days: Math.min(90, Math.max(1, Math.round(Number.isFinite(newBizDays) ? newBizDays : 15))),
      prioritize_low_exposure: Boolean(input.prioritize_low_exposure ?? DEFAULT_SMART_ROTATION_SETTINGS.prioritize_low_exposure),
      consider_plan_priority: Boolean(input.consider_plan_priority ?? DEFAULT_SMART_ROTATION_SETTINGS.consider_plan_priority),
      diversify_segments: Boolean(input.diversify_segments ?? DEFAULT_SMART_ROTATION_SETTINGS.diversify_segments),
      avoid_consecutive_first_page: Boolean(input.avoid_consecutive_first_page ?? DEFAULT_SMART_ROTATION_SETTINGS.avoid_consecutive_first_page),
      apply_on_home: Boolean(input.apply_on_home ?? DEFAULT_SMART_ROTATION_SETTINGS.apply_on_home),
      apply_on_directory_without_search: Boolean(input.apply_on_directory_without_search ?? DEFAULT_SMART_ROTATION_SETTINGS.apply_on_directory_without_search),
      apply_on_web: Boolean(input.apply_on_web ?? DEFAULT_SMART_ROTATION_SETTINGS.apply_on_web),
      apply_on_android: Boolean(input.apply_on_android ?? DEFAULT_SMART_ROTATION_SETTINGS.apply_on_android),
      apply_on_ios: Boolean(input.apply_on_ios ?? DEFAULT_SMART_ROTATION_SETTINGS.apply_on_ios),
      weights: w,
      plan_multipliers: mult,
      first_page_size: Math.min(100, Math.max(1, Math.round(Number.isFinite(firstPageSize) ? firstPageSize : 12))),
      timezone: String(input.timezone || 'America/Sao_Paulo').trim() || 'America/Sao_Paulo',
    },
  };
}

/**
 * FNV-1a 32-bit determinístico convertido para [0, 1) a partir de semente + ID da empresa.
 */
export function deterministicUnitHash(seed: string, businessId: string): number {
  const text = `${seed}:${businessId}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) & 0x7fffffff) / 0x80000000;
}

export function computeRotationDistribution(params: {
  candidates: RotationCandidateInput[];
  settings: SmartRotationSettings;
  cycleNumber: number;
  seed: string;
  now?: Date;
}): RotationScoredItem[] {
  const { candidates, settings, cycleNumber, seed } = params;
  if (candidates.length === 0) return [];

  const nowMs = (params.now ?? new Date()).getTime();
  const prevCycleNumber = cycleNumber - 1;
  const pageSize = Math.min(100, Math.max(1, settings.first_page_size));
  const totalCount = candidates.length;
  const mode = settings.smart_boost_enabled ? 'smart_boost' : 'balanced';

  const hasReliableImpressions =
    mode === 'smart_boost' &&
    settings.prioritize_low_exposure &&
    candidates.some((c) => (c.weighted_impressions ?? 0) > 0);

  // Redistribuição proporcional de pesos entre critérios ativos
  const wImp = mode === 'smart_boost' && settings.prioritize_low_exposure && hasReliableImpressions ? settings.weights.impressions_deficit : 0;
  let wTime = mode === 'smart_boost' && settings.prioritize_low_exposure ? settings.weights.time_without_exposure : 0;
  const wPlan = mode === 'smart_boost' && settings.consider_plan_priority ? settings.weights.plan_priority : 0;
  const wNew = mode === 'smart_boost' && settings.prioritize_new_businesses ? settings.weights.new_business : 0;
  let wRand = mode === 'smart_boost' ? settings.weights.controlled_random : 0;

  let wSum = wImp + wTime + wPlan + wNew + wRand;
  if (mode === 'smart_boost' && wSum <= 0) {
    wTime = 90;
    wRand = 10;
    wSum = 100;
  }

  const rawMetrics = candidates.map((c) => {
    const pubMs = c.published_at instanceof Date ? c.published_at.getTime() : new Date(c.published_at).getTime();
    const ageDays = Number.isFinite(pubMs) ? Math.max(0, (nowMs - pubMs) / 86_400_000) : settings.impressions_window_days;
    const effectiveWindowDays = Math.max(1, Math.min(settings.impressions_window_days, ageDays));
    const dailyImpRate = Math.max(0, c.weighted_impressions ?? 0) / effectiveWindowDays;

    const cyclesSinceFp =
      c.last_first_page_cycle_number == null
        ? cycleNumber + 10
        : Math.max(0, cycleNumber - c.last_first_page_cycle_number);

    const newBizScore =
      settings.prioritize_new_businesses && ageDays <= settings.new_business_priority_days
        ? Math.max(0, 1 - ageDays / Math.max(1, settings.new_business_priority_days))
        : 0;

    const planCode = normalizePlanCode(c.plan_code);
    const planMult = settings.plan_multipliers[planCode];
    const randUnit = deterministicUnitHash(seed, c.id);

    return {
      candidate: c,
      planCode,
      dailyImpRate,
      cyclesSinceFp,
      newBizScore,
      planMult,
      randUnit,
      firstPageAppearances: c.first_page_appearances ?? 0,
      appearedPrevCycle: c.last_first_page_cycle_number === prevCycleNumber,
    };
  });

  const maxImpRate = rawMetrics.reduce((acc, m) => Math.max(acc, m.dailyImpRate), 0);
  const maxCyclesSinceFp = Math.max(1, rawMetrics.reduce((acc, m) => Math.max(acc, m.cyclesSinceFp), 1));
  const maxPlanMult = rawMetrics.reduce((acc, m) => Math.max(acc, m.planMult), 1);
  const minPlanMult = rawMetrics.reduce((acc, m) => Math.min(acc, m.planMult), maxPlanMult);

  const scored = rawMetrics.map((m) => {
    const impDeficitNorm = maxImpRate > 0 ? 1 - m.dailyImpRate / maxImpRate : 1;
    const timeNorm = m.cyclesSinceFp / maxCyclesSinceFp;
    const planNorm = maxPlanMult > minPlanMult ? (m.planMult - minPlanMult) / (maxPlanMult - minPlanMult) : 0;
    const newNorm = m.newBizScore;
    const randNorm = m.randUnit;

    let consecutivePenalty: number;
    let score: number;

    if (mode === 'balanced') {
      consecutivePenalty =
        settings.avoid_consecutive_first_page && totalCount > pageSize && m.appearedPrevCycle ? 500 : 0;
      score = 1000 - Math.min(m.firstPageAppearances, 999) - consecutivePenalty + randNorm;
    } else {
      consecutivePenalty =
        settings.avoid_consecutive_first_page && totalCount > pageSize && m.appearedPrevCycle ? 0.35 : 0;
      score =
        impDeficitNorm * (wImp / wSum) +
        timeNorm * (wTime / wSum) +
        planNorm * (wPlan / wSum) +
        newNorm * (wNew / wSum) +
        randNorm * (wRand / wSum) -
        consecutivePenalty;
    }

    return {
      ...m,
      score,
      breakdown: {
        impressions_deficit_norm: Number(impDeficitNorm.toFixed(6)),
        time_without_exposure_norm: Number(timeNorm.toFixed(6)),
        plan_priority_norm: Number(planNorm.toFixed(6)),
        new_business_norm: Number(newNorm.toFixed(6)),
        controlled_random_norm: Number(randNorm.toFixed(6)),
        consecutive_penalty: consecutivePenalty,
      },
    };
  });

  // Ordena por score decrescente primeiro
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.randUnit !== a.randUnit) return b.randUnit - a.randUnit;
    return a.candidate.id.localeCompare(b.candidate.id);
  });

  // Diversificação suave de segmentos sem excluir nenhuma empresa
  let ordered = scored;
  if (settings.diversify_segments) {
    const catCount = new Map<string, number>();
    const withBucket = scored.map((item) => {
      const cat = item.candidate.category_slug || '__none__';
      const rank = catCount.get(cat) ?? 0;
      catCount.set(cat, rank + 1);
      return { item, bucket: Math.floor(rank / 2) };
    });

    withBucket.sort((a, b) => {
      if (a.bucket !== b.bucket) return a.bucket - b.bucket;
      if (b.item.score !== a.item.score) return b.item.score - a.item.score;
      return a.item.candidate.id.localeCompare(b.item.candidate.id);
    });
    ordered = withBucket.map((x) => x.item);
  }

  return ordered.map((entry, idx) => ({
    business_id: entry.candidate.id,
    name: entry.candidate.name,
    category_slug: entry.candidate.category_slug,
    plan_code: entry.planCode,
    position: idx + 1,
    is_first_page: idx < pageSize,
    score: Number(entry.score.toFixed(6)),
    breakdown: entry.breakdown,
  }));
}

export interface SimulationSummary {
  totalBusinesses: number;
  pageSize: number;
  totalCycles: number;
  durationHours: number;
  firstPageCoverageCount: number;
  firstPageCoveragePct: number;
  avgFirstPageAppearances: number;
  minFirstPageAppearances: number;
  maxFirstPageAppearances: number;
  maxConsecutiveFirstPage: number;
  maxCyclesWithoutExposure: number;
  byPlan: Record<string, { count: number; totalFirstPageAppearances: number; avgAppearances: number }>;
  bySegment: Record<string, { count: number; totalFirstPageAppearances: number }>;
  processingMs: number;
}

export function simulateRotationCycles(params: {
  candidates: RotationCandidateInput[];
  settings: SmartRotationSettings;
  durationHours: number;
  baseSeed?: string;
}): SimulationSummary {
  const start = performance.now();
  const { candidates, settings, durationHours, baseSeed = 'sim' } = params;
  const interval = Math.max(1, settings.renewal_interval_hours);
  const totalCycles = Math.max(1, Math.floor(durationHours / interval));

  const state = new Map<
    string,
    {
      firstPageCount: number;
      lastFirstPageCycle: number | null;
      consecutive: number;
      maxConsecutive: number;
      maxGap: number;
    }
  >();

  for (const c of candidates) {
    state.set(c.id, {
      firstPageCount: 0,
      lastFirstPageCycle: null,
      consecutive: 0,
      maxConsecutive: 0,
      maxGap: 0,
    });
  }

  const baseNow = new Date('2026-01-01T00:00:00Z').getTime();

  for (let cycle = 1; cycle <= totalCycles; cycle += 1) {
    const cycleNow = new Date(baseNow + (cycle - 1) * interval * 3_600_000);
    const enriched: RotationCandidateInput[] = candidates.map((c) => {
      const st = state.get(c.id)!;
      return {
        ...c,
        first_page_appearances: st.firstPageCount,
        last_first_page_cycle_number: st.lastFirstPageCycle,
      };
    });

    const ranked = computeRotationDistribution({
      candidates: enriched,
      settings,
      cycleNumber: cycle,
      seed: `${baseSeed}:cycle:${cycle}`,
      now: cycleNow,
    });

    for (const item of ranked) {
      const st = state.get(item.business_id)!;
      if (item.is_first_page) {
        const gap = st.lastFirstPageCycle == null ? cycle - 1 : cycle - st.lastFirstPageCycle - 1;
        st.maxGap = Math.max(st.maxGap, gap);
        st.firstPageCount += 1;
        st.lastFirstPageCycle = cycle;
        st.consecutive += 1;
        st.maxConsecutive = Math.max(st.maxConsecutive, st.consecutive);
      } else {
        st.consecutive = 0;
      }
    }
  }

  for (const st of state.values()) {
    const trailingGap = st.lastFirstPageCycle == null ? totalCycles : totalCycles - st.lastFirstPageCycle;
    st.maxGap = Math.max(st.maxGap, trailingGap);
  }

  const counts = Array.from(state.values()).map((s) => s.firstPageCount);
  const covered = counts.filter((c) => c > 0).length;
  const totalApp = counts.reduce((a, b) => a + b, 0);

  const byPlan: SimulationSummary['byPlan'] = {};
  const bySegment: SimulationSummary['bySegment'] = {};

  for (const c of candidates) {
    const plan = normalizePlanCode(c.plan_code);
    const seg = c.category_slug || 'sem-categoria';
    const app = state.get(c.id)!.firstPageCount;

    if (!byPlan[plan]) byPlan[plan] = { count: 0, totalFirstPageAppearances: 0, avgAppearances: 0 };
    byPlan[plan].count += 1;
    byPlan[plan].totalFirstPageAppearances += app;

    if (!bySegment[seg]) bySegment[seg] = { count: 0, totalFirstPageAppearances: 0 };
    bySegment[seg].count += 1;
    bySegment[seg].totalFirstPageAppearances += app;
  }

  for (const p of Object.values(byPlan)) {
    p.avgAppearances = Number((p.totalFirstPageAppearances / Math.max(1, p.count)).toFixed(2));
  }

  return {
    totalBusinesses: candidates.length,
    pageSize: settings.first_page_size,
    totalCycles,
    durationHours,
    firstPageCoverageCount: covered,
    firstPageCoveragePct: Number(((covered / Math.max(1, candidates.length)) * 100).toFixed(2)),
    avgFirstPageAppearances: Number((totalApp / Math.max(1, candidates.length)).toFixed(2)),
    minFirstPageAppearances: counts.length > 0 ? Math.min(...counts) : 0,
    maxFirstPageAppearances: counts.length > 0 ? Math.max(...counts) : 0,
    maxConsecutiveFirstPage: Math.max(0, ...Array.from(state.values()).map((s) => s.maxConsecutive)),
    maxCyclesWithoutExposure: Math.max(0, ...Array.from(state.values()).map((s) => s.maxGap)),
    byPlan,
    bySegment,
    processingMs: Number((performance.now() - start).toFixed(2)),
  };
}

