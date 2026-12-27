'use client';

import React, { useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, History, Upload } from 'lucide-react';
import {
  COMMERCIAL_IMPORT_FIELDS,
  generateImportTemplateCsv,
  type CommercialImportFieldKey,
} from '@/lib/commercial/commercial-import-domain';
import {
  commitCommercialImportAction,
  listCommercialImportBatchesAction,
  previewCommercialImportAction,
  type CommercialImportPreviewResult,
} from '@/lib/commercial/commercial-import-service';

interface Props {
  initialBatches: Array<Record<string, unknown>>;
}

export function CommercialImportClient({ initialBatches }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [sheetName, setSheetName] = useState('');
  const [defaultCountry, setDefaultCountry] = useState('BR');
  const [defaultState, setDefaultState] = useState('BA');
  const [defaultCity, setDefaultCity] = useState('');
  const [sourceOrigin, setSourceOrigin] = useState('planilha_comercial');

  const [preview, setPreview] = useState<CommercialImportPreviewResult | null>(null);
  const [mapping, setMapping] = useState<Partial<Record<CommercialImportFieldKey, string>>>({});
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [idempotencyKey, setIdempotencyKey] = useState('');

  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [batches, setBatches] = useState<Array<Record<string, unknown>>>(initialBatches);

  function handleDownloadTemplate() {
    const csv = generateImportTemplateCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modelo-importacao-comercial.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function runPreview(overrideSheet?: string, overrideMapping?: Partial<Record<CommercialImportFieldKey, string>>) {
    if (!file) return;
    setFeedback(null);
    setLoading(true);
    try {
      const fd = new FormData();
      fd.set('file', file);
      if (overrideSheet ?? sheetName) fd.set('sheetName', overrideSheet ?? sheetName);
      if (overrideMapping) fd.set('mappingJson', JSON.stringify(overrideMapping));
      fd.set('defaultCountry', defaultCountry);
      fd.set('defaultState', defaultState);
      fd.set('defaultCity', defaultCity);
      fd.set('sourceOrigin', sourceOrigin);

      const res = await previewCommercialImportAction(fd);
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', text: res.error || 'Falha ao gerar prévia.' });
        return;
      }

      setPreview(res.data);
      setSheetName(res.data.activeSheet);
      setMapping(res.data.mapping);
      setSelectedRows(new Set(res.data.rows.filter((r) => r.selectedByDefault).map((r) => r.rowNumber)));
      setIdempotencyKey(`${res.data.fileChecksumSha256.slice(0, 16)}-${res.data.activeSheet}-${Date.now()}`);
    } finally {
      setLoading(false);
    }
  }

  async function handleCommit() {
    if (!file || !preview) return;
    setFeedback(null);
    setCommitting(true);
    try {
      const fd = new FormData();
      fd.set('file', file);
      fd.set('sheetName', preview.activeSheet);
      fd.set('mappingJson', JSON.stringify(mapping));
      fd.set('selectedRowNumbersJson', JSON.stringify(Array.from(selectedRows)));
      fd.set('idempotencyKey', idempotencyKey);
      fd.set('defaultCountry', defaultCountry);
      fd.set('defaultState', defaultState);
      fd.set('defaultCity', defaultCity);
      fd.set('sourceOrigin', sourceOrigin);

      const res = await commitCommercialImportAction(fd);
      if (!res.success || !res.summary) {
        setFeedback({ type: 'error', text: res.error || 'Erro ao confirmar importação.' });
        return;
      }

      setFeedback({
        type: 'success',
        text: `Lote concluído: ${res.summary.imported} importado(s), ${res.summary.associated} associado(s), ${res.summary.duplicates} duplicidade(s), ${res.summary.pendingReview} para revisão, ${res.summary.errors} erro(s).`,
      });
      setPreview(null);
      const updated = await listCommercialImportBatchesAction();
      if (updated.success && updated.data) setBatches(updated.data);
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#5B1422]">Importação Comercial Inteligente</h1>
          <p className="text-xs text-stone-600">
            Importe relações de potenciais anunciantes (XLSX ou CSV) com prévia, deduplicação conservadora e trilha por lote.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="inline-flex items-center gap-2 rounded-xl border border-[#C69B3A]/60 bg-[#FAF3E0] px-4 py-2 text-xs font-semibold text-[#6E4D10] hover:bg-[#F3E5C2]"
        >
          <Download className="h-4 w-4" />
          Baixar planilha modelo (CSV)
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* UPLOAD E CONTEXTO PADRÃO */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#5B1422]">
          <FileSpreadsheet className="h-4 w-4 text-[#C69B3A]" />
          1. Selecionar arquivo e contexto padrão
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="sm:col-span-4">
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                setFile(e.target.files?.[0] || null);
                setPreview(null);
              }}
              className="block w-full text-xs text-stone-600 file:mr-3 file:rounded-xl file:border-0 file:bg-[#5B1422] file:px-4 py-2 file:text-xs file:font-semibold file:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-600">País padrão (ISO)</label>
            <input
              type="text"
              value={defaultCountry}
              onChange={(e) => setDefaultCountry(e.target.value.toUpperCase().slice(0, 2))}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-600">Estado / Divisão padrão</label>
            <input
              type="text"
              value={defaultState}
              onChange={(e) => setDefaultState(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-600">Cidade padrão</label>
            <input
              type="text"
              value={defaultCity}
              onChange={(e) => setDefaultCity(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-stone-600">Origem da relação</label>
            <input
              type="text"
              value={sourceOrigin}
              onChange={(e) => setSourceOrigin(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={!file || loading}
          onClick={() => runPreview()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#5B1422] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#470E1A] disabled:opacity-50"
        >
          <Upload className="h-4 w-4" />
          {loading ? 'Analisando planilha...' : 'Gerar pré-visualização (sem gravar)'}
        </button>
      </section>

      {/* PRÉVIA, MAPEAMENTO E CONFIRMAÇÃO */}
      {preview && (
        <section className="rounded-2xl border border-[#C69B3A]/50 bg-white p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#5B1422]">
                2. Pré-visualização e Revisão — {preview.fileName}
              </h2>
              <p className="text-xs text-stone-500">
                Novos: <strong>{preview.counts.new}</strong> • Associados: <strong>{preview.counts.associated_existing}</strong> •
                Duplicados: <strong>{preview.counts.duplicate_strong}</strong> • Revisão manual:{' '}
                <strong>{preview.counts.pending_review}</strong> • Erros: <strong>{preview.counts.error}</strong>
              </p>
            </div>
            {preview.sheetNames.length > 1 && (
              <select
                value={preview.activeSheet}
                onChange={(e) => runPreview(e.target.value, mapping)}
                className="rounded-xl border border-stone-300 px-3 py-1.5 text-xs"
              >
                {preview.sheetNames.map((s) => (
                  <option key={s} value={s}>
                    Aba: {s}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 rounded-xl bg-stone-50 p-3 sm:grid-cols-3">
            {COMMERCIAL_IMPORT_FIELDS.slice(0, 9).map((field) => (
              <div key={field.key}>
                <label className="block text-[10px] font-semibold text-stone-600">{field.label}</label>
                <select
                  value={mapping[field.key] || ''}
                  onChange={(e) => {
                    const next = { ...mapping, [field.key]: e.target.value || undefined };
                    setMapping(next);
                  }}
                  className="mt-0.5 w-full rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="">Não mapeado</option>
                  {preview.headers.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-stone-200">
            <table className="min-w-full divide-y divide-stone-200 text-left text-xs">
              <thead className="bg-stone-50 text-[11px] uppercase text-stone-600">
                <tr>
                  <th className="px-3 py-2">Sel.</th>
                  <th className="px-3 py-2">Linha</th>
                  <th className="px-3 py-2">Empresa</th>
                  <th className="px-3 py-2">Doc. Fiscal</th>
                  <th className="px-3 py-2">Cidade/UF</th>
                  <th className="px-3 py-2">Classificação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {preview.rows.slice(0, 100).map((row) => (
                  <tr key={row.rowNumber}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={selectedRows.has(row.rowNumber)}
                        disabled={row.decision === 'error'}
                        onChange={(e) => {
                          const next = new Set(selectedRows);
                          if (e.target.checked) next.add(row.rowNumber);
                          else next.delete(row.rowNumber);
                          setSelectedRows(next);
                        }}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono">{row.rowNumber}</td>
                    <td className="px-3 py-2 font-semibold">{row.normalized.companyName || '—'}</td>
                    <td className="px-3 py-2 font-mono">{row.normalized.taxIdRaw || '—'}</td>
                    <td className="px-3 py-2">
                      {[row.normalized.city, row.normalized.adminDivision].filter(Boolean).join('/') || '—'}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold">
                        {row.decision}
                      </span>
                      {row.reason && <div className="text-[10px] text-stone-500">{row.reason}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            disabled={committing || selectedRows.size === 0}
            onClick={handleCommit}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {committing ? 'Gravando lote...' : `Confirmar importação (${selectedRows.size} linha(s) selecionadas)`}
          </button>
        </section>
      )}

      {/* HISTÓRICO DE LOTES */}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-bold text-[#5B1422]">
          <History className="h-4 w-4 text-[#C69B3A]" />
          Histórico de lotes importados
        </h2>
        {batches.length === 0 ? (
          <p className="text-xs text-stone-500">Nenhum lote importado ainda.</p>
        ) : (
          <div className="divide-y divide-stone-100 text-xs">
            {batches.map((b) => (
              <div key={String(b.id)} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="font-semibold text-stone-900">{String(b.file_name)}</p>
                  <p className="text-[11px] text-stone-500">
                    Total: {String(b.total_rows)} • Importados: {String(b.imported_count)} • Revisão:{' '}
                    {String(b.pending_review_count)} • Erros: {String(b.error_count)}
                  </p>
                </div>
                <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-semibold">
                  {String(b.status)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

