'use client';

import React, { useState, useTransition } from 'react';
import QRCode from 'qrcode';
import {
  Building2,
  Check,
  Compass,
  Copy,
  Filter,
  History,
  Image as ImageIcon,
  MapPin,
  QrCode,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import {
  createExpansionMediaSignedUploadAction,
  saveExpansionEditorialMediaAction,
  updateExpansionLeadStageAction,
  upsertExpansionLodgeAction,
} from '@/app/actions/expansion-admin';
import type {
  ExpansionAdminOverview,
  ExpansionLodgeRecord,
} from '@/lib/expansion/admin-expansion-service';
import type { ExpansionPipelineStage } from '@/lib/expansion/expansion-leads-service';

interface ExpansionAdminClientProps {
  initialOverview: ExpansionAdminOverview;
  publicBaseUrl: string;
}

type AdminTab = 'pipeline' | 'lodges' | 'regions' | 'media' | 'audit';

const STAGE_LABELS: Record<ExpansionPipelineStage, string> = {
  new: 'Novo',
  screening: 'Triagem',
  qualified: 'Qualificado',
  contacted: 'Contactado',
  approved: 'Aprovado',
  archived: 'Arquivado',
};

const INTEREST_LABELS: Record<string, string> = {
  manager: 'Gestor Regional',
  presentation: 'Apresentação em Loja',
  advertiser: 'Anunciante',
  partnership: 'Parceria',
  info: 'Informações',
};

const LODGE_STATUS_LABELS: Record<ExpansionLodgeRecord['contact_status'], string> = {
  identified: 'Identificada',
  contacted: 'Contactada',
  presentation_scheduled: 'Apresentação Agendada',
  presented: 'Apresentada',
  partner: 'Parceira',
  declined: 'Recusada',
};

function buildTrackingUrlClient(base: string, code: string) {
  const cleanBase = base.replace(/\/+$/, '');
  return `${cleanBase}/expansao?loja=${encodeURIComponent(code)}&utm_source=loja&utm_medium=qrcode&utm_campaign=expansao_bahia`;
}

export function ExpansionAdminClient({
  initialOverview,
  publicBaseUrl,
}: ExpansionAdminClientProps) {
  const [overview, setOverview] = useState(initialOverview);
  const [tab, setTab] = useState<AdminTab>('pipeline');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [interestFilter, setInterestFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [qrPreview, setQrPreview] = useState<{ code: string; url: string; dataUrl: string } | null>(
    null,
  );

  // Form nova Loja
  const [lodgeName, setLodgeName] = useState('');
  const [lodgePotency, setLodgePotency] = useState('');
  const [lodgeCity, setLodgeCity] = useState('');
  const [lodgeStatus, setLodgeStatus] =
    useState<ExpansionLodgeRecord['contact_status']>('identified');

  // Mídia e Mapa editorial (expansao-bahia)
  const bahiaRegion = overview.regions.find((r) => r.slug === 'expansao-bahia') ?? overview.regions[0];
  const initialEditorial = (bahiaRegion?.editorial_config || {}) as Record<string, unknown>;
  const [heroVideoUrl, setHeroVideoUrl] = useState(
    typeof initialEditorial.heroVideoUrl === 'string' ? initialEditorial.heroVideoUrl : '',
  );
  const [conceptualMapImageUrl, setConceptualMapImageUrl] = useState(
    typeof initialEditorial.conceptualMapImageUrl === 'string' ? initialEditorial.conceptualMapImageUrl : '',
  );
  const [officialPdfUrl, setOfficialPdfUrl] = useState(
    typeof initialEditorial.officialPdfUrl === 'string' ? initialEditorial.officialPdfUrl : '',
  );
  const [uploadingKind, setUploadingKind] = useState<'video' | 'map' | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const uploadMediaDirect = async (kind: 'video' | 'map', file: File | null | undefined) => {
    if (!file) return;
    const isVideoFile = file.type.startsWith('video/');
    const maxBytes = kind === 'video' || isVideoFile ? 50 * 1024 * 1024 : 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      setFeedback(
        kind === 'video' || isVideoFile
          ? 'O vídeo excede 50 MB. Recomenda-se comprimir para MP4 (H.264, 720p) antes do envio.'
          : 'A imagem do mapa deve ter no máximo 5 MB.',
      );
      return;
    }

    setFeedback(null);
    setUploadingKind(kind);
    setUploadProgress(0);
    try {
      const { signedUrl, publicUrl } = await createExpansionMediaSignedUploadAction({
        kind,
        contentType: file.type,
        regionSlug: 'expansao-bahia',
      });

      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', signedUrl, true);
        xhr.setRequestHeader('Content-Type', file.type);
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Falha no upload (HTTP ${xhr.status}).`));
        };
        xhr.onerror = () => reject(new Error('Erro de rede ao enviar arquivo para o Storage.'));
        xhr.send(file);
      });

      const nextVideo = kind === 'video' ? publicUrl : heroVideoUrl;
      const nextMap = kind === 'map' ? publicUrl : conceptualMapImageUrl;
      if (kind === 'video') setHeroVideoUrl(publicUrl);
      else setConceptualMapImageUrl(publicUrl);

      await saveExpansionEditorialMediaAction({
        regionSlug: 'expansao-bahia',
        heroVideoUrl: nextVideo || null,
        conceptualMapImageUrl: nextMap || null,
        officialPdfUrl: officialPdfUrl || null,
      });

      setFeedback(
        kind === 'video'
          ? 'Vídeo do lançamento enviado e publicado em /expansao.'
          : 'Mapa conceitual enviado e publicado em /expansao.',
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao enviar mídia.');
    } finally {
      setUploadingKind(null);
      setUploadProgress(0);
    }
  };

  const handleSaveEditorialMedia = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      try {
        await saveExpansionEditorialMediaAction({
          regionSlug: 'expansao-bahia',
          heroVideoUrl: heroVideoUrl || null,
          conceptualMapImageUrl: conceptualMapImageUrl || null,
          officialPdfUrl: officialPdfUrl || null,
        });
        setFeedback('Configurações de mídia e mapa salvas e aplicadas em /expansao.');
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'Erro ao salvar configurações.');
      }
    });
  };

  const filteredLeads = overview.leads.filter((l) => {
    if (stageFilter !== 'all' && l.pipeline_stage !== stageFilter) return false;
    if (interestFilter !== 'all' && l.interest_type !== interestFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${l.full_name} ${l.city} ${l.lodge_name || ''} ${l.company_name || ''} ${l.source_lodge_code || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleStageChange = (leadId: string, nextStage: ExpansionPipelineStage) => {
    setFeedback(null);
    startTransition(async () => {
      try {
        await updateExpansionLeadStageAction(leadId, nextStage);
        setOverview((prev) => ({
          ...prev,
          leads: prev.leads.map((l) =>
            l.id === leadId ? { ...l, pipeline_stage: nextStage } : l,
          ),
        }));
        setFeedback('Estágio do interessado atualizado com registro em auditoria.');
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'Erro ao atualizar estágio.');
      }
    });
  };

  const handleSaveLodge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lodgeName.trim() || !lodgeCity.trim()) return;
    setFeedback(null);
    startTransition(async () => {
      try {
        const saved = await upsertExpansionLodgeAction({
          lodgeName,
          potency: lodgePotency,
          city: lodgeCity,
          state: 'BA',
          contactStatus: lodgeStatus,
        });
        setOverview((prev) => ({
          ...prev,
          lodges: [saved, ...prev.lodges.filter((x) => x.id !== saved.id)],
        }));
        setLodgeName('');
        setLodgePotency('');
        setLodgeCity('');
        setFeedback(`Loja "${saved.lodge_name}" salva com código ${saved.tracking_code}.`);
      } catch (err) {
        setFeedback(err instanceof Error ? err.message : 'Erro ao salvar Loja.');
      }
    });
  };

  const handleGenerateQr = async (trackingCode: string) => {
    const url = buildTrackingUrlClient(publicBaseUrl, trackingCode);
    const dataUrl = await QRCode.toDataURL(url, { width: 280, margin: 2 });
    setQrPreview({ code: trackingCode, url, dataUrl });
  };

  const handleCopyUrl = async (trackingCode: string) => {
    const url = buildTrackingUrlClient(publicBaseUrl, trackingCode);
    await navigator.clipboard.writeText(url);
    setCopiedCode(trackingCode);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#96751E]">
            Administração · Expansão Regional
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#4B161B]">
            Painel da Expansão Bahia
          </h1>
          <p className="text-xs text-stone-500 mt-1">
            Tenant isolado: <code className="font-mono">{overview.tenantId}</code>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(
            [
              ['pipeline', 'Interessados & Pipeline', Users],
              ['lodges', 'Lojas & QR Codes', QrCode],
              ['regions', 'Regiões & Cidades', MapPin],
              ['media', 'Mídia & Mapa', Video],
              ['audit', 'Auditoria', History],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-[#4B161B] text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-[#C9A227]/40 bg-[#F8F5EF] px-4 py-3 text-xs font-semibold text-[#4B161B]"
        >
          {feedback}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Total de interessados', value: overview.kpis.totalLeads },
          { label: 'Gestores regionais', value: overview.kpis.managers },
          { label: 'Apresentações em Loja', value: overview.kpis.presentations },
          { label: 'Empresas / Anunciantes', value: overview.kpis.advertisers },
          { label: 'Lojas mapeadas', value: overview.kpis.lodgesCount },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              {kpi.label}
            </p>
            <p className="mt-1 font-serif text-2xl font-bold text-[#4B161B]">{kpi.value}</p>
          </div>
        ))}
      </div>

      {tab === 'pipeline' && (
        <section className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center bg-white p-4 rounded-2xl border border-stone-200">
            <div className="flex items-center gap-2 text-xs font-bold text-stone-600">
              <Filter className="w-4 h-4 text-[#96751E]" />
              <span>Filtros:</span>
            </div>
            <select
              aria-label="Filtrar por estágio"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
            >
              <option value="all">Todos os estágios</option>
              {Object.entries(STAGE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por modalidade"
              value={interestFilter}
              onChange={(e) => setInterestFilter(e.target.value)}
              className="rounded-xl border border-stone-300 px-3 py-2 text-xs"
            >
              <option value="all">Todas as modalidades</option>
              {Object.entries(INTEREST_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, cidade, Loja ou código..."
              className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-xs"
            />
          </div>

          {filteredLeads.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
              Nenhum registro de interesse encontrado para os filtros atuais.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredLeads.map((lead) => (
                <div
                  key={lead.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-serif font-bold text-[#4B161B]">{lead.full_name}</span>
                      <span className="rounded-full bg-[#F8F5EF] border border-[#C9A227]/40 px-2.5 py-0.5 text-[11px] font-bold text-[#96751E]">
                        {INTEREST_LABELS[lead.interest_type] || lead.interest_type}
                      </span>
                      {lead.source_lodge_code && (
                        <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-[11px] font-mono text-stone-700">
                          origem: {lead.source_lodge_code}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-600">
                      {lead.city} — {lead.state} · {lead.email} · {lead.whatsapp}
                    </p>
                    {(lead.lodge_name || lead.target_region || lead.company_name) && (
                      <p className="text-xs text-stone-500">
                        {lead.lodge_name ? `Loja: ${lead.lodge_name} · ` : ''}
                        {lead.target_region ? `Região: ${lead.target_region} · ` : ''}
                        {lead.company_name ? `Empresa: ${lead.company_name}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Estágio de ${lead.full_name}`}
                      disabled={isPending}
                      value={lead.pipeline_stage}
                      onChange={(e) =>
                        handleStageChange(lead.id, e.target.value as ExpansionPipelineStage)
                      }
                      className="rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs font-semibold text-[#4B161B]"
                    >
                      {Object.entries(STAGE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'lodges' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveLodge}
            className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 space-y-4 h-fit"
          >
            <h2 className="font-serif text-lg font-bold text-[#4B161B] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#96751E]" />
              <span>Cadastrar / Atualizar Loja</span>
            </h2>
            <div className="space-y-3">
              <input
                type="text"
                required
                placeholder="Nome da Loja (ex.: ARLS Luz e Fraternidade)"
                value={lodgeName}
                onChange={(e) => setLodgeName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Potência (ex.: GLEB, GOB-BA, COMAB)"
                value={lodgePotency}
                onChange={(e) => setLodgePotency(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Cidade (ex.: Feira de Santana)"
                value={lodgeCity}
                onChange={(e) => setLodgeCity(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              />
              <select
                value={lodgeStatus}
                onChange={(e) =>
                  setLodgeStatus(e.target.value as ExpansionLodgeRecord['contact_status'])
                }
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
              >
                {Object.entries(LODGE_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-full bg-[#4B161B] hover:bg-[#301015] py-2.5 text-xs font-bold text-white cursor-pointer"
              >
                Salvar Loja & Gerar Link Identificado
              </button>
            </div>
          </form>

          <div className="lg:col-span-7 space-y-4">
            {qrPreview && (
              <div className="rounded-2xl border border-[#C9A227] bg-[#F8F5EF] p-5 flex flex-col sm:flex-row items-center gap-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrPreview.dataUrl}
                  alt={`QR Code da Loja ${qrPreview.code}`}
                  className="w-36 h-36 rounded-xl border border-stone-300 bg-white p-2"
                />
                <div className="space-y-2 text-xs">
                  <p className="font-bold text-[#4B161B]">
                    QR Code oficial · Código: <code className="font-mono">{qrPreview.code}</code>
                  </p>
                  <p className="text-stone-600 break-all">{qrPreview.url}</p>
                  <a
                    href={qrPreview.dataUrl}
                    download={`qrcode-${qrPreview.code}.png`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#4B161B] px-4 py-2 font-bold text-white"
                  >
                    Baixar PNG para Prancha / WhatsApp
                  </a>
                </div>
              </div>
            )}

            {overview.lodges.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-xs text-stone-500">
                Nenhuma Loja cadastrada ainda. Cadastre ao lado para gerar links identificados e QR Codes.
              </div>
            ) : (
              overview.lodges.map((lodge) => (
                <div
                  key={lodge.id}
                  className="rounded-2xl border border-stone-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-serif font-bold text-[#4B161B]">{lodge.lodge_name}</p>
                    <p className="text-xs text-stone-600">
                      {lodge.city} — {lodge.state} · {lodge.potency || 'Potência não informada'} ·{' '}
                      <span className="font-semibold">
                        {LODGE_STATUS_LABELS[lodge.contact_status]}
                      </span>
                    </p>
                    <p className="text-[11px] font-mono text-stone-500 mt-1">
                      ?loja={lodge.tracking_code}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl(lodge.tracking_code)}
                      className="inline-flex items-center gap-1 rounded-xl border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                    >
                      {copiedCode === lodge.tracking_code ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedCode === lodge.tracking_code ? 'Copiado' : 'Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleGenerateQr(lodge.tracking_code)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#4B161B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#301015] cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#C9A227]" />
                      <span>QR Code</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {tab === 'regions' && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
          <h2 className="font-serif text-lg font-bold text-[#4B161B] flex items-center gap-2">
            <Compass className="w-4 h-4 text-[#96751E]" />
            <span>Regiões & Conteúdos Institucionais</span>
          </h2>
          <p className="text-xs text-stone-600">
            Configuração ativa: <strong>Conexão Maçônica — Expansão Bahia</strong> (polo inicial:
            Feira de Santana — BA). Regiões adicionais podem ser ativadas na tabela{' '}
            <code className="font-mono">expansion_regions</code> sem alteração de código.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            {(overview.regions.length > 0
              ? overview.regions
              : [
                  {
                    id: 'default-ba',
                    slug: 'expansao-bahia',
                    state_code: 'BA',
                    state_name: 'Bahia',
                    initiative_name: 'Conexão Maçônica — Expansão Bahia',
                    status: 'active',
                    target_cities: ['Feira de Santana', 'Salvador', 'Vitória da Conquista'],
                  },
                ]
            ).map((reg) => (
              <div key={reg.id} className="rounded-xl border border-stone-200 bg-[#F8F5EF] p-4">
                <p className="text-xs font-bold uppercase text-[#96751E]">{reg.state_code}</p>
                <p className="font-serif font-bold text-[#4B161B]">{reg.initiative_name}</p>
                <p className="text-xs text-stone-600 mt-1">Status: {reg.status}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {tab === 'media' && (
        <section className="space-y-6">
          <form
            onSubmit={handleSaveEditorialMedia}
            className="rounded-2xl border border-stone-200 bg-white p-6 space-y-6"
          >
            <div className="space-y-1">
              <h2 className="font-serif text-lg font-bold text-[#4B161B]">
                Vídeo do Lançamento e Mapa Conceitual (/expansao)
              </h2>
              <p className="text-xs text-stone-600">
                Os arquivos são enviados diretamente para o Supabase Storage (sem limite de 4 MB) e publicados imediatamente em <code className="font-mono">/expansao</code>.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Bloco Vídeo do Lançamento */}
              <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#4B161B]">
                    <Video className="w-4 h-4 text-[#96751E]" />
                    <h3 className="font-serif text-base font-bold">Vídeo do Lançamento</h3>
                  </div>
                  <label
                    className={`inline-flex items-center gap-1.5 rounded-xl bg-[#4B161B] hover:bg-[#301015] px-3.5 py-2 text-xs font-bold text-white cursor-pointer ${
                      uploadingKind ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 text-[#C9A227]" />
                    <span>{uploadingKind === 'video' ? `Enviando ${uploadProgress}%` : 'Enviar vídeo MP4'}</span>
                    <input
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        e.target.value = '';
                        void uploadMediaDirect('video', f);
                      }}
                    />
                  </label>
                </div>

                <div className="rounded-xl border border-[#C9A227]/35 bg-[#F8F5EF] p-3 text-[11px] text-stone-700 space-y-1">
                  <p className="font-bold text-[#4B161B]">Como otimizar antes do upload:</p>
                  <p>Use MP4 (H.264 + AAC), resolução <strong>720p</strong> (ou 1080p leve), opção <strong>Web Optimized / Fast Start</strong> ativada e meta de <strong>5 a 20 MB</strong> (máx. 50 MB).</p>
                </div>

                <label className="block text-xs font-semibold text-stone-700 space-y-1">
                  <span>URL do vídeo (preenchida no upload ou link externo MP4)</span>
                  <input
                    type="url"
                    value={heroVideoUrl}
                    onChange={(e) => setHeroVideoUrl(e.target.value)}
                    placeholder="https://.../lancamento-bahia.mp4"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                  />
                </label>

                {heroVideoUrl && (
                  <div className="space-y-2">
                    <video
                      src={heroVideoUrl}
                      controls
                      preload="metadata"
                      className="w-full aspect-video rounded-xl bg-black object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setHeroVideoUrl('')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remover vídeo (clique em Salvar para confirmar)</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Bloco Mapa Conceitual */}
              <div className="rounded-2xl border border-stone-200 bg-stone-50/70 p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#4B161B]">
                    <ImageIcon className="w-4 h-4 text-[#96751E]" />
                    <h3 className="font-serif text-base font-bold">Mapa Conceitual</h3>
                  </div>
                  <label
                    className={`inline-flex items-center gap-1.5 rounded-xl bg-[#4B161B] hover:bg-[#301015] px-3.5 py-2 text-xs font-bold text-white cursor-pointer ${
                      uploadingKind ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 text-[#C9A227]" />
                    <span>{uploadingKind === 'map' ? `Enviando ${uploadProgress}%` : 'Enviar mapa'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,video/mp4,video/webm,video/quicktime"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        e.target.value = '';
                        void uploadMediaDirect('map', f);
                      }}
                    />
                  </label>
                </div>

                <p className="text-[11px] text-stone-600">
                  Substitui o mapa vetorial padrão (IBGE Bahia) na seção de Expansão. Aceita imagem (PNG, WebP, JPG, SVG até 5 MB) ou vídeo (MP4, WebM, MOV até 50 MB).
                </p>

                <label className="block text-xs font-semibold text-stone-700 space-y-1">
                  <span>URL da imagem ou vídeo do mapa (opcional)</span>
                  <input
                    type="url"
                    value={conceptualMapImageUrl}
                    onChange={(e) => setConceptualMapImageUrl(e.target.value)}
                    placeholder="Deixe vazio para usar o mapa vetorial padrão IBGE"
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                  />
                </label>

                {conceptualMapImageUrl ? (
                  <div className="space-y-2">
                    <div className="rounded-xl bg-[#24090D] p-4 flex items-center justify-center">
                      {/\.(mp4|webm|mov)(\?|$)/i.test(conceptualMapImageUrl) ? (
                        <video
                          src={conceptualMapImageUrl}
                          controls
                          muted
                          playsInline
                          className="max-h-52 w-auto object-contain rounded-lg bg-black"
                        />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={conceptualMapImageUrl}
                          alt="Prévia do mapa conceitual"
                          className="max-h-52 w-auto object-contain rounded-lg"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setConceptualMapImageUrl('')}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Restaurar mapa vetorial padrão (clique em Salvar)</span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-stone-300 bg-white p-4 text-xs text-stone-500 text-center">
                    Usando atualmente o mapa vetorial oficial IBGE da Bahia.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2 border-t border-stone-200">
              <label className="flex-1 text-xs font-semibold text-stone-700 space-y-1">
                <span>URL do PDF oficial de apresentação (opcional)</span>
                <input
                  type="url"
                  value={officialPdfUrl}
                  onChange={(e) => setOfficialPdfUrl(e.target.value)}
                  placeholder="https://.../apresentacao-expansao.pdf"
                  className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                />
              </label>

              <button
                type="submit"
                disabled={isPending || Boolean(uploadingKind)}
                className="rounded-xl bg-[#4B161B] hover:bg-[#301015] px-5 py-2.5 text-xs font-bold text-white cursor-pointer disabled:opacity-50 shrink-0"
              >
                Salvar configurações de mídia
              </button>
            </div>
          </form>
        </section>
      )}

      {tab === 'audit' && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#4B161B]">
            <ShieldCheck className="w-5 h-5 text-[#96751E]" />
            <h2 className="font-serif text-lg font-bold">Histórico de Auditoria & Segurança</h2>
          </div>
          <p className="text-xs text-stone-600">
            Todas as alterações de estágio e criações de leads são gravadas em{' '}
            <code className="font-mono">expansion_lead_events</code> com escopo estrito ao{' '}
            <code className="font-mono">tenant_id</code> verificado. Nenhuma permissão administrativa
            é concedida automaticamente.
          </p>
          {overview.events.length === 0 ? (
            <p className="text-xs text-stone-500">Nenhum evento de auditoria registrado ainda.</p>
          ) : (
            <div className="divide-y divide-stone-100">
              {overview.events.map((ev) => (
                <div key={ev.id} className="py-2.5 text-xs flex justify-between gap-4">
                  <span>
                    <strong>{ev.event_type}</strong>{' '}
                    {ev.previous_stage && ev.new_stage
                      ? `(${ev.previous_stage} → ${ev.new_stage})`
                      : ''}
                  </span>
                  <span className="text-stone-400 font-mono">{ev.created_at}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

