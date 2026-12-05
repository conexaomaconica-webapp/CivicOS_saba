'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderUp,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { formatImportBytes } from '@/lib/import/local-folder-scanner';
import { SMART_IMPORT_README_CONTENT } from '@/lib/import/smart-import-config';
import {
  analyzeImportFolder,
  buildLocalImportPlan,
  computeQuotasSummary,
  recomputeAnalysisSummary,
  revokePreviewUrls,
} from '@/lib/import/import-plan';
import {
  executeFullImportBatch,
  type ImportExecutionItemState,
  type ImportExecutionSummary,
} from '@/lib/import/smart-import-executor';
import {
  importAdminBenefitItemAction,
  importAdminBusinessDetailsFromSheetAction,
  importAdminMediaItemAction,
  importAdminServiceItemAction,
  listAdminSmartImportJobsAction,
  recordAdminSmartImportJobAction,
} from '@/app/actions/smart-import';
import type {
  SmartImportJobRecord,
  SmartImportMode,
} from '@/lib/import/smart-import-history-service';
import {
  parseAdvertiserSpreadsheetBuffer,
  type ParsedExcelWorkbookResult,
} from '@/lib/import/smart-import-excel';
import type {
  BenefitProposal,
  ClassifiedFileItem,
  ExistingBusinessContext,
  ImportAnalysisState,
  ImportCategory,
  ServiceProposal,
} from '@/lib/import/smart-import-types';

export interface SmartImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  businessId: string;
  businessName: string;
  existingContext?: ExistingBusinessContext;
  /** Feature flag específica para importação via planilha Excel/CSV. */
  excelEnabled?: boolean;
  /** Chamado após importação concluída para atualizar o Prontuário 360. */
  onImportCompleted?: () => void;
  /** Permite injetar estado de análise diretamente em testes/homologação visual. */
  initialAnalysisState?: ImportAnalysisState | null;
}

const CATEGORY_ORDER: Array<{ key: ImportCategory; label: string; description: string }> = [
  { key: 'logo', label: 'Logomarca', description: 'Identidade principal da empresa (PNG transparente recomendado).' },
  { key: 'cover', label: 'Capa', description: 'Capa única exibida de forma responsiva em desktop e mobile.' },
  { key: 'gallery', label: 'Galeria', description: 'Fotos da empresa e instalações.' },
  { key: 'services', label: 'Serviços', description: 'Propostas de serviços agrupadas por subpasta.' },
  { key: 'certifications', label: 'Certificações', description: 'Selos e certificações de mercado (Plano Acácia).' },
  { key: 'benefits', label: 'Benefícios', description: 'Propostas de vantagens sujeitas a preenchimento de regras.' },
  { key: 'videos', label: 'Vídeos', description: 'Links públicos HTTPS identificados em arquivos .txt.' },
  { key: 'data', label: 'Dados cadastrais', description: 'Arquivos reservados para importação cadastral (IMP-5).' },
  { key: 'unclassified', label: 'Arquivos não classificados', description: 'Reclassifique manualmente para uma categoria compatível.' },
  { key: 'incompatible', label: 'Arquivos incompatíveis', description: 'Arquivos bloqueados ou não suportados.' },
];

export function SmartImportModal({
  isOpen,
  onClose,
  businessId,
  businessName,
  existingContext,
  excelEnabled = true,
  onImportCompleted,
  initialAnalysisState = null,
}: SmartImportModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const execAbortRef = useRef<AbortController | null>(null);
  const latestItemsRef = useRef<ClassifiedFileItem[]>([]);

  const [analysis, setAnalysis] = useState<ImportAnalysisState | null>(initialAnalysisState);
  const [analyzing, setAnalyzing] = useState(false);
  const [step, setStep] = useState<'select' | 'review' | 'summary' | 'executing' | 'result'>(
    initialAnalysisState ? 'review' : 'select',
  );
  const [confirmReplaceLogo, setConfirmReplaceLogo] = useState(false);
  const [confirmReplaceCover, setConfirmReplaceCover] = useState(false);
  const [execItems, setExecItems] = useState<ImportExecutionItemState[]>([]);
  const [execSummary, setExecSummary] = useState<ImportExecutionSummary | null>(null);
  const [showInstructions, setShowInstructions] = useState(false);
  const [logoBgMode, setLogoBgMode] = useState<'checker' | 'light' | 'dark'>('checker');
  const [zoomPreview, setZoomPreview] = useState<{ url: string; name: string } | null>(null);
  const [spreadsheetPreview, setSpreadsheetPreview] = useState<ParsedExcelWorkbookResult | null>(null);
  const [importMode, setImportMode] = useState<SmartImportMode>('complementary');
  const [showCompare, setShowCompare] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyJobs, setHistoryJobs] = useState<SmartImportJobRecord[]>([]);
  const [historyWarning, setHistoryWarning] = useState<string | null>(null);
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({
    logo: true,
    cover: true,
    gallery: true,
    services: true,
    certifications: true,
    benefits: true,
    videos: true,
    data: true,
    unclassified: true,
    incompatible: true,
  });

  useEffect(() => {
    latestItemsRef.current = analysis?.items || [];
  }, [analysis]);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      revokePreviewUrls(latestItemsRef.current);
      setAnalysis(initialAnalysisState);
      setStep(initialAnalysisState ? 'review' : 'select');
      setAnalyzing(false);
      setShowInstructions(false);
      setZoomPreview(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  }, [isOpen, initialAnalysisState]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      revokePreviewUrls(latestItemsRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomPreview) setZoomPreview(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, zoomPreview]);

  const updateAnalysisWithSummary = (updater: (prev: ImportAnalysisState) => ImportAnalysisState) => {
    setAnalysis((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      const quotas = computeQuotasSummary(next.items, next.services, next.benefits, existingContext);
      const summary = recomputeAnalysisSummary(
        next.rootFolderName,
        next.items,
        next.services,
        next.benefits,
        quotas,
        next.summary.ignoredSystemFilesCount,
      );
      return { ...next, quotas, summary };
    });
  };

  const handleFolderSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    revokePreviewUrls(latestItemsRef.current);
    setAnalyzing(true);
    setAnalysis(null);

    try {
      const result = await analyzeImportFolder(files, existingContext, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) {
        revokePreviewUrls(result.items);
        return;
      }
      setAnalysis(result);
      const sheetItem = result.items.find(
        (i) => i.category === 'data' && /\.(xlsx|xls|csv)$/i.test(i.name) && Boolean(i.fileRef),
      );
      if (excelEnabled && sheetItem?.fileRef) {
        try {
          const buf = await sheetItem.fileRef.arrayBuffer();
          const parsedSheet = await parseAdvertiserSpreadsheetBuffer(buf, sheetItem.fileRef.size);
          if (!controller.signal.aborted) {
            setSpreadsheetPreview(parsedSheet);
          }
        } catch {
          setSpreadsheetPreview(null);
        }
      } else {
        setSpreadsheetPreview(null);
      }
      setStep('review');
    } catch {
      // Análise cancelada pelo usuário
    } finally {
      if (abortRef.current === controller) {
        setAnalyzing(false);
      }
    }
  };

  const handleCancelAnalysis = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setAnalyzing(false);
  };

  const handleResetSelection = () => {
    abortRef.current?.abort();
    execAbortRef.current?.abort();
    revokePreviewUrls(latestItemsRef.current);
    setAnalysis(null);
    setSpreadsheetPreview(null);
    setExecItems([]);
    setExecSummary(null);
    setConfirmReplaceLogo(false);
    setConfirmReplaceCover(false);
    setStep('select');
    if (inputRef.current) inputRef.current.value = '';
  };

  const preparedPlan = useMemo(() => {
    if (!analysis) return null;
    return buildLocalImportPlan(analysis, businessId, existingContext);
  }, [analysis, businessId, existingContext]);

  const executableMediaItems = useMemo(() => {
    if (!analysis) return [];
    return analysis.items.filter(
      (i) =>
        i.selected &&
        i.validationStatus !== 'incompatible' &&
        (i.category === 'logo' ||
          i.category === 'cover' ||
          i.category === 'gallery' ||
          i.category === 'certifications') &&
        Boolean(i.fileRef),
    );
  }, [analysis]);

  const executableServices = useMemo(
    () => (analysis?.services || []).filter((s) => s.selected),
    [analysis],
  );

  const executableBenefits = useMemo(
    () => (analysis?.benefits || []).filter((b) => b.selected),
    [analysis],
  );

  const executableDetailsFields = useMemo(() => {
    const map: Record<string, string> = {};
    if (!spreadsheetPreview?.success) return map;
    for (const f of spreadsheetPreview.fields) {
      if (f.selected && f.value.trim()) {
        map[f.field] = f.value;
      }
    }
    return map;
  }, [spreadsheetPreview]);

  const runImportExecution = async (
    itemsToRun: ClassifiedFileItem[],
    servicesToRun: ServiceProposal[] = executableServices,
    benefitsToRun: BenefitProposal[] = executableBenefits,
    detailsToRun: Record<string, string> = executableDetailsFields,
  ) => {
    const hasDetails = Object.keys(detailsToRun).length > 0;
    if (itemsToRun.length === 0 && servicesToRun.length === 0 && benefitsToRun.length === 0 && !hasDetails) return;
    execAbortRef.current?.abort();
    const controller = new AbortController();
    execAbortRef.current = controller;

    setStep('executing');
    setExecSummary(null);
    setExecItems([
      ...itemsToRun.map((i) => ({
        localId: i.id,
        name: i.name,
        relativePath: i.relativePath,
        category: i.category,
        status: 'waiting' as const,
      })),
      ...servicesToRun.map((s) => ({
        localId: `service:${s.key}`,
        name: s.title || s.folderName,
        relativePath: `Servicos/${s.folderName}`,
        category: 'services' as const,
        status: 'waiting' as const,
      })),
      ...benefitsToRun.map((b) => ({
        localId: `benefit:${b.key}`,
        name: b.title || b.folderName,
        relativePath: `Beneficios/${b.folderName}`,
        category: 'benefits' as const,
        status: 'waiting' as const,
      })),
    ]);

    const { results, summary } = await executeFullImportBatch({
      businessId,
      items: itemsToRun,
      services: servicesToRun,
      benefits: benefitsToRun,
      detailsFields: detailsToRun,
      confirmReplaceLogo: confirmReplaceLogo || importMode === 'replace_selected',
      confirmReplaceCover: confirmReplaceCover || importMode === 'replace_selected',
      mediaActionFn: importAdminMediaItemAction,
      serviceActionFn: importAdminServiceItemAction,
      benefitActionFn: importAdminBenefitItemAction,
      detailsActionFn: importAdminBusinessDetailsFromSheetAction,
      signal: controller.signal,
      onItemUpdate: (itemId, nextState) => {
        setExecItems((prev) => prev.map((it) => (it.localId === itemId ? nextState : it)));
      },
    });

    setExecItems(results);
    setExecSummary(summary);
    setStep('result');
    if (summary.importedCount > 0) {
      onImportCompleted?.();
    }

    try {
      await recordAdminSmartImportJobAction({
        businessId,
        importMode,
        totalItems: summary.totalSelected,
        importedCount: summary.importedCount,
        skippedCount: summary.skippedCount,
        failedCount: summary.failedCount,
        items: results.map((r) => ({
          category: r.category,
          relativePath: r.relativePath,
          fileName: r.name,
          actionTaken:
            r.status === 'completed'
              ? 'imported'
              : r.status === 'skipped'
                ? 'skipped'
                : r.status === 'cancelled'
                  ? 'cancelled'
                  : r.status === 'indeterminate'
                    ? 'indeterminate'
                    : 'failed',
          message: r.message,
        })),
      });
    } catch {
      // Registro de histórico é não-bloqueante
    }
  };

  const handleOpenHistory = async () => {
    const nextOpen = !showHistory;
    setShowHistory(nextOpen);
    if (!nextOpen) return;
    setHistoryLoading(true);
    try {
      const res = await listAdminSmartImportJobsAction(businessId);
      setHistoryJobs(res.jobs);
      setHistoryWarning(res.warning ?? null);
    } catch {
      setHistoryWarning('Não foi possível carregar o histórico.');
    } finally {
      setHistoryLoading(false);
    }
  };

  if (!isOpen) return null;

  const toggleItemSelected = (itemId: string) => {
    updateAnalysisWithSummary((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.id === itemId && i.validationStatus !== 'incompatible'
          ? { ...i, selected: !i.selected }
          : i,
      ),
    }));
  };

  const selectSingleInCategory = (category: 'logo' | 'cover', itemId: string | null) => {
    updateAnalysisWithSummary((prev) => ({
      ...prev,
      keepExistingLogo: category === 'logo' ? itemId === null : prev.keepExistingLogo,
      keepExistingCover: category === 'cover' ? itemId === null : prev.keepExistingCover,
      items: prev.items.map((i) =>
        i.category === category
          ? { ...i, selected: itemId !== null && i.id === itemId && i.validationStatus !== 'incompatible' }
          : i,
      ),
    }));
  };

  const setAllGallerySelected = (selected: boolean) => {
    updateAnalysisWithSummary((prev) => ({
      ...prev,
      items: prev.items.map((i) =>
        i.category === 'gallery' && i.validationStatus !== 'incompatible' && !i.duplicateWithinCategory
          ? { ...i, selected }
          : i,
      ),
    }));
  };

  const moveGalleryItem = (itemId: string, direction: -1 | 1) => {
    updateAnalysisWithSummary((prev) => {
      const gallery = prev.items
        .filter((i) => i.category === 'gallery')
        .sort((a, b) => a.order - b.order);
      const idx = gallery.findIndex((g) => g.id === itemId);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= gallery.length) return prev;
      const a = gallery[idx]!;
      const b = gallery[targetIdx]!;
      const orderA = a.order;
      const orderB = b.order;
      return {
        ...prev,
        items: prev.items.map((i) => {
          if (i.id === a.id) return { ...i, order: orderB };
          if (i.id === b.id) return { ...i, order: orderA };
          return i;
        }),
      };
    });
  };

  const reclassifyItem = (itemId: string, targetCategory: ImportCategory | 'ignore') => {
    updateAnalysisWithSummary((prev) => ({
      ...prev,
      items: prev.items.map((i) => {
        if (i.id !== itemId) return i;
        if (targetCategory === 'ignore') {
          return { ...i, selected: false };
        }
        return {
          ...i,
          category: targetCategory,
          manualCategory: targetCategory,
          selected: targetCategory !== 'incompatible' && targetCategory !== 'unclassified',
        };
      }),
    }));
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-stone-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-3xl border border-[#C9A227]/40 bg-[#FAF7F2] text-stone-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-4 border-b border-stone-200 bg-white px-6 py-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#4B161B] text-[#C9A227] flex items-center justify-center shrink-0">
              <FolderUp className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#96751E]">
                Importação inteligente · {businessName}
              </p>
              <h2
                id="smart-import-modal-title"
                className="font-serif text-lg sm:text-xl font-bold text-[#4B161B]"
              >
                Importe os materiais do anunciante
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cancelar e fechar"
            className="rounded-xl p-2 text-stone-500 hover:bg-stone-100 hover:text-stone-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <input
          ref={inputRef}
          type="file"
          multiple
          // eslint-disable-next-line @typescript-eslint/ban-ts-comment
          // @ts-ignore webkitdirectory é suportado nos navegadores desktop modernos
          webkitdirectory=""
          directory=""
          onChange={(e) => void handleFolderSelected(e)}
          className="hidden"
          aria-label="Selecionar pasta do anunciante"
          data-business-id={businessId}
        />

        {/* Corpo */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {analyzing && (
            <div className="rounded-2xl border border-[#C9A227]/40 bg-white p-8 text-center space-y-4">
              <Loader2 className="w-8 h-8 animate-spin text-[#4B161B] mx-auto" />
              <div className="space-y-1">
                <p className="font-serif text-base font-bold text-[#4B161B]">
                  Analisando pasta localmente...
                </p>
                <p className="text-xs text-stone-600">
                  Classificando subpastas, validando assinaturas binárias, dimensões e duplicidades SHA-256. Nenhum arquivo está sendo enviado.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelAnalysis}
                className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer"
              >
                Cancelar análise
              </button>
            </div>
          )}

          {!analyzing && step === 'select' && (
            <div className="space-y-5">
              <p className="text-sm text-stone-700 leading-relaxed">
                Selecione a pasta principal da empresa. A plataforma identificará os materiais organizados nas subpastas, sem necessidade de renomear os arquivos.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex flex-col items-start gap-2 rounded-2xl border-2 border-[#4B161B] bg-[#4B161B] p-4 text-left text-white hover:bg-[#301015] transition-colors cursor-pointer"
                >
                  <FolderOpen className="w-5 h-5 text-[#C9A227]" aria-hidden="true" />
                  <div>
                    <span className="block text-sm font-bold">Selecionar pasta do anunciante</span>
                    <span className="block text-[11px] text-stone-200 mt-0.5">
                      Classificação e prévia local no navegador
                    </span>
                  </div>
                </button>

                <a
                  href="/api/admin/import/template"
                  download="modelo-importacao-anunciante.zip"
                  className="flex flex-col items-start gap-2 rounded-2xl border border-stone-300 bg-white p-4 text-left text-stone-900 hover:border-[#C9A227] transition-colors"
                >
                  <Download className="w-5 h-5 text-[#4B161B]" aria-hidden="true" />
                  <div>
                    <span className="block text-sm font-bold text-[#4B161B]">Baixar modelo de pastas</span>
                    <span className="block text-[11px] text-stone-600 mt-0.5">
                      Arquivo modelo-importacao-anunciante.zip
                    </span>
                  </div>
                </a>

                <button
                  type="button"
                  onClick={() => setShowInstructions((prev) => !prev)}
                  aria-expanded={showInstructions}
                  className="flex flex-col items-start gap-2 rounded-2xl border border-stone-300 bg-white p-4 text-left text-stone-900 hover:border-[#C9A227] transition-colors cursor-pointer"
                >
                  <BookOpen className="w-5 h-5 text-[#4B161B]" aria-hidden="true" />
                  <div>
                    <span className="block text-sm font-bold text-[#4B161B]">
                      Consultar instruções de organização
                    </span>
                    <span className="block text-[11px] text-stone-600 mt-0.5">
                      {showInstructions ? 'Ocultar guia de subpastas' : 'Ver estrutura recomendada'}
                    </span>
                  </div>
                </button>
              </div>

              {showInstructions && (
                <div className="rounded-2xl border border-[#C9A227]/40 bg-white p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#4B161B]">
                    Instruções de organização das subpastas
                  </h3>
                  <pre className="whitespace-pre-wrap font-mono text-[11px] text-stone-700 leading-relaxed bg-stone-50 p-3 rounded-xl border border-stone-200 max-h-64 overflow-y-auto">
                    {SMART_IMPORT_README_CONTENT}
                  </pre>
                </div>
              )}
            </div>
          )}

          {!analyzing && analysis && step === 'review' && (
            <div className="space-y-5">
              {/* Banner de status local */}
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-emerald-950">
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-xs font-bold">
                      Análise concluída. Nenhum arquivo foi enviado ou alterado.
                    </p>
                    <p className="text-[11px] text-emerald-800">
                      Pasta: <strong>{analysis.rootFolderName}</strong> · {analysis.summary.totalFilesFound} encontrado(s) · {analysis.summary.validFilesCount} válido(s) · {analysis.summary.selectedFilesCount} selecionado(s)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#4B161B] hover:bg-[#301015] px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-[#C9A227]" />
                  <span>Ver resumo preparado</span>
                </button>
              </div>

              {/* Controles IMP-6: Modo de atualização, Comparativo e Histórico */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-stone-700">Modo de importação:</span>
                  <button
                    type="button"
                    onClick={() => setImportMode('complementary')}
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      importMode === 'complementary'
                        ? 'bg-[#4B161B] text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    Complementar (padrão)
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('replace_selected')}
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      importMode === 'replace_selected'
                        ? 'bg-[#4B161B] text-white'
                        : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    }`}
                  >
                    Substituição controlada
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCompare((v) => !v)}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    {showCompare ? 'Ocultar comparativo' : 'Comparar com cadastro atual'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenHistory()}
                    className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    Histórico de importações
                  </button>
                </div>
              </div>

              {showCompare && (
                <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-2 text-xs">
                  <h4 className="font-bold text-[#4B161B]">Comparativo: Cadastro atual vs Pasta selecionada</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    <div className="rounded-lg bg-stone-50 p-2.5 border border-stone-200">
                      <span className="font-bold text-stone-700 block">Logomarca</span>
                      <span>Atual: {existingContext?.existingLogoUrl ? 'Cadastrada' : 'Ausente'}</span> ·{' '}
                      <span>Novo: {analysis.items.some((i) => i.category === 'logo' && i.selected) ? 'Selecionada' : 'Manter'}</span>
                    </div>
                    <div className="rounded-lg bg-stone-50 p-2.5 border border-stone-200">
                      <span className="font-bold text-stone-700 block">Capa</span>
                      <span>Atual: {existingContext?.existingCoverUrl ? 'Cadastrada' : 'Ausente'}</span> ·{' '}
                      <span>Novo: {analysis.items.some((i) => i.category === 'cover' && i.selected) ? 'Selecionada' : 'Manter'}</span>
                    </div>
                    <div className="rounded-lg bg-stone-50 p-2.5 border border-stone-200">
                      <span className="font-bold text-stone-700 block">Galeria</span>
                      <span>
                        Atual: {existingContext?.galleryCount ?? 0}/
                        {analysis.quotas.find((q) => q.category === 'gallery')?.limit ?? existingContext?.galleryLimit ?? '—'}
                      </span>{' '}
                      · <span>+{analysis.items.filter((i) => i.category === 'gallery' && i.selected).length}</span>
                    </div>
                    <div className="rounded-lg bg-stone-50 p-2.5 border border-stone-200">
                      <span className="font-bold text-stone-700 block">Serviços</span>
                      <span>
                        Atual: {existingContext?.servicesCount ?? 0}/
                        {analysis.quotas.find((q) => q.category === 'services')?.limit ?? existingContext?.servicesLimit ?? '—'}
                      </span>{' '}
                      · <span>+{executableServices.length}</span>
                    </div>
                    <div className="rounded-lg bg-stone-50 p-2.5 border border-stone-200">
                      <span className="font-bold text-stone-700 block">Benefícios</span>
                      <span>
                        Atual: {existingContext?.benefitsCount ?? 0}/
                        {analysis.quotas.find((q) => q.category === 'benefits')?.limit ?? existingContext?.benefitsLimit ?? '—'}
                      </span>{' '}
                      · <span>+{executableBenefits.length}</span>
                    </div>
                    <div className="rounded-lg bg-stone-50 p-2.5 border border-stone-200">
                      <span className="font-bold text-stone-700 block">Planilha cadastral</span>
                      <span>{Object.keys(executableDetailsFields).length} campo(s) selecionado(s)</span>
                    </div>
                  </div>
                </div>
              )}

              {showHistory && (
                <div className="rounded-xl border border-stone-200 bg-white p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-[#4B161B]">Histórico de importações</h4>
                    <button
                      type="button"
                      onClick={() => setShowHistory(false)}
                      className="text-stone-500 hover:text-stone-800 cursor-pointer"
                    >
                      Fechar
                    </button>
                  </div>
                  {historyLoading && <p className="text-stone-500">Carregando histórico...</p>}
                  {!historyLoading && historyWarning && (
                    <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">{historyWarning}</p>
                  )}
                  {!historyLoading && !historyWarning && historyJobs.length === 0 && (
                    <p className="text-stone-500">Nenhuma importação registrada ainda para esta empresa.</p>
                  )}
                  {!historyLoading && historyJobs.length > 0 && (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {historyJobs.map((job) => (
                        <div key={job.id} className="flex items-center justify-between rounded-lg border border-stone-100 bg-stone-50 px-3 py-1.5">
                          <span>
                            <strong>{job.import_mode === 'replace_selected' ? 'Substituição' : 'Complementar'}</strong> ·{' '}
                            {job.imported_count} importado(s), {job.skipped_count} ignorado(s), {job.failed_count} falha(s)
                          </span>
                          <span className="text-[11px] text-stone-500">{job.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {analysis.blockedReason && (
                <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
                  <span>{analysis.blockedReason}</span>
                </div>
              )}

              {analysis.summary.quotaAlerts.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 space-y-1">
                  <p className="font-bold">Alertas de cotas do plano:</p>
                  {analysis.summary.quotaAlerts.map((al) => (
                    <p key={al}>{al}</p>
                  ))}
                </div>
              )}

              {/* Seções agrupadas por categoria */}
              {CATEGORY_ORDER.map(({ key, label, description }) => {
                const catItems = analysis.items
                  .filter((i) => i.category === key)
                  .sort((a, b) => a.order - b.order);

                if (
                  catItems.length === 0 &&
                  !(key === 'services' && analysis.services.length > 0) &&
                  !(key === 'benefits' && analysis.benefits.length > 0)
                ) {
                  return null;
                }

                const validCount = catItems.filter((i) => i.validationStatus !== 'incompatible').length;
                const selectedCount =
                  key === 'services'
                    ? analysis.services.filter((s) => s.selected).length
                    : key === 'benefits'
                      ? analysis.benefits.filter((b) => b.selected).length
                      : catItems.filter((i) => i.selected).length;
                const isExpanded = expandedCats[key] ?? true;

                return (
                  <section
                    key={key}
                    className="rounded-2xl border border-stone-200 bg-white overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedCats((prev) => ({ ...prev, [key]: !isExpanded }))
                      }
                      aria-expanded={isExpanded}
                      className="w-full px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-50/70 hover:bg-stone-100/70 transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2.5">
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-stone-500 shrink-0" />
                        )}
                        <div>
                          <h3 className="font-serif text-sm font-bold text-[#4B161B]">{label}</h3>
                          <p className="text-[11px] text-stone-500">{description}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                        <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-stone-800">
                          {catItems.length} arquivo(s)
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">
                          {validCount} válido(s)
                        </span>
                        <span className="rounded-full bg-[#4B161B] px-2.5 py-0.5 text-white">
                          {selectedCount} selecionado(s)
                        </span>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="p-5 space-y-4 border-t border-stone-100">
                        {/* Logomarca: fundo quadriculado + manter atual */}
                        {key === 'logo' && (
                          <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-stone-100">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-semibold text-stone-600">Fundo da prévia:</span>
                              {(['checker', 'light', 'dark'] as const).map((bg) => (
                                <button
                                  key={bg}
                                  type="button"
                                  onClick={() => setLogoBgMode(bg)}
                                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                                    logoBgMode === bg
                                      ? 'bg-[#4B161B] text-white'
                                      : 'bg-stone-100 text-stone-700'
                                  }`}
                                >
                                  {bg === 'checker' ? 'Quadriculado' : bg === 'light' ? 'Claro' : 'Escuro'}
                                </button>
                              ))}
                            </div>
                            {existingContext?.hasLogo && (
                              <button
                                type="button"
                                onClick={() => selectSingleInCategory('logo', null)}
                                className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                                  analysis.keepExistingLogo
                                    ? 'border-[#4B161B] bg-[#4B161B]/10 text-[#4B161B]'
                                    : 'border-stone-300 bg-white text-stone-700'
                                }`}
                              >
                                {analysis.keepExistingLogo ? '✓ Mantendo logomarca atual' : 'Manter logomarca atual'}
                              </button>
                            )}
                          </div>
                        )}

                        {/* Capa: manter atual */}
                        {key === 'cover' && existingContext?.hasCover && (
                          <div className="flex justify-end pb-2 border-b border-stone-100">
                            <button
                              type="button"
                              onClick={() => selectSingleInCategory('cover', null)}
                              className={`rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                                analysis.keepExistingCover
                                  ? 'border-[#4B161B] bg-[#4B161B]/10 text-[#4B161B]'
                                  : 'border-stone-300 bg-white text-stone-700'
                              }`}
                            >
                              {analysis.keepExistingCover ? '✓ Mantendo capa atual' : 'Manter capa atual'}
                            </button>
                          </div>
                        )}

                        {/* Galeria: selecionar todas / desmarcar todas */}
                        {key === 'gallery' && (
                          <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
                            <button
                              type="button"
                              onClick={() => setAllGallerySelected(true)}
                              className="rounded-lg bg-stone-100 hover:bg-stone-200 px-3 py-1.5 text-xs font-bold text-stone-800 cursor-pointer"
                            >
                              Selecionar todas
                            </button>
                            <button
                              type="button"
                              onClick={() => setAllGallerySelected(false)}
                              className="rounded-lg bg-stone-100 hover:bg-stone-200 px-3 py-1.5 text-xs font-bold text-stone-800 cursor-pointer"
                            >
                              Desmarcar todas
                            </button>
                          </div>
                        )}

                        {/* Serviços agrupados */}
                        {key === 'services' && (
                          <div className="space-y-4">
                            {analysis.services.map((svc) => (
                              <div key={svc.key} className="rounded-xl border border-stone-200 p-4 space-y-3 bg-stone-50/50">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#4B161B] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={svc.selected}
                                      onChange={() =>
                                        updateAnalysisWithSummary((prev) => ({
                                          ...prev,
                                          services: prev.services.map((s) =>
                                            s.key === svc.key ? { ...s, selected: !s.selected } : s,
                                          ),
                                        }))
                                      }
                                    />
                                    <span>Ordem sugerida #{svc.suggestedOrder} ({svc.folderName})</span>
                                  </label>
                                  <span className="text-[11px] text-stone-500">
                                    {svc.images.length} imagem(ns) · {svc.textFiles.length} texto(s)
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <label className="block text-xs font-semibold text-stone-700 space-y-1">
                                    <span>Título do serviço</span>
                                    <input
                                      type="text"
                                      value={svc.title}
                                      onChange={(e) =>
                                        updateAnalysisWithSummary((prev) => ({
                                          ...prev,
                                          services: prev.services.map((s) =>
                                            s.key === svc.key ? { ...s, title: e.target.value } : s,
                                          ),
                                        }))
                                      }
                                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                                    />
                                  </label>
                                  <label className="block text-xs font-semibold text-stone-700 space-y-1">
                                    <span>Descrição (revisão local)</span>
                                    <textarea
                                      rows={2}
                                      value={svc.description}
                                      onChange={(e) =>
                                        updateAnalysisWithSummary((prev) => ({
                                          ...prev,
                                          services: prev.services.map((s) =>
                                            s.key === svc.key ? { ...s, description: e.target.value } : s,
                                          ),
                                        }))
                                      }
                                      placeholder="Nenhuma descrição em .txt encontrada"
                                      className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                                    />
                                  </label>
                                </div>

                                {svc.images.length > 0 && (
                                  <div className="flex flex-wrap gap-2">
                                    {svc.images.map((img) => (
                                      <button
                                        key={img.id}
                                        type="button"
                                        onClick={() =>
                                          updateAnalysisWithSummary((prev) => ({
                                            ...prev,
                                            services: prev.services.map((s) =>
                                              s.key === svc.key ? { ...s, selectedImageId: img.id } : s,
                                            ),
                                          }))
                                        }
                                        className={`rounded-xl border p-1.5 text-left cursor-pointer ${
                                          svc.selectedImageId === img.id
                                            ? 'border-[#4B161B] ring-2 ring-[#4B161B]/20 bg-white'
                                            : 'border-stone-200 bg-white'
                                        }`}
                                      >
                                        {img.previewUrl && (
                                          <img src={img.previewUrl} alt={img.name} className="w-20 h-16 object-cover rounded-lg" />
                                        )}
                                        <p className="text-[10px] font-semibold text-stone-700 truncate max-w-[80px] mt-1">
                                          {img.name}
                                        </p>
                                      </button>
                                    ))}
                                  </div>
                                )}

                                {svc.pendingFields.length > 0 && (
                                  <p className="text-[11px] text-amber-800">
                                    Pendências: {svc.pendingFields.join(' · ')}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Benefícios agrupados */}
                        {key === 'benefits' && (
                          <div className="space-y-4">
                            {analysis.benefits.map((ben) => (
                              <div key={ben.key} className="rounded-xl border border-stone-200 p-4 space-y-3 bg-stone-50/50">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#4B161B] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={ben.selected}
                                      onChange={() =>
                                        updateAnalysisWithSummary((prev) => ({
                                          ...prev,
                                          benefits: prev.benefits.map((b) =>
                                            b.key === ben.key ? { ...b, selected: !b.selected } : b,
                                          ),
                                        }))
                                      }
                                    />
                                    <span>Pasta: {ben.folderName}</span>
                                  </label>
                                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                                    {ben.publishImmediately &&
                                    ben.description.trim().length >= 10 &&
                                    ((ben.discountPercentage ?? 0) > 0 || Boolean(ben.externalUrl?.trim()))
                                      ? 'Pronto para publicar'
                                      : 'Será salvo como rascunho'}
                                  </span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                                      Título do benefício
                                    </label>
                                    <input
                                      type="text"
                                      value={ben.title}
                                      onChange={(e) =>
                                        updateAnalysisWithSummary((prev) => ({
                                          ...prev,
                                          benefits: prev.benefits.map((b) =>
                                            b.key === ben.key ? { ...b, title: e.target.value } : b,
                                          ),
                                        }))
                                      }
                                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold text-stone-600 mb-1">
                                      Desconto (%) — opcional
                                    </label>
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={ben.discountPercentage ?? ''}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        const val = raw === '' ? null : Math.min(100, Math.max(0, Number(raw)));
                                        updateAnalysisWithSummary((prev) => ({
                                          ...prev,
                                          benefits: prev.benefits.map((b) =>
                                            b.key === ben.key ? { ...b, discountPercentage: val } : b,
                                          ),
                                        }));
                                      }}
                                      placeholder="Ex: 15"
                                      className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-stone-600 mb-1">
                                    Descrição / Regras
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={ben.description}
                                    onChange={(e) =>
                                      updateAnalysisWithSummary((prev) => ({
                                        ...prev,
                                        benefits: prev.benefits.map((b) =>
                                          b.key === ben.key ? { ...b, description: e.target.value } : b,
                                        ),
                                      }))
                                    }
                                    className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                                  />
                                </div>
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <input
                                    type="url"
                                    value={ben.externalUrl ?? ''}
                                    onChange={(e) =>
                                      updateAnalysisWithSummary((prev) => ({
                                        ...prev,
                                        benefits: prev.benefits.map((b) =>
                                          b.key === ben.key ? { ...b, externalUrl: e.target.value } : b,
                                        ),
                                      }))
                                    }
                                    placeholder="Link externo do benefício (opcional)"
                                    className="flex-1 min-w-[200px] rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                                  />
                                  <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(ben.publishImmediately)}
                                      onChange={(e) =>
                                        updateAnalysisWithSummary((prev) => ({
                                          ...prev,
                                          benefits: prev.benefits.map((b) =>
                                            b.key === ben.key ? { ...b, publishImmediately: e.target.checked } : b,
                                          ),
                                        }))
                                      }
                                    />
                                    <span>Publicar imediatamente</span>
                                  </label>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Aviso caso Excel esteja desativado por feature flag */}
                        {key === 'data' && !excelEnabled && (
                          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                            Importação via planilha cadastral desativada por configuração (`ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false`). Mídias, serviços e benefícios continuam habilitados.
                          </div>
                        )}

                        {/* Prévia da planilha cadastral (IMP-5) */}
                        {key === 'data' && excelEnabled && spreadsheetPreview && (
                          <div className="mb-4 rounded-xl border border-stone-200 bg-stone-50/70 p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#4B161B]">
                                Campos cadastrais identificados ({spreadsheetPreview.fields.filter((f) => f.selected).length}/
                                {spreadsheetPreview.fields.length})
                              </span>
                              {spreadsheetPreview.ignoredProtectedColumns.length > 0 && (
                                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                                  Colunas protegidas ignoradas: {spreadsheetPreview.ignoredProtectedColumns.join(', ')}
                                </span>
                              )}
                            </div>
                            {!spreadsheetPreview.success && (
                              <p className="text-xs text-rose-700">{spreadsheetPreview.error}</p>
                            )}
                            {spreadsheetPreview.success && spreadsheetPreview.fields.length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {spreadsheetPreview.fields.map((f) => (
                                  <label
                                    key={f.field}
                                    className="flex items-start gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      checked={f.selected}
                                      onChange={() =>
                                        setSpreadsheetPreview((prev) =>
                                          prev
                                            ? {
                                                ...prev,
                                                fields: prev.fields.map((item) =>
                                                  item.field === f.field
                                                    ? { ...item, selected: !item.selected }
                                                    : item,
                                                ),
                                              }
                                            : prev,
                                        )
                                      }
                                      className="mt-0.5"
                                    />
                                    <span className="min-w-0">
                                      <strong className="block text-stone-800">{f.label}</strong>
                                      <span className="block truncate text-stone-600">{f.value}</span>
                                    </span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Grade padrão de arquivos (Logo, Capa, Galeria, Certificações, Vídeos, Dados, Não classificados, Incompatíveis) */}
                        {key !== 'services' && key !== 'benefits' && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {catItems.map((item, idx) => {
                              const isRadioCat = key === 'logo' || key === 'cover';
                              return (
                                <div
                                  key={item.id}
                                  className={`rounded-xl border p-3 space-y-2 ${
                                    item.selected
                                      ? 'border-[#4B161B] bg-[#FAF7F2]'
                                      : 'border-stone-200 bg-white'
                                  }`}
                                >
                                  {item.previewUrl ? (
                                    <div
                                      className={`relative h-28 rounded-lg overflow-hidden flex items-center justify-center p-2 ${
                                        key === 'logo'
                                          ? logoBgMode === 'dark'
                                            ? 'bg-[#301015]'
                                            : logoBgMode === 'light'
                                              ? 'bg-white border border-stone-200'
                                              : 'bg-[repeating-conic-gradient(#e7e5e4_0%_25%,#ffffff_0%_50%)] [background-size:16px_16px]'
                                          : 'bg-stone-100'
                                      }`}
                                    >
                                      <img
                                        src={item.previewUrl}
                                        alt={item.name}
                                        className="max-h-full max-w-full object-contain"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setZoomPreview({ url: item.previewUrl!, name: item.name })}
                                        aria-label={`Ampliar ${item.name}`}
                                        className="absolute bottom-1.5 right-1.5 rounded-lg bg-stone-900/75 p-1 text-white hover:bg-stone-900 cursor-pointer"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="h-16 rounded-lg bg-stone-100 flex items-center justify-center text-stone-500">
                                      {key === 'data' ? (
                                        <FileSpreadsheet className="w-6 h-6" />
                                      ) : key === 'incompatible' ? (
                                        <ShieldAlert className="w-6 h-6 text-rose-600" />
                                      ) : (
                                        <FileText className="w-6 h-6" />
                                      )}
                                    </div>
                                  )}

                                  <div className="space-y-1">
                                    <p className="text-xs font-bold text-stone-900 truncate" title={item.relativePath}>
                                      {item.name}
                                    </p>
                                    <p className="text-[11px] text-stone-500">
                                      {item.dimensions
                                        ? `${item.dimensions.width}×${item.dimensions.height} (${item.dimensions.aspectRatio}) · `
                                        : ''}
                                      {item.extension ? `.${item.extension}` : 'sem ext.'} · {formatImportBytes(item.sizeBytes)}
                                    </p>
                                    {item.extractedUrls && item.extractedUrls.length > 0 && (
                                      <p className="text-[11px] font-mono text-emerald-800 truncate">
                                        {item.extractedUrls[0]}
                                      </p>
                                    )}
                                    {item.validationMessages.map((msg) => (
                                      <p
                                        key={msg}
                                        className={`text-[11px] leading-snug ${
                                          item.validationStatus === 'incompatible'
                                            ? 'text-rose-700 font-semibold'
                                            : 'text-amber-800'
                                        }`}
                                      >
                                        {msg}
                                      </p>
                                    ))}
                                  </div>

                                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-stone-100">
                                    {key === 'unclassified' ? (
                                      <select
                                        aria-label={`Reclassificar ${item.name}`}
                                        defaultValue=""
                                        onChange={(e) => {
                                          const val = e.target.value as ImportCategory | 'ignore';
                                          if (val) reclassifyItem(item.id, val);
                                        }}
                                        className="w-full rounded-lg border border-stone-300 bg-white px-2 py-1 text-[11px] font-semibold"
                                      >
                                        <option value="">Classificar para...</option>
                                        <option value="gallery">Galeria</option>
                                        <option value="logo">Logomarca</option>
                                        <option value="cover">Capa</option>
                                        <option value="certifications">Certificações</option>
                                        <option value="ignore">Ignorar</option>
                                      </select>
                                    ) : key !== 'incompatible' && key !== 'data' ? (
                                      <>
                                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4B161B] cursor-pointer">
                                          <input
                                            type={isRadioCat ? 'radio' : 'checkbox'}
                                            name={isRadioCat ? `single-${key}` : undefined}
                                            checked={item.selected}
                                            onChange={() =>
                                              isRadioCat
                                                ? selectSingleInCategory(key, item.id)
                                                : toggleItemSelected(item.id)
                                            }
                                          />
                                          <span>{item.selected ? 'Selecionado' : 'Selecionar'}</span>
                                        </label>

                                        {key === 'gallery' && (
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              disabled={idx === 0}
                                              onClick={() => moveGalleryItem(item.id, -1)}
                                              aria-label={`Mover ${item.name} para cima`}
                                              className="p-1 rounded border border-stone-200 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
                                            >
                                              <ArrowUp className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={idx === catItems.length - 1}
                                              onClick={() => moveGalleryItem(item.id, 1)}
                                              aria-label={`Mover ${item.name} para baixo`}
                                              className="p-1 rounded border border-stone-200 hover:bg-stone-100 disabled:opacity-40 cursor-pointer"
                                            >
                                              <ArrowDown className="w-3 h-3" />
                                            </button>
                                          </div>
                                        )}
                                      </>
                                    ) : (
                                      <span className="text-[11px] text-stone-400">Somente leitura</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}

          {!analyzing && analysis && preparedPlan && step === 'summary' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-[#C9A227]/40 bg-white p-5 space-y-3">
                <h3 className="font-serif text-base font-bold text-[#4B161B]">
                  Resumo da importação preparada
                </h3>
                <p className="text-xs text-stone-600">
                  Revise os itens selecionados antes de confirmar. Cada item será validado novamente no servidor antes da gravação.
                  {(executableServices.length > 0 || executableBenefits.length > 0) && (
                    <> Incluindo <strong>{executableServices.length}</strong> serviço(s) e <strong>{executableBenefits.length}</strong> benefício(s).</>
                  )}
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-xl bg-stone-50 p-3 border border-stone-200">
                    <span className="text-stone-500 block">Encontrados</span>
                    <strong className="text-base text-[#4B161B]">{preparedPlan.summary.totalFilesFound}</strong>
                  </div>
                  <div className="rounded-xl bg-stone-50 p-3 border border-stone-200">
                    <span className="text-stone-500 block">Selecionados</span>
                    <strong className="text-base text-emerald-700">{preparedPlan.items.length}</strong>
                  </div>
                  <div className="rounded-xl bg-stone-50 p-3 border border-stone-200">
                    <span className="text-stone-500 block">Duplicidades</span>
                    <strong className="text-base text-amber-700">{preparedPlan.summary.duplicatesCount}</strong>
                  </div>
                  <div className="rounded-xl bg-stone-50 p-3 border border-stone-200">
                    <span className="text-stone-500 block">Incompatíveis</span>
                    <strong className="text-base text-rose-700">{preparedPlan.summary.incompatibleCount}</strong>
                  </div>
                </div>
              </div>

              {/* Tabela de cotas */}
              <div className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-stone-600">
                  Conferência preliminar de cotas {existingContext?.planCode ? `(Plano ${existingContext.planCode})` : ''}
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-stone-200 text-stone-500">
                        <th className="py-2 pr-3">Categoria</th>
                        <th className="py-2 pr-3">Limite</th>
                        <th className="py-2 pr-3">Cadastrado</th>
                        <th className="py-2 pr-3">Disponível</th>
                        <th className="py-2 pr-3">Selecionado</th>
                        <th className="py-2">Excedente</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {analysis.quotas.map((q) => (
                        <tr key={q.category}>
                          <td className="py-2 pr-3 font-semibold text-stone-900">{q.label}</td>
                          <td className="py-2 pr-3">{q.limit ?? 'Validado no servidor'}</td>
                          <td className="py-2 pr-3">{q.existingCount}</td>
                          <td className="py-2 pr-3">{q.availableCount ?? 'N/D'}</td>
                          <td className="py-2 pr-3 font-bold">{q.selectedCount}</td>
                          <td className={`py-2 font-bold ${q.exceededBy > 0 || !q.allowedInPlan ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {!q.allowedInPlan ? 'Restrito no plano' : q.exceededBy > 0 ? `+${q.exceededBy}` : 'OK'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Confirmações explícitas de substituição */}
              {(existingContext?.hasLogo && executableMediaItems.some((i) => i.category === 'logo')) ||
              (existingContext?.hasCover && executableMediaItems.some((i) => i.category === 'cover')) ? (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2 text-xs text-amber-950">
                  <p className="font-bold">Confirmação explícita de substituição:</p>
                  {existingContext?.hasLogo && executableMediaItems.some((i) => i.category === 'logo') && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmReplaceLogo}
                        onChange={(e) => setConfirmReplaceLogo(e.target.checked)}
                      />
                      <span>Autorizo substituir a logomarca atual da empresa pela nova logomarca selecionada.</span>
                    </label>
                  )}
                  {existingContext?.hasCover && executableMediaItems.some((i) => i.category === 'cover') && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={confirmReplaceCover}
                        onChange={(e) => setConfirmReplaceCover(e.target.checked)}
                      />
                      <span>Autorizo substituir a capa atual da empresa pela nova capa selecionada.</span>
                    </label>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {step === 'executing' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[#C9A227]/40 bg-white p-5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Loader2 className="w-5 h-5 animate-spin text-[#4B161B]" />
                  <div>
                    <p className="font-serif text-sm font-bold text-[#4B161B]">
                      Processando importação de mídias...
                    </p>
                    <p className="text-xs text-stone-600">
                      {execItems.filter((i) => i.status === 'completed' || i.status === 'skipped' || i.status === 'failed').length} de {execItems.length} operação(ões) processada(s)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => execAbortRef.current?.abort()}
                  className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-bold text-rose-800 cursor-pointer"
                >
                  Cancelar restantes
                </button>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-white divide-y divide-stone-100">
                {execItems.map((it) => (
                  <div key={it.localId} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-bold text-stone-900 truncate">{it.name}</p>
                      <p className="text-[11px] text-stone-500">{it.message || it.category}</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-bold text-stone-700">
                      {it.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 'result' && execSummary && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-5 space-y-2">
                <h3 className="font-serif text-base font-bold text-emerald-950">
                  Importação concluída
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  <div><strong>{execSummary.importedCount}</strong> importado(s)</div>
                  <div><strong>{execSummary.skippedCount}</strong> ignorado(s)</div>
                  <div><strong>{execSummary.duplicatesCount}</strong> duplicado(s)</div>
                  <div><strong>{execSummary.failedCount}</strong> falha(s)</div>
                  <div><strong>{execSummary.cancelledCount}</strong> cancelado(s)</div>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-white divide-y divide-stone-100 max-h-64 overflow-y-auto">
                {execItems.map((it) => (
                  <div key={it.localId} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-900 truncate">{it.name}</p>
                      <p className="text-[11px] text-stone-500">{it.message}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        it.status === 'completed'
                          ? 'bg-emerald-100 text-emerald-800'
                          : it.status === 'failed' || it.status === 'indeterminate'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-stone-100 text-stone-700'
                      }`}
                    >
                      {it.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="border-t border-stone-200 bg-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-stone-500">
            Modo complementar · Validação definitiva no servidor.
          </span>

          <div className="flex items-center gap-2.5">
            {step === 'summary' && (
              <>
                <button
                  type="button"
                  onClick={() => setStep('review')}
                  className="rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Voltar à revisão
                </button>
                <button
                  type="button"
                  disabled={
                    executableMediaItems.length === 0 &&
                    executableServices.length === 0 &&
                    executableBenefits.length === 0 &&
                    Object.keys(executableDetailsFields).length === 0
                  }
                  onClick={() => void runImportExecution(executableMediaItems)}
                  className="rounded-xl bg-[#4B161B] hover:bg-[#301015] px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  Confirmar importação
                </button>
              </>
            )}
            {step === 'result' && execSummary && execSummary.failedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  const failedIds = new Set(execItems.filter((i) => i.status === 'failed').map((i) => i.localId));
                  const retryMedia = (analysis?.items || []).filter((i) => failedIds.has(i.id));
                  const retryServices = (analysis?.services || []).filter((s) =>
                    failedIds.has(`service:${s.key}`),
                  );
                  const retryBenefits = (analysis?.benefits || []).filter((b) =>
                    failedIds.has(`benefit:${b.key}`),
                  );
                  void runImportExecution(retryMedia, retryServices, retryBenefits);
                }}
                className="rounded-xl border border-[#4B161B] bg-white px-3.5 py-2 text-xs font-bold text-[#4B161B] hover:bg-stone-50 cursor-pointer"
              >
                Repetir falhas
              </button>
            )}
            {analysis && step !== 'executing' && (
              <button
                type="button"
                onClick={handleResetSelection}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Selecionar outra pasta</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-stone-100 hover:bg-stone-200 px-4 py-2 text-xs font-bold text-stone-800 transition-colors cursor-pointer"
            >
              {step === 'result' ? 'Voltar ao Prontuário 360' : 'Cancelar'}
            </button>
          </div>
        </div>
      </div>

      {/* Modal simples de ampliação de imagem */}
      {zoomPreview && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/80 p-6"
          onClick={() => setZoomPreview(null)}
        >
          <div className="relative max-w-3xl max-h-[85vh] bg-white rounded-2xl p-4" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomPreview(null)}
              aria-label="Fechar ampliação"
              className="absolute top-3 right-3 rounded-full bg-stone-900 text-white p-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={zoomPreview.url} alt={zoomPreview.name} className="max-h-[75vh] max-w-full object-contain mx-auto" />
            <p className="text-center text-xs font-semibold text-stone-700 mt-2">{zoomPreview.name}</p>
          </div>
        </div>
      )}
    </div>
  );
}
