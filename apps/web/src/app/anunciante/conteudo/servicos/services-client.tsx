'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Briefcase,
  Plus,
  Edit,
  Eye,
  CheckCircle2,
  Loader2,
  Award,
  ToggleLeft,
  ToggleRight,
  Clock,
  X,
  ArrowUp,
  ArrowDown,
  ZoomIn,
} from 'lucide-react';
import { ImageZoomModal } from '@/components/public/business/shared/ImageZoomModal';
import { buildAdvertiserGuideHref } from '@/lib/advertiser/advertiser-guide-link';
import {
  AdvertiserContentDTO,
  AdvertiserServiceItem,
  saveAdvertiserServiceAction,
  toggleServiceActiveAction,
  moveServiceAction,
} from '@/lib/advertiser/advertiser-content-service';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { visibleTextLength } from '@/lib/text/rich-text-clean';
import { FormattedText } from '@/components/ui/formatted-text';

export default function AdvertiserServicesClient({ data }: { data: AdvertiserContentDTO }) {
  const { business, quotas, services: initialServices } = data;
  const [services, setServices] = useState<AdvertiserServiceItem[]>(initialServices);
  // Depois de salvar, o servidor devolve a lista atualizada (router.refresh): sincroniza o estado local.
  useEffect(() => setServices(initialServices), [initialServices]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<Partial<AdvertiserServiceItem> | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  useEffect(() => {
    if (!imageFile) return;
    const url = URL.createObjectURL(imageFile);
    setImagePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);
  const [imageUrl, setImageUrl] = useState('');
  const [previewImage, setPreviewImage] = useState<{ url: string; title: string } | null>(null);

  const router = useRouter();
  const [saving, setSaving] = useState(false);
  // Erro do salvamento exibido DENTRO do modal (o aviso geral da página fica atrás do modal).
  const [modalError, setModalError] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // A cota conta só os serviços ativos (mesma regra do servidor).
  const activeCount = services.filter((item) => item.is_active).length;
  const isQuotaFull = activeCount >= quotas.services_limit;

  const handleOpenCreateModal = () => {
    setModalError('');
    setEditingService(null);
    setTitle('');
    setDescription('');
    setImageFile(null);
    setImageUrl('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (srv: AdvertiserServiceItem) => {
    setModalError('');
    setEditingService(srv);
    setTitle(srv.title);
    setDescription(srv.description);
    setImageFile(null);
    setImageUrl(srv.image_url || '');
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setModalError('');
    setIsModalOpen(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError('');
    setFeedback(null);

    if (title.trim().length < 3) {
      setModalError('Informe o título do serviço (mínimo de 3 caracteres).');
      return;
    }
    if (!imageFile && !imageUrl && visibleTextLength(description) < 10) {
      setModalError('Descreva o serviço com pelo menos 10 caracteres ou informe uma imagem/banner.');
      return;
    }

    setSaving(true);
    try {
      const imageForm = imageFile ? new FormData() : undefined;
      if (imageForm && imageFile) imageForm.append('file', imageFile);
      const res = await saveAdvertiserServiceAction({
        id: editingService?.id,
        business_id: business.id,
        title,
        description,
        image_url: imageUrl,
      }, imageForm);

      if (res.success) {
        setFeedback({ type: 'success', message: res.message });
        setIsModalOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        // Recarrega do servidor: traz o identificador real e o estado publicado de verdade.
        router.refresh();
      } else {
        setModalError(res.message || 'Não foi possível salvar o serviço.');
      }
    } catch {
      setModalError('Não foi possível salvar agora. Verifique sua conexão e tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (srv: AdvertiserServiceItem) => {
    const updatedStatus = !srv.is_active;
    setServices(
      services.map((s) =>
        s.id === srv.id
          ? {
              ...s,
              is_active: updatedStatus,
              status: updatedStatus ? 'published' : 'inactive',
              status_label: updatedStatus ? 'Publicado' : 'Inativo',
            }
          : s
      )
    );

    const res = await toggleServiceActiveAction(srv.id, updatedStatus);
    setFeedback({ type: 'success', message: res.message });
  };

  const handleMove = async (srv: AdvertiserServiceItem, direction: 'up' | 'down') => {
    const index = services.findIndex((s) => s.id === srv.id);
    const target = direction === 'up' ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= services.length) return;
    const previous = services;
    const next = [...services];
    [next[index], next[target]] = [next[target]!, next[index]!];
    setServices(next);

    const res = await moveServiceAction(srv.id, direction);
    if (!res.success) {
      setServices(previous);
      setFeedback({ type: 'error', message: res.message });
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-6 text-left">
      {/* HEADER DA TELA & BOTÃO ADICIONAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <span className="text-[11px] font-mono font-bold text-[#C9A227] uppercase tracking-wider block">
            Conteúdo do Anúncio • Catálogo Comercial
          </span>
          <h1 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
            Serviços da Empresa
          </h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Cadastre os serviços oferecidos pela sua empresa. Alterações de conteúdo mantêm a versão atual pública enquanto a proposta é analisada.
          </p>
        </div>

        {!isQuotaFull ? (
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="px-4 py-2.5 bg-[#3B0B14] hover:bg-[#520f1c] text-[#C9A227] text-xs font-bold rounded-2xl border border-[#C9A227]/40 transition-all flex items-center gap-2 self-start sm:self-auto shadow-md cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#C9A227]" />
            <span>Cadastrar Novo Serviço</span>
          </button>
        ) : (
          <Link
            href="/anunciante/plano"
            className="px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold rounded-2xl flex items-center gap-2 self-start sm:self-auto transition-colors"
          >
            <Award className="w-4 h-4 text-amber-700" />
            <span>Limite Atingido • Ver Planos</span>
          </Link>
        )}
      </div>

      {/* COTA NUMÉRICA & ATENÇÃO DE PLANO */}
      <div className="bg-white border border-stone-200 rounded-3xl p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-serif font-bold text-sm text-stone-900 flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-amber-600" /> Cotas do {business.plan_name}: {activeCount} de {quotas.services_limit} serviços utilizados
          </span>
          <span className="text-xs font-mono font-bold text-stone-600">
            {activeCount} / {quotas.services_limit}
          </span>
        </div>

        <div className="w-full h-2 bg-stone-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#C9A227] rounded-full"
            style={{ width: `${quotas.services_limit > 0 ? Math.min(100, (activeCount / quotas.services_limit) * 100) : 0}%` }}
          />
        </div>
      </div>

      {/* FEEDBACK DE AÇÃO */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs flex items-center gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'info'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <Clock className="w-5 h-5 text-amber-600 shrink-0" />
          )}
          <span className="font-medium">{feedback.message}</span>
        </div>
      )}

      {/* ESTADO VAZIO */}
      {services.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-3xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 mx-auto flex items-center justify-center">
            <Briefcase className="w-6 h-6" />
          </div>
          <h3 className="font-serif font-bold text-base text-stone-900">
            Você ainda não cadastrou nenhum serviço.
          </h3>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Cadastre os serviços oferecidos para atrair mais clientes no Guia Comercial Conexão Maçônica.
          </p>
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="px-4 py-2 bg-[#3B0B14] text-[#C9A227] text-xs font-bold rounded-xl border border-[#C9A227]/40 inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Cadastrar primeiro serviço</span>
          </button>
        </div>
      ) : (
        /* LISTA DE SERVIÇOS EM CARDS */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {services.map((srv, srvIndex) => (
            <div
              key={srv.id}
              className="bg-white border border-stone-200 rounded-3xl p-5 shadow-xs space-y-3 relative flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-0.5 bg-amber-50 text-amber-900 border border-amber-200/60 rounded-lg text-[10px] font-mono font-bold uppercase">
                    Serviço Comercial
                  </span>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      srv.status === 'published'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {srv.status_label}
                  </span>
                </div>

                <h3 className="font-serif font-bold text-base text-stone-900 leading-snug">
                  {srv.title}
                </h3>

                {srv.description && (
                  <FormattedText
                    content={srv.description}
                    className="text-xs text-stone-600 leading-relaxed"
                    collapsible
                    maxCollapsedLength={160}
                  />
                )}

                {srv.image_url && (
                  <button
                    type="button"
                    onClick={() => setPreviewImage({ url: srv.image_url!, title: srv.title })}
                    className="group relative w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-50 mt-2 cursor-pointer flex items-center justify-center p-1"
                    title="Clique para ampliar a imagem do serviço"
                  >
                    <img src={srv.image_url} alt={srv.title} className="w-full h-auto max-h-80 object-contain rounded-lg" />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-bold text-white shadow-sm">
                      <ZoomIn className="w-3 h-3" /> Ampliar
                    </span>
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(srv)}
                    className="flex items-center gap-1 text-stone-600 hover:text-stone-900 font-medium"
                    title={srv.is_active ? 'Inativar serviço' : 'Reativar serviço'}
                  >
                    {srv.is_active ? (
                      <ToggleRight className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <ToggleLeft className="w-5 h-5 text-stone-400" />
                    )}
                    <span>{srv.is_active ? 'Ativo' : 'Inativo'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleMove(srv, 'up')}
                    disabled={srvIndex === 0}
                    className="p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg disabled:opacity-30"
                    title="Mover para cima"
                    aria-label="Mover serviço para cima"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(srv, 'down')}
                    disabled={srvIndex === services.length - 1}
                    className="p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg disabled:opacity-30"
                    title="Mover para baixo"
                    aria-label="Mover serviço para baixo"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <Link
                    href={buildAdvertiserGuideHref({
                      slug: business.slug,
                      businessId: business.id,
                      isPublished: business.is_published,
                    })}
                    target="_blank"
                    className="p-2 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors text-[11px] font-bold flex items-center gap-1"
                    title="Visualizar como fica no anúncio do Guia"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#C9A227]" />
                    <span>Ver no meu anúncio</span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(srv)}
                    className="p-2 text-[#3B0B14] hover:bg-stone-100 rounded-lg font-bold text-xs flex items-center gap-1"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Editar</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MODAL DE CRIAÇÃO / EDIÇÃO DE SERVIÇO */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto overscroll-contain"
          onWheel={(e) => e.stopPropagation()}
        >
          <div
            className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl relative max-h-[90vh] overflow-y-auto overscroll-contain"
            onWheel={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900">
                {editingService ? 'Editar Serviço' : 'Cadastrar Novo Serviço'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Fechar"
                className="text-stone-400 hover:text-stone-900 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-stone-800">Título do Serviço</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:outline-none focus:border-[#C9A227] font-medium text-xs"
                  placeholder="Ex: Terceirização de Portaria Virtual 24h"
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="block space-y-2 font-bold text-stone-800">
                  <span>Imagem do serviço (opcional)</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={saving}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      if (file.size > 5 * 1024 * 1024) {
                        setModalError('Escolha uma imagem de até 5 MB.');
                        return;
                      }
                      setModalError('');
                      setImageFile(file);
                    }}
                    className="block w-full rounded-xl border border-stone-200 bg-stone-50 p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#4B161B] file:px-3 file:py-2 file:text-white"
                  />
                </label>
                {imageFile && <p className="break-all text-xs text-stone-600">{imageFile.name}</p>}
                {(imageFile ? imagePreview : imageUrl) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imageFile ? imagePreview : imageUrl} alt="Prévia da imagem do serviço" className="max-h-48 w-full rounded-xl object-contain" />
                )}
                {(imageFile || imageUrl) && (
                  <button type="button" disabled={saving} onClick={() => { setImageFile(null); setImageUrl(''); }} className="min-h-10 text-sm font-bold text-[#4B161B] underline">
                    Remover imagem
                  </button>
                )}
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-800">Descrição Detalhada (Opcional se informar banner/imagem)</label>
                <RichTextEditor
                  value={description}
                  onChange={setDescription}
                  placeholder="Descreva o serviço, diferenciais, tópicos e público-alvo..."
                />
              </div>

              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-900 space-y-1">
                <span className="font-bold block flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-emerald-700" /> Publicação imediata
                </span>
                <p>Serviços entram no Guia assim que você salva, dentro da cota do seu plano.</p>
              </div>

              {modalError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] font-semibold text-rose-800" role="alert">
                  {modalError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="px-4 py-2 bg-stone-100 text-stone-700 font-bold rounded-xl disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 bg-[#3B0B14] text-[#C9A227] font-bold rounded-xl border border-[#C9A227]/40 flex items-center gap-2"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin text-[#C9A227]" />}
                  <span>{saving ? 'Salvando…' : 'Salvar Serviço'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ImageZoomModal
        isOpen={Boolean(previewImage)}
        onClose={() => setPreviewImage(null)}
        imageUrl={previewImage?.url || ''}
        altText={previewImage?.title || 'Imagem do serviço'}
        title={previewImage?.title || 'Serviço'}
        badge="Banner / Imagem do Serviço"
      />
    </div>
  );
}
