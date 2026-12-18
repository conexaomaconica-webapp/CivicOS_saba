'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Eye,
  RotateCcw,
  Save,
  Clock,
  Layers,
  Globe,
  Smartphone,
  History,
  Building2,
  Loader2,
  X,
} from 'lucide-react';
import {
  DEFAULT_SMART_ROTATION_SETTINGS,
  VALID_IMPRESSIONS_WINDOWS,
  VALID_RENEWAL_INTERVALS,
  validateRotationSettings,
  type RotationScoredItem,
  type SmartRotationSettings,
} from '@/lib/directory/smart-rotation-engine';
import {
  forceGenerateRotationCycleAction,
  getAdminSmartRotationOverviewAction,
  previewSmartRotationDistributionAction,
  resetSmartRotationSettingsAction,
  saveSmartRotationSettingsAction,
  type AdminSmartRotationOverview,
} from '@/lib/directory/smart-rotation-service';

interface VisibilidadeClientProps {
  initialOverview: AdminSmartRotationOverview;
}

function formatDateTime(value: string | null | undefined): string {
  if (!value) return 'Ainda não executado';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(value));
  } catch {
    return value;
  }
}

export function VisibilidadeClient({ initialOverview }: VisibilidadeClientProps) {
  const [overview, setOverview] = useState<AdminSmartRotationOverview>(initialOverview);
  const [settings, setSettings] = useState<SmartRotationSettings>(initialOverview.settings);
  const [saving, setSaving] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [confirmGenerateOpen, setConfirmGenerateOpen] = useState(false);
  const [previewItems, setPreviewItems] = useState<RotationScoredItem[] | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (previewItems) previewRef.current?.focus();
  }, [previewItems]);
  const [previewMode, setPreviewMode] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const validation = useMemo(() => validateRotationSettings(settings), [settings]);

  const weightsSum = useMemo(
    () =>
      Math.round(
        (settings.weights.impressions_deficit +
          settings.weights.time_without_exposure +
          settings.weights.plan_priority +
          settings.weights.new_business +
          settings.weights.controlled_random) *
          100,
      ) / 100,
    [settings.weights],
  );

  const modeLabel = !settings.rotation_enabled
    ? 'Inativo (Ordenação Original)'
    : settings.smart_boost_enabled
      ? 'Rotatividade + Impulsionamento Inteligente'
      : 'Rotatividade Equilibrada';

  async function refreshOverview() {
    const res = await getAdminSmartRotationOverviewAction();
    if (res.success && res.data) {
      setOverview(res.data);
      setSettings(res.data.settings);
    }
  }

  function handleToggleRotation(checked: boolean) {
    setSettings((prev) => ({
      ...prev,
      rotation_enabled: checked,
      smart_boost_enabled: checked ? prev.smart_boost_enabled : false,
    }));
  }

  function handleToggleSmartBoost(checked: boolean) {
    if (!settings.rotation_enabled && checked) {
      setFeedback({
        type: 'error',
        message: 'Ative a Rotatividade Automática antes de habilitar o Impulsionamento Inteligente.',
      });
      return;
    }
    setSettings((prev) => ({ ...prev, smart_boost_enabled: checked }));
  }

  async function handleSave() {
    setFeedback(null);
    if (!validation.valid) {
      setFeedback({ type: 'error', message: validation.errors.join(' ') });
      return;
    }
    setSaving(true);
    try {
      const res = await saveSmartRotationSettingsAction(settings);
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao salvar configurações.' });
        return;
      }
      setFeedback({ type: 'success', message: 'Configurações de visibilidade salvas com sucesso.' });
      await refreshOverview();
    } finally {
      setSaving(false);
    }
  }

  async function handleResetDefaults() {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await resetSmartRotationSettingsAction();
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao restaurar padrões.' });
        return;
      }
      setSettings({ ...DEFAULT_SMART_ROTATION_SETTINGS });
      setFeedback({ type: 'success', message: 'Configurações restauradas para os padrões iniciais (desativado).' });
      await refreshOverview();
    } finally {
      setSaving(false);
    }
  }

  async function handlePreview() {
    setFeedback(null);
    setPreviewLoading(true);
    try {
      const res = await previewSmartRotationDistributionAction(settings);
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao gerar prévia.' });
        return;
      }
      setPreviewItems(res.data.items);
      setPreviewMode(res.data.mode);
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleForceGenerate() {
    setConfirmGenerateOpen(false);
    setFeedback(null);
    setGenerating(true);
    try {
      const res = await forceGenerateRotationCycleAction();
      if (!res.success) {
        setFeedback({ type: 'error', message: res.error || 'Erro ao gerar nova distribuição.' });
        return;
      }
      setFeedback({
        type: 'success',
        message: 'Nova distribuição gerada e publicada para o ciclo atual.',
      });
      await refreshOverview();
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-6 rounded-2xl border border-stone-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#6A1021]">
            <SlidersHorizontal className="w-4 h-4" />
            <span>Administração · IMPULSO</span>
          </div>
          <h1 className="text-2xl font-bold text-stone-900 mt-1">Visibilidade e Impulsionamento</h1>
          <p className="text-sm text-stone-600 mt-1">
            Controle centralizado da rotatividade equilibrada e priorização inteligente de empresas nas listagens públicas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePreview()}
            disabled={previewLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-stone-800 text-sm font-medium hover:bg-stone-50 disabled:opacity-50"
          >
            {previewLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Eye className="w-4 h-4" />}
            <span>Visualizar prévia</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmGenerateOpen(true)}
            disabled={generating || !overview.settings.rotation_enabled}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-sm font-medium hover:bg-amber-100 disabled:opacity-50"
          >
            {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            <span>Gerar nova distribuição</span>
          </button>

          <button
            type="button"
            onClick={() => void handleResetDefaults()}
            disabled={saving}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-stone-700 text-sm font-medium hover:bg-stone-50 disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restaurar padrões</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !validation.valid}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#6A1021] text-white text-sm font-semibold hover:bg-[#520c19] disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Salvar configurações</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`p-4 rounded-xl border flex items-center gap-3 text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <AlertTriangle className="w-5 h-5 shrink-0" />}
          <span>{feedback.message}</span>
        </div>
      )}

      {!validation.valid && (
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-900 text-sm space-y-1">
          <div className="font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>Validação das configurações</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {validation.errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 1. Visão Geral */}
      <section className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#6A1021]" />
            <span>1. Visão Geral</span>
          </h2>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              overview.settings.rotation_enabled
                ? 'bg-emerald-100 text-emerald-900'
                : 'bg-stone-100 text-stone-700'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${overview.settings.rotation_enabled ? 'bg-emerald-600' : 'bg-stone-400'}`} />
            {overview.settings.rotation_enabled ? 'Sistema Ativo' : 'Sistema Inativo'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-stone-50 border border-stone-200">
            <div className="text-xs text-stone-500 font-medium">Modo Configurado</div>
            <div className="text-sm font-bold text-stone-900 mt-1">{modeLabel}</div>
          </div>
          <div className="p-4 rounded-xl bg-stone-50 border border-stone-200">
            <div className="text-xs text-stone-500 font-medium">Empresas Elegíveis</div>
            <div className="text-xl font-bold text-stone-900 mt-1">{overview.eligibleBusinessesCount}</div>
          </div>
          <div className="p-4 rounded-xl bg-stone-50 border border-stone-200">
            <div className="text-xs text-stone-500 font-medium">Última Distribuição</div>
            <div className="text-sm font-semibold text-stone-900 mt-1">
              {overview.lastCycle ? `Ciclo #${overview.lastCycle.cycle_number} · ${formatDateTime(overview.lastCycle.starts_at)}` : 'Nenhuma gerada'}
            </div>
          </div>
          <div className="p-4 rounded-xl bg-stone-50 border border-stone-200">
            <div className="text-xs text-stone-500 font-medium">Próxima Distribuição</div>
            <div className="text-sm font-semibold text-stone-900 mt-1">
              {overview.settings.rotation_enabled ? formatDateTime(overview.nextCycleEstimateAt) : 'Desativado'}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Rotatividade Automática */}
      <section className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
          <Clock className="w-5 h-5 text-[#6A1021]" />
          <span>2. Rotatividade Automática</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50">
            <input
              type="checkbox"
              checked={settings.rotation_enabled}
              onChange={(e) => handleToggleRotation(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Ativar rotatividade automática</div>
              <div className="text-xs text-stone-600 mt-0.5">
                Quando desligada, preserva integralmente a ordenação original e desativa o impulsionamento inteligente.
              </div>
            </div>
          </label>

          <div className="p-4 rounded-xl border border-stone-200 space-y-2">
            <label className="block text-sm font-semibold text-stone-900" htmlFor="renewal-interval">
              Intervalo de renovação da distribuição
            </label>
            <select
              id="renewal-interval"
              value={settings.renewal_interval_hours}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  renewal_interval_hours: Number(e.target.value) as SmartRotationSettings['renewal_interval_hours'],
                }))
              }
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white"
            >
              {VALID_RENEWAL_INTERVALS.map((h) => (
                <option key={h} value={h}>
                  A cada {h} {h === 1 ? 'hora' : 'horas'}
                </option>
              ))}
            </select>
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50">
            <input
              type="checkbox"
              checked={settings.apply_on_home}
              onChange={(e) => setSettings((prev) => ({ ...prev, apply_on_home: e.target.checked }))}
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Aplicar na página principal</div>
              <div className="text-xs text-stone-600 mt-0.5">Home do Guia sem pesquisa textual ativa.</div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50">
            <input
              type="checkbox"
              checked={settings.apply_on_directory_without_search}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, apply_on_directory_without_search: e.target.checked }))
              }
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Aplicar no Guia Empresarial sem pesquisa</div>
              <div className="text-xs text-stone-600 mt-0.5">
                Preserva relevância quando houver termo buscado ou ordenação alfabética selecionada.
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* 3. Impulsionamento Inteligente */}
      <section className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#6A1021]" />
          <span>3. Impulsionamento Inteligente</span>
        </h2>

        {!settings.rotation_enabled && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>O Impulsionamento Inteligente depende da Rotatividade Automática ativa.</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer hover:bg-stone-50">
            <input
              type="checkbox"
              checked={settings.smart_boost_enabled}
              disabled={!settings.rotation_enabled}
              onChange={(e) => handleToggleSmartBoost(e.target.checked)}
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Ativar impulsionamento inteligente</div>
              <div className="text-xs text-stone-600 mt-0.5">
                Usa pontuação normalizada com impressões reais, tempo sem exposição e novos anunciantes.
              </div>
            </div>
          </label>

          <div className="p-4 rounded-xl border border-stone-200 space-y-2">
            <label className="block text-sm font-semibold text-stone-900" htmlFor="impressions-window">
              Período de análise das impressões
            </label>
            <select
              id="impressions-window"
              value={settings.impressions_window_days}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  impressions_window_days: Number(e.target.value) as SmartRotationSettings['impressions_window_days'],
                }))
              }
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm bg-white"
            >
              {VALID_IMPRESSIONS_WINDOWS.map((d) => (
                <option key={d} value={d}>
                  Últimos {d} {d === 1 ? 'dia' : 'dias'}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Pesos do algoritmo */}
        <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-stone-900">Pesos dos critérios (soma obrigatória: 100%)</span>
            <span className={`text-xs font-bold ${Math.abs(weightsSum - 100) <= 0.01 ? 'text-emerald-700' : 'text-rose-700'}`}>
              Total atual: {weightsSum}%
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { key: 'impressions_deficit' as const, label: 'Déficit de impressões' },
              { key: 'time_without_exposure' as const, label: 'Tempo sem exposição' },
              { key: 'plan_priority' as const, label: 'Prioridade do plano' },
              { key: 'new_business' as const, label: 'Recém-publicadas' },
              { key: 'controlled_random' as const, label: 'Aleatoriedade controlada' },
            ].map((item) => (
              <div key={item.key} className="bg-white p-3 rounded-lg border border-stone-200">
                <label className="block text-xs font-medium text-stone-700 mb-1">{item.label} (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={settings.weights[item.key]}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      weights: { ...prev.weights, [item.key]: Number(e.target.value) || 0 },
                    }))
                  }
                  className="w-full rounded border border-stone-300 px-2 py-1 text-sm"
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Critérios de Distribuição */}
      <section className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#6A1021]" />
          <span>4. Critérios de Distribuição</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.prioritize_new_businesses}
              onChange={(e) => setSettings((prev) => ({ ...prev, prioritize_new_businesses: e.target.checked }))}
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div className="flex-1">
              <div className="font-semibold text-sm text-stone-900">Priorizar empresas recém-publicadas</div>
              <div className="text-xs text-stone-600 mt-0.5">Decaimento progressivo a partir da primeira publicação.</div>
            </div>
          </label>

          <div className="p-4 rounded-xl border border-stone-200 space-y-1.5">
            <label className="block text-sm font-semibold text-stone-900" htmlFor="new-biz-days">
              Período de prioridade para novas empresas (dias)
            </label>
            <input
              id="new-biz-days"
              type="number"
              min={1}
              max={90}
              value={settings.new_business_priority_days}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, new_business_priority_days: Number(e.target.value) || 15 }))
              }
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.prioritize_low_exposure}
              onChange={(e) => setSettings((prev) => ({ ...prev, prioritize_low_exposure: e.target.checked }))}
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Priorizar empresas com baixa exposição</div>
              <div className="text-xs text-stone-600 mt-0.5">Evita permanência prolongada nas últimas páginas.</div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.consider_plan_priority}
              onChange={(e) => setSettings((prev) => ({ ...prev, consider_plan_priority: e.target.checked }))}
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Considerar prioridade dos planos comerciais</div>
              <div className="text-xs text-stone-600 mt-0.5">
                Desativado por padrão até validação comercial (Esquadro 1.0x, Compasso 1.5x, Acácia 2.0x).
              </div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.diversify_segments}
              onChange={(e) => setSettings((prev) => ({ ...prev, diversify_segments: e.target.checked }))}
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Diversificar segmentos</div>
              <div className="text-xs text-stone-600 mt-0.5">Reduz concentração consecutiva da mesma categoria.</div>
            </div>
          </label>

          <label className="flex items-start gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.avoid_consecutive_first_page}
              onChange={(e) =>
                setSettings((prev) => ({ ...prev, avoid_consecutive_first_page: e.target.checked }))
              }
              className="mt-1 h-4 w-4 accent-[#6A1021]"
            />
            <div>
              <div className="font-semibold text-sm text-stone-900">Evitar repetição consecutiva na primeira página</div>
              <div className="text-xs text-stone-600 mt-0.5">
                Alterna empresas da primeira página entre ciclos quando há volume elegível suficiente.
              </div>
            </div>
          </label>
        </div>
      </section>

      {/* 5. Plataformas e Abrangência */}
      <section className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
          <Globe className="w-5 h-5 text-[#6A1021]" />
          <span>5. Plataformas e Abrangência</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="flex items-center gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.apply_on_web}
              onChange={(e) => setSettings((prev) => ({ ...prev, apply_on_web: e.target.checked }))}
              className="h-4 w-4 accent-[#6A1021]"
            />
            <Globe className="w-4 h-4 text-stone-600" />
            <span className="text-sm font-semibold text-stone-900">Aplicar na Web (Desktop e Mobile)</span>
          </label>

          <label className="flex items-center gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.apply_on_android}
              onChange={(e) => setSettings((prev) => ({ ...prev, apply_on_android: e.target.checked }))}
              className="h-4 w-4 accent-[#6A1021]"
            />
            <Smartphone className="w-4 h-4 text-stone-600" />
            <span className="text-sm font-semibold text-stone-900">Aplicar no Android</span>
          </label>

          <label className="flex items-center gap-3 p-4 rounded-xl border border-stone-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.apply_on_ios}
              onChange={(e) => setSettings((prev) => ({ ...prev, apply_on_ios: e.target.checked }))}
              className="h-4 w-4 accent-[#6A1021]"
            />
            <Smartphone className="w-4 h-4 text-stone-600" />
            <span className="text-sm font-semibold text-stone-900">Aplicar no iOS</span>
          </label>
        </div>
      </section>

      {/* Prévia da Distribuição (Dry-Run) */}
      {previewItems && (
        <section ref={previewRef} tabIndex={-1} aria-label="Distribuição simulada" className="bg-white p-6 rounded-2xl border border-amber-300 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold text-stone-900">
                Prévia da Distribuição ({previewMode === 'smart_boost' ? 'Impulsionamento Inteligente' : 'Rotatividade Equilibrada'})
              </h3>
              <p className="text-xs text-stone-600">
                Simulação somente leitura. Não registra impressões nem altera o ciclo ativo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreviewItems(null)}
              className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-600"
              aria-label="Fechar prévia"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500">
                  <th className="py-2 pr-3">#</th>
                  <th className="py-2 pr-3">Empresa</th>
                  <th className="py-2 pr-3">Segmento</th>
                  <th className="py-2 pr-3">Plano</th>
                  <th className="py-2 pr-3">Página</th>
                  <th className="py-2 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {previewItems.length === 0 && <tr><td colSpan={6} className="py-3">Nenhuma empresa publicada para esta distribuição.</td></tr>}
                {previewItems.map((item) => (
                  <tr key={item.business_id}>
                    <td className="py-2 pr-3 font-semibold">{item.position}</td>
                    <td className="py-2 pr-3 font-medium text-stone-900">{item.name}</td>
                    <td className="py-2 pr-3 text-stone-600">{item.category_slug || '—'}</td>
                    <td className="py-2 pr-3 uppercase text-stone-600">{item.plan_code}</td>
                    <td className="py-2 pr-3">
                      {item.is_first_page ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">1ª página</span>
                      ) : (
                        <span className="text-stone-500">Demais</span>
                      )}
                    </td>
                    <td className="py-2 text-right font-mono">{item.score.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 6. Histórico de Alterações */}
      <section className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
        <h2 className="text-lg font-bold text-stone-900 flex items-center gap-2">
          <History className="w-5 h-5 text-[#6A1021]" />
          <span>6. Histórico de Alterações</span>
        </h2>

        {overview.auditHistory.length === 0 ? (
          <p className="text-sm text-stone-500">Nenhuma alteração administrativa registrada ainda.</p>
        ) : (
          <div className="divide-y divide-stone-100">
            {overview.auditHistory.map((entry) => (
              <div key={entry.id} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm">
                <div>
                  <span className="font-semibold text-stone-900">{entry.summary}</span>
                  <span className="text-xs text-stone-500 ml-2">por {entry.actor_email}</span>
                </div>
                <span className="text-xs text-stone-500">{formatDateTime(entry.created_at)}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal de confirmação para gerar nova distribuição */}
      {confirmGenerateOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-lg font-bold text-stone-900">Confirmar nova distribuição</h3>
            <p className="text-sm text-stone-600">
              Esta ação encerrará o ciclo atual e calculará uma nova ordem de exposição imediatamente.
              Navegações em andamento manterão o snapshot anterior até a conclusão.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmGenerateOpen(false)}
                className="px-4 py-2 rounded-xl border border-stone-300 text-sm font-medium text-stone-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleForceGenerate()}
                className="px-4 py-2 rounded-xl bg-[#6A1021] text-white text-sm font-semibold"
              >
                Confirmar geração
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

