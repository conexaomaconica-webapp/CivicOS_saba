'use client';

import { HeroImageCountControl } from '@/components/admin/HeroImageCountControl';
import React, { useEffect, useState, useRef } from 'react';
import { CertificationLogo } from '@/components/public/business/shared/CertificationBadges';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  ArrowLeft,
  Eye,
  Save,
  Loader2,
  Clock,
  History,
  BarChart3,
  Layers,
  FileText,
  CreditCard,
  Bell,
  Building2,
  Image as ImageIcon,
  Briefcase,
  Tag,
  Plus,
  Trash2,
  Edit3,
  Check,
  Upload,
  Calendar,
  Newspaper,
  UserCheck,
  Video,
  ArrowUp,
  ArrowDown,
  Globe,
  ExternalLink,
  Pipette,
  Copy,
  Rocket,
  FolderUp,
  X,
  ZoomIn,
} from 'lucide-react';
import { ImageZoomModal } from '@/components/public/business/shared/ImageZoomModal';
import { RichTextEditor } from '@/components/ui/rich-text-editor';
import { FormattedText } from '@/components/ui/formatted-text';
import {
  upsertBusinessEventAction,
  deleteBusinessEventAction,
  upsertBusinessPostAction,
  deleteBusinessPostAction,
} from '@/app/actions/events-and-posts';
import { contractTextForPlainDisplay } from '@/lib/contracts/contract-template-renderer';
import { resolveProfessionFromCategory, resolveResponsibleRole } from '@/lib/business/responsible-role-resolver';
import {
  AdminBusiness360DTO,
  togglePublicationStatusAction,
  toggleRecognitionAction,
  updateAdminBusinessDetailsAction,
  locateBusinessAddressAction,
  resolveMapsLinkAction,
  verifyAdminMasonicLinkAction,
  upsertAdminMasonicLinkAction,
  manageAdminServiceAction,
  manageAdminBenefitAction,
  manageAdminMediaAction,
  updateAdminBusinessPlanAction,
  adminCorrectBusinessBillingAction,
  uploadAdminResponsibleAvatarAction,
  uploadAdminServiceImageAction,
  uploadAdminBusinessAssetAction,
  uploadAdminBusinessCertificationAction,
  replaceAdminBusinessCertificationAction,
  updateAdminBusinessCertificationZoomAction,
  deleteAdminBusinessCertificationAction,
  listAdminBusinessCategoriesAction,
  createAdminBusinessCategoryAction,
  listAdminCanonicalLocationsAction,
} from '@/lib/admin/admin-businesses-service';
import {
  deduplicateCategoriesByName,
  isSameCategoryName,
  normalizeCategoryKey,
} from '@/lib/directory/category-dedup';
import { compressImageOnClient } from '@/lib/media/client-image-compressor';
import { parseAddressLine } from '@/lib/geo/geocode';
import { parseCoordinatesText } from '@/lib/geo/maps-link';
import { formatCpfCnpj, formatPhone } from '@/lib/onboarding/onboarding-validation';
import { AdminLodgeNameCombobox } from '@/components/admin/AdminLodgeNameCombobox';
import { getCommercialPlanName } from '@/lib/admin/approval-display';
import { ConnectionMetricsCard } from './connection-metrics-card';
import {
  unlockAdminCommercialDossierAction,
  advanceToReadyForPublicationAction,
  publishAdminBusinessAction,
  unpublishAdminBusinessAction,
} from '@/lib/admin/admin-commercial-dossier-service';
import {
  evaluateBusinessProfileReadiness,
  validateBusinessPublicationGate,
} from '@/lib/admin/admin-commercial-dossier-readiness';
import { formatDateBR, formatDateTimeBR } from '@/lib/format/datetime-br';
import { SmartImportModal } from '@/components/admin/import/SmartImportModal';

interface Props {
  initialData: AdminBusiness360DTO;
  smartImportEnabled?: boolean;
  smartImportExcelEnabled?: boolean;
}


/** Prévia da capa num formato real de exibição. Mesmo enquadramento (zoom, posição, ajuste) e cor de fundo que serão gravados. */
function CoverPreviewFrame({ label, aspect, className = '', url, zoom, offsetY, fit, background, draft }: {
  label: string; aspect: string; className?: string; url: string; zoom: number; offsetY: number; fit: 'cover' | 'contain'; background: string; draft: boolean;
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between text-[10px] font-bold text-stone-600">
        <span>{label}</span>
        {draft && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">Ainda não salvo</span>}
      </div>
      <div className={`relative w-full ${aspect} overflow-hidden rounded-xl border border-stone-300 shadow-inner`} style={{ backgroundColor: background }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={`Prévia da capa: ${label}`}
          style={{ transform: `scale(${zoom})`, transformOrigin: `center ${offsetY}%`, objectPosition: `center ${offsetY}%`, objectFit: fit }}
          className="h-full w-full"
        />
      </div>
    </div>
  );
}

export default function Company360Client({
  initialData,
  smartImportEnabled = false,
  smartImportExcelEnabled = false,
}: Props) {
  const router = useRouter();
  const [data, setData] = useState<AdminBusiness360DTO>(initialData);
  const [smartImportOpen, setSmartImportOpen] = useState(false);

  useEffect(() => {
    setData(initialData);
  }, [initialData]);
  const [activeTab, setActiveTab] = useState<
    | 'resumo'
    | 'cadastro'
    | 'conteudo'
    | 'plano'
    | 'contrato'
    | 'pagamentos'
    | 'analytics'
    | 'reconhecimentos'
    | 'notificacoes'
    | 'auditoria'
  >('resumo');

  const [loading, setLoading] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!message) return;
    const timeoutId = window.setTimeout(
      () => setMessage(null),
      message.type === 'success' ? 5000 : 8000,
    );
    return () => window.clearTimeout(timeoutId);
  }, [message]);

  // Form States para a Aba Cadastro
  const [name, setName] = useState(data.business.name || '');
  const [slug, setSlug] = useState(data.business.slug || '');
  const [legalName, setLegalName] = useState(data.business.legal_name || '');
  const [shortDescription, setShortDescription] = useState(data.business.short_description || '');
  const [searchKeywords, setSearchKeywords] = useState((data.business as any).search_keywords || '');
  const [cnpjCpf, setCnpjCpf] = useState(formatCpfCnpj(data.business.cnpj_cpf || ''));
  const [phone, setPhone] = useState(formatPhone(data.business.phone || ''));
  const [whatsapp, setWhatsapp] = useState(formatPhone(data.business.whatsapp || ''));
  const [category, setCategory] = useState(data.business.category || '');
  const [categoryId, setCategoryId] = useState(data.business.category_id || '');
  const [secondaryCategoryIds, setSecondaryCategoryIds] = useState<string[]>(
    data.business.secondary_category_ids || data.business.secondary_categories?.map((c) => c.id) || []
  );
  const [categoryOptions, setCategoryOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [categoryCreateTarget, setCategoryCreateTarget] = useState<'primary' | 'secondary'>('primary');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [email, setEmail] = useState(data.business.email || '');
  const [website, setWebsite] = useState(data.business.website || '');
  const [instagram, setInstagram] = useState(
    (data.business as any).instagram || (data as any).contacts?.instagram || ''
  );
  const [facebook, setFacebook] = useState(
    (data.business as any).facebook || (data as any).contacts?.facebook || ''
  );
  const [linkedin, setLinkedin] = useState(
    (data.business as any).linkedin || (data as any).contacts?.linkedin || ''
  );
  const [youtube, setYoutube] = useState(
    (data.business as any).youtube || (data as any).contacts?.youtube || ''
  );
  const [city, setCity] = useState(data.business.city || '');
  const [state, setState] = useState(data.business.state || '');
  const [locationOptions, setLocationOptions] = useState<Array<{ city: string; state: string }>>([]);
  const [loadingLocations, setLoadingLocations] = useState(true);
  // Endereço em campos (como no cadastro). Registros antigos guardam tudo numa linha só: ela é separada aqui para o administrador conferir.
  const legacyAddress = !data.business.number && !data.business.neighborhood ? parseAddressLine(data.business.street || '') : null;
  const storedPostal = data.business.postal_code && data.business.postal_code !== '00000-000' ? data.business.postal_code : '';
  const [postalCode, setPostalCode] = useState(storedPostal || legacyAddress?.postalCode || '');
  const [street, setStreet] = useState(legacyAddress?.street || data.business.street || '');
  const [streetNumber, setStreetNumber] = useState(legacyAddress ? legacyAddress.number : data.business.number || '');
  const [complement, setComplement] = useState(data.business.complement || '');
  const [neighborhood, setNeighborhood] = useState(legacyAddress ? legacyAddress.neighborhood : data.business.neighborhood || '');
  const [cepBusy, setCepBusy] = useState(false);
  const [cepFeedback, setCepFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  // Texto único (compatibilidade com o campo antigo "address" da empresa): rua, número, complemento, bairro.
  const streetLine = street.trim() + (streetNumber.trim() ? ', ' + streetNumber.trim() : '');
  const address = [streetLine, complement.trim(), neighborhood.trim()].filter(Boolean).join(', ');
  const formatCep = (value: string) => {
    const digits = value.replace(/\D/g, '').slice(0, 8);
    return digits.length > 5 ? digits.slice(0, 5) + '-' + digits.slice(5) : digits;
  };
  const handleCepLookup = async (raw?: string) => {
    const digits = (raw ?? postalCode).replace(/\D/g, '');
    if (digits.length !== 8) {
      setCepFeedback({ ok: false, text: 'Informe um CEP válido com 8 dígitos.' });
      return;
    }
    setCepBusy(true);
    setCepFeedback(null);
    try {
      const response = await fetch('https://viacep.com.br/ws/' + digits + '/json/');
      if (!response.ok) throw new Error('indisponivel');
      const body = (await response.json()) as { erro?: boolean; logradouro?: string; bairro?: string; localidade?: string; uf?: string };
      if (body.erro) {
        setCepFeedback({ ok: false, text: 'CEP não encontrado nos Correios. Preencha o endereço manualmente.' });
        return;
      }
      if (body.logradouro) setStreet(body.logradouro);
      if (body.bairro) setNeighborhood(body.bairro);
      if (body.uf) setState(String(body.uf).toUpperCase());
      if (body.localidade) setCity(body.localidade);
      setCepFeedback({ ok: true, text: 'Endereço encontrado pelo CEP. Informe o número e o complemento e clique em "Localizar pelo endereço".' });
    } catch {
      setCepFeedback({ ok: false, text: 'Não foi possível consultar o CEP agora. Preencha o endereço manualmente.' });
    } finally {
      setCepBusy(false);
    }
  };
  // Localização no mapa do Guia: coordenadas como texto (aceita vírgula), preenchidas pelo botão "Localizar" ou à mão.
  const [latitudeText, setLatitudeText] = useState(data.business.latitude != null ? String(data.business.latitude) : '');
  const [longitudeText, setLongitudeText] = useState(data.business.longitude != null ? String(data.business.longitude) : '');
  const [locating, setLocating] = useState(false);
  const [locationHint, setLocationHint] = useState<{ ok: boolean; text: string } | null>(null);
  const parseCoordinate = (value: string) => {
    const parsed = Number(value.replace(',', '.').trim());
    return value.trim() !== '' && Number.isFinite(parsed) ? parsed : undefined;
  };
  const handleLocate = async () => {
    setLocating(true);
    setLocationHint(null);
    // Tudo vem dos campos que estão na tela agora (rua, número, bairro, CEP, cidade e UF): nada do endereço antigo.
    const res = await locateBusinessAddressAction({
      address: street,
      number: streetNumber,
      neighborhood,
      postal_code: postalCode,
      city,
      state,
    });
    setLocating(false);
    const triedText = res.tried && res.tried.length > 0
      ? ' Tentativas: ' + res.tried.map((step) => step.label + (step.found ? ' ✓' : ' ✗')).join(' · ') + '.'
      : '';
    if (res.success && res.precision === 'city') {
      // Só o centro da cidade: é o MESMO ponto para qualquer endereço. Não preenche, para não parecer que o endereço foi localizado.
      setLocationHint({
        ok: false,
        text: 'Não encontramos esse endereço no mapa (só a cidade). As coordenadas NÃO foram alteradas. Abra o local no Google Maps, clique com o botão direito no ponto e cole o link ou as coordenadas no campo abaixo.' + triedText,
      });
    } else if (res.success && res.latitude != null && res.longitude != null) {
      setLatitudeText(String(res.latitude));
      setLongitudeText(String(res.longitude));
      const approximateLabel: Record<string, string> = { street: 'rua (sem o número exato)', neighborhood: 'bairro', postal_code: 'CEP', city: 'cidade' };
      const approximate = res.precision != null && res.precision in approximateLabel;
      setLocationHint({
        ok: !approximate,
        text: approximate
          ? `Localizada por ${approximateLabel[res.precision as string]} (posição aproximada). Confira o ponto no mapa e ajuste a latitude e a longitude se necessário, depois salve.` + triedText
          : 'Localizada pelo endereço. Confira o ponto no mapa e salve.',
      });
    } else {
      setLocationHint({ ok: false, text: (res.error || 'Não foi possível localizar.') + ' Cole o link ou as coordenadas do Google Maps no campo abaixo.' + triedText });
    }
  };

  // Colar o link do Google Maps ou "lat, lng": preenche latitude e longitude (links curtos são resolvidos no servidor).
  const [mapsPaste, setMapsPaste] = useState('');
  const [mapsBusy, setMapsBusy] = useState(false);
  const applyMapsPaste = async () => {
    const text = mapsPaste.trim();
    if (!text) return;
    setMapsBusy(true);
    const local = parseCoordinatesText(text);
    const resolved = local
      ? { success: true as const, latitude: local.latitude, longitude: local.longitude }
      : await resolveMapsLinkAction(text);
    setMapsBusy(false);
    if (resolved.success && resolved.latitude != null && resolved.longitude != null) {
      setLatitudeText(String(resolved.latitude));
      setLongitudeText(String(resolved.longitude));
      setMapsPaste('');
      setLocationHint({ ok: true, text: 'Coordenadas aplicadas. Confira o ponto no mapa e salve.' });
      return;
    }
    setLocationHint({ ok: false, text: ('error' in resolved && resolved.error) || 'Não reconheci as coordenadas. Cole o link do Google Maps ou um par como -12.25, -38.95.' });
  };
  const [description, setDescription] = useState(data.business.description || '');

  // Form States para Dados do Empresário / Anunciante Responsável
  const [respName, setRespName] = useState(data.owner?.full_name || '');
  const [respRole, setRespRole] = useState(data.owner?.business_role || 'Proprietário');
  const [respCommunityLabel, setRespCommunityLabel] = useState(data.owner?.community_label || 'Irmão');
  const [respWhatsapp, setRespWhatsapp] = useState(data.owner?.whatsapp || '');
  const [respAvatarUrl, setRespAvatarUrl] = useState(data.owner?.avatar_url || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  // 6.4: Governança do Prontuário 360
  const commercialStatus = data.business.commercial_status || 'pre_cadastro';
  const contractSigned = data.commercial_activation.contract_signed;
  const paymentConfirmed = data.commercial_activation.payment_confirmed;
  const masonicLinkVerified = data.masonic_link_detail?.status === 'verified';
  const commLabel = (respCommunityLabel || data.owner?.community_label || '').toLowerCase();
  const isCunhada =
    data.masonic_link_detail?.eligibility_type === 'mason_spouse' ||
    commLabel.includes('cunhada');
  const isSobrinha =
    commLabel.includes('sobrinha') ||
    (data.masonic_link_detail?.family_relationship || '').toLowerCase().includes('filha') ||
    (data.masonic_link_detail?.family_relationship || '').toLowerCase().includes('sobrinha');
  const isSobrinho =
    !isSobrinha &&
    (data.masonic_link_detail?.eligibility_type === 'mason_family' ||
    commLabel.includes('sobrinho') ||
    (data.masonic_link_detail?.family_relationship || '').toLowerCase().includes('filho'));
  const hasReferenceMason = Boolean(data.masonic_link_detail?.reference_mason_name);
  const isFamilyOrSpouse = isCunhada || isSobrinha || isSobrinho || hasReferenceMason;
  const isFemale = isCunhada || isSobrinha;
  const suggestedProfession = resolveProfessionFromCategory(category, isFemale ? 'feminino' : 'masculino');
  const [isUnlockingDossier, setIsUnlockingDossier] = useState(false);
  const [isAdvancingToReady, setIsAdvancingToReady] = useState(false);
  const [copiedPreviewLink, setCopiedPreviewLink] = useState(false);

  const handleCopyPreviewLink = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/guia/${data.business.slug || data.business.id}?preview=true`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url);
    }
    setCopiedPreviewLink(true);
    setTimeout(() => setCopiedPreviewLink(false), 2500);
    setMessage({
      type: 'success',
      text: 'Link de pré-visualização copiado! Envie ao anunciante para aprovação via WhatsApp ou e-mail.'
    });
  };

  // Avaliação dinâmica de completude do perfil operacional
  const readiness = evaluateBusinessProfileReadiness({
    name,
    legal_name: legalName,
    description,
    category,
    category_id: categoryId,
    city,
    state,
    phone,
    whatsapp,
    logo_url: data.business.logo_url,
    website,
    instagram,
    facebook,
    gallery_count: data.content_summary?.gallery_count || data.gallery_items?.length || 0,
    benefits_count: data.content_summary?.benefits_count || 0,
  });

  const handleUnlockDossierFrom360 = async () => {
    setIsUnlockingDossier(true);
    try {
      const res = await unlockAdminCommercialDossierAction(data.business.id);
      if (res.success && res.commercial_status) {
        setData((prev) => ({
          ...prev,
          business: {
            ...prev.business,
            commercial_status: res.commercial_status as any,
            is_active: true,
            publication_status: 'draft',
          },
        }));
        setMessage({ type: 'success', text: 'Prontuário 360 liberado com sucesso! A etapa de configuração do anúncio está aberta.' });
      } else {
        setMessage({ type: 'error', text: res.error || 'Falha ao liberar Prontuário 360.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Erro inesperado.' });
    } finally {
      setIsUnlockingDossier(false);
    }
  };

  const handleAdvanceToReadyFrom360 = async () => {
    setIsAdvancingToReady(true);
    try {
      const res = await advanceToReadyForPublicationAction(data.business.id);
      if (res.success && res.commercial_status) {
        setData((prev) => ({
          ...prev,
          business: {
            ...prev.business,
            commercial_status: res.commercial_status as any,
          },
        }));
        setMessage({
          type: 'success',
          text: 'Prontuário concluído com sucesso! Anúncio marcado como Pronto para Publicação.',
        });
      } else {
        setMessage({
          type: 'error',
          text: res.error || 'Falha ao avançar para pronto para publicar.',
        });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Erro inesperado.' });
    } finally {
      setIsAdvancingToReady(false);
    }
  };

  // Fase 7: Gate Final de Publicação e Despublicação Segura
  const [isPublishing, setIsPublishing] = useState(false);
  const [isUnpublishing, setIsUnpublishing] = useState(false);

  // Validação dinâmica do Gate Final no cliente para exibição imediata
  const publicationGate = validateBusinessPublicationGate({
    commercial_status: commercialStatus,
    masonic_validation_status: data.masonic_link_detail?.status === 'verified' || data.business.is_verified ? 'verified' : null,
    has_verified_masonic_link: masonicLinkVerified,
    has_signed_contract: contractSigned,
    has_confirmed_payment: paymentConfirmed,
    profile: {
      name,
      legal_name: legalName,
      description,
      category,
      category_id: categoryId,
      city,
      state,
      phone,
      whatsapp,
      logo_url: data.business.logo_url,
      website,
      instagram,
      facebook,
      gallery_count: data.content_summary?.gallery_count || data.gallery_items?.length || 0,
      benefits_count: data.content_summary?.benefits_count || 0,
    },
  });

  const handlePublishBusiness = async () => {
    setIsPublishing(true);
    setMessage(null);
    try {
      const res = await publishAdminBusinessAction(data.business.id);
      if (res.success && res.commercial_status) {
        setData((prev) => ({
          ...prev,
          business: {
            ...prev.business,
            commercial_status: res.commercial_status as any,
            publication_status: 'published',
            is_active: true,
          },
        }));
        setMessage({
          type: 'success',
          text: 'Empresa publicada com sucesso no Guia Oficial! O anúncio já está online.',
        });
      } else {
        setMessage({
          type: 'error',
          text: res.error || (res.missing ? `Pendências no Gate Final: ${res.missing.join('; ')}` : 'Falha ao publicar empresa pelo Gate Final.'),
        });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Erro inesperado ao publicar.' });
    } finally {
      setIsPublishing(false);
    }
  };

  const handleUnpublishBusiness = async () => {
    setIsUnpublishing(true);
    setMessage(null);
    try {
      const res = await unpublishAdminBusinessAction(
        data.business.id,
        'Despublicação solicitada pelo administrador no Prontuário 360.'
      );
      if (res.success) {
        setData((prev) => ({
          ...prev,
          business: {
            ...prev.business,
            publication_status: 'draft',
          },
        }));
        setMessage({
          type: 'success',
          text: 'Empresa despublicada (tornada Rascunho). O histórico comercial foi mantido.',
        });
      } else {
        setMessage({
          type: 'error',
          text: res.error || 'Falha ao despublicar empresa.',
        });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err?.message || 'Erro inesperado ao despublicar.' });
    } finally {
      setIsUnpublishing(false);
    }
  };

  useEffect(() => {
    let active = true;
    listAdminBusinessCategoriesAction(data.business.tenant_id).then((result) => {
      if (!active) return;
      if (result.success) {
        setCategoryOptions(result.categories);
        if (!categoryId) {
          const currentCategory = result.categories.find((item) => item.name === category);
          if (currentCategory) setCategoryId(currentCategory.id);
        }
      }
      else setMessage({ type: 'error', text: result.error || 'Falha ao carregar categorias.' });
      setLoadingCategories(false);
    });
    return () => { active = false; };
  }, [data.business.tenant_id]);

  useEffect(() => {
    let active = true;
    listAdminCanonicalLocationsAction(data.business.tenant_id).then((result) => {
      if (!active) return;
      if (result.success) setLocationOptions(result.locations);
      else setMessage({ type: 'error', text: result.error || 'Falha ao carregar cidades e estados.' });
      setLoadingLocations(false);
    });
    return () => { active = false; };
  }, [data.business.tenant_id]);

  const availableStates = Array.from(new Set(locationOptions.map((item) => item.state))).sort();
  const availableCities = locationOptions.filter((item) => item.state === state).map((item) => item.city).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const handleCreateCategory = async () => {
    setSavingCategory(true);
    const result = await createAdminBusinessCategoryAction(data.business.tenant_id, newCategoryName);
    if (result.success && result.category) {
      const created = result.category;
      setCategoryOptions((current) =>
        deduplicateCategoriesByName([...current.filter((item) => item.id !== created.id), created])
      );
      if (categoryCreateTarget === 'secondary') {
        const primaryName = categoryOptions.find((c) => c.id === categoryId)?.name || category;
        if (created.id === categoryId || isSameCategoryName(created.name, primaryName)) {
          setMessage({
            type: 'error',
            text: `A categoria "${created.name}" já é a Categoria Principal desta empresa.`,
          });
        } else {
          setSecondaryCategoryIds((prev) => {
            const hasEquivalent = prev.some((secId) => {
              const secCat = categoryOptions.find((c) => c.id === secId);
              return secId === created.id || isSameCategoryName(secCat?.name, created.name);
            });
            return hasEquivalent ? prev : [...prev, created.id];
          });
          setMessage({ type: 'success', text: 'Categoria selecionada nas categorias secundárias. Salve o cadastro para vinculá-la à empresa.' });
        }
      } else {
        setCategory(created.name);
        setCategoryId(created.id);
        setSecondaryCategoryIds((prev) =>
          prev.filter((secId) => {
            const secCat = categoryOptions.find((c) => c.id === secId);
            return secId !== created.id && !isSameCategoryName(secCat?.name, created.name);
          })
        );
        setMessage({ type: 'success', text: 'Categoria principal selecionada. Salve o cadastro para vinculá-la à empresa.' });
      }
      setNewCategoryName('');
      setShowCategoryModal(false);
    } else {
      setMessage({ type: 'error', text: result.error || 'Falha ao criar categoria.' });
    }
    setSavingCategory(false);
  };

  // Modal State para Ações de Risco (Suspender/Reativar)
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [showContractModal, setShowContractModal] = useState(false);
  const [showMasonicUpsertModal, setShowMasonicUpsertModal] = useState(false);
  const [masonicLodgeInput, setMasonicLodgeInput] = useState('');
  const [masonicPotencyInput, setMasonicPotencyInput] = useState('');
  const [masonicLinkTypeInput, setMasonicLinkTypeInput] = useState('Proprietário Ir∴');
  const [masonicStatusInput, setMasonicStatusInput] = useState<'verified' | 'pending' | 'rejected'>('verified');
  const [masonicJustificationInput, setMasonicJustificationInput] = useState('');
  const [masonicEligibilityTypeInput, setMasonicEligibilityTypeInput] = useState<string>('mason');
  const [masonicReferenceMasonNameInput, setMasonicReferenceMasonNameInput] = useState('');
  const [masonicReferenceMasonCimInput, setMasonicReferenceMasonCimInput] = useState('');
  const [masonicFamilyRelationshipInput, setMasonicFamilyRelationshipInput] = useState('');

  const openMasonicUpsertModal = () => {
    setMasonicLodgeInput(data.masonic_link_detail?.lodge_name || '');
    setMasonicPotencyInput(data.masonic_link_detail?.potency || '');
    setMasonicLinkTypeInput(data.masonic_link_detail?.link_type || 'owner');
    setMasonicStatusInput(data.masonic_link_detail?.status || 'verified');
    setMasonicJustificationInput('');
    const comm = (data.owner?.community_label || '').toLowerCase();
    const defaultEligibility =
      data.masonic_link_detail?.eligibility_type ||
      (comm.includes('cunhada')
        ? 'mason_spouse'
        : comm.includes('sobrinho')
          ? 'mason_family'
          : 'mason');
    setMasonicEligibilityTypeInput(defaultEligibility);
    setMasonicReferenceMasonNameInput(data.masonic_link_detail?.reference_mason_name || '');
    setMasonicReferenceMasonCimInput(data.masonic_link_detail?.reference_mason_cim || '');
    setMasonicFamilyRelationshipInput(
      data.masonic_link_detail?.family_relationship ||
      (defaultEligibility === 'mason_spouse' ? 'Cônjuge / Esposa' : defaultEligibility === 'mason_family' ? 'Sobrinho(a)' : '')
    );
    setShowMasonicUpsertModal(true);
  };

  // States para Gestão de Eventos
  const [showEventModal, setShowEventModal] = useState(false);
  const [eventMode, setEventMode] = useState<'create' | 'edit'>('create');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [eventStartsAt, setEventStartsAt] = useState('');
  const [eventEndsAt, setEventEndsAt] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventCoverUrl, setEventCoverUrl] = useState('');
  const [eventStatus, setEventStatus] = useState<'published' | 'draft' | 'archived'>('published');

  // States para Gestão de Posts / Novidades
  const [showPostModal, setShowPostModal] = useState(false);
  const [postMode, setPostMode] = useState<'create' | 'edit'>('create');
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [postTitle, setPostTitle] = useState('');
  const [postSummary, setPostSummary] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postStatus, setPostStatus] = useState<'published' | 'draft' | 'archived'>('published');

  // States para Gestão de Plano Comercial (Upgrade / Downgrade)
  const [selectedPlanCode, setSelectedPlanCode] = useState<'bronze' | 'prata' | 'ouro'>((data.business.plan_code as any) || 'bronze');
  const [planJustification, setPlanJustification] = useState('');
  const [updatingPlan, setUpdatingPlan] = useState(false);
  const [planMessage, setPlanMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // States para Correção Unificada de Pagamento / Assinatura / Plano (Aba Pagamentos)
  const [billingEditModalOpen, setBillingEditModalOpen] = useState(false);
  const [billingEditInvoiceId, setBillingEditInvoiceId] = useState<string | null>(null);
  const [billingEditPlanCode, setBillingEditPlanCode] = useState<'esquadro' | 'compasso' | 'acacia'>('esquadro');
  const [billingEditSubStatus, setBillingEditSubStatus] = useState<'pending' | 'active' | 'past_due' | 'canceled'>('pending');
  const [billingEditInvoiceStatus, setBillingEditInvoiceStatus] = useState<'open' | 'paid' | 'overdue' | 'void'>('open');
  const [billingEditAmountBrl, setBillingEditAmountBrl] = useState<string>('0.00');
  const [billingEditModality, setBillingEditModality] = useState<'padrao' | 'permuta_100' | 'permuta_50' | 'parceria'>('padrao');
  const [billingEditInstallments, setBillingEditInstallments] = useState<number>(1);
  const [billingEditSyncCommercial, setBillingEditSyncCommercial] = useState<boolean>(true);
  const [billingEditJustification, setBillingEditJustification] = useState<string>('');
  const [savingBillingCorrection, setSavingBillingCorrection] = useState(false);
  const [billingCorrectionError, setBillingCorrectionError] = useState<string | null>(null);

  const normalizePlanToCanonicalUi = (code?: string | null): 'esquadro' | 'compasso' | 'acacia' => {
    const c = (code || '').toLowerCase();
    if (c === 'acacia' || c === 'ouro') return 'acacia';
    if (c === 'compasso' || c === 'prata') return 'compasso';
    return 'esquadro';
  };

  const openBillingCorrectionModal = (invoice?: AdminBusiness360DTO['payments_history'][number]) => {
    const canonPlan = normalizePlanToCanonicalUi(data.business.plan_code || data.subscription.plan_code);
    setBillingEditPlanCode(canonPlan);
    setBillingEditInvoiceId(invoice?.id || data.payments_history?.[0]?.id || null);
    const currentSubStatus = data.subscription.status;
    setBillingEditSubStatus(
      currentSubStatus === 'active' || currentSubStatus === 'past_due' || currentSubStatus === 'canceled'
        ? currentSubStatus
        : 'pending'
    );
    const rawInvStatus = invoice?.status || data.payments_history?.[0]?.status || 'open';
    setBillingEditInvoiceStatus(
      rawInvStatus === 'paid' || rawInvStatus === 'overdue' || rawInvStatus === 'void'
        ? rawInvStatus
        : 'open'
    );
    const baseAmount =
      invoice?.amount_brl ??
      data.commercial_terms?.amount_cents != null
        ? (data.commercial_terms ? data.commercial_terms.amount_cents / 100 : 0)
        : (data.subscription.amount_brl ?? 0);
    setBillingEditAmountBrl(Number(invoice?.amount_brl ?? baseAmount).toFixed(2));
    const rawModality = ((data.commercial_terms as any)?.commercial_modality || data.commercial_terms?.payment_method || 'padrao') as string;
    setBillingEditModality(
      rawModality === 'permuta_100' || rawModality === 'permuta_50' || rawModality === 'parceria'
        ? rawModality
        : 'padrao'
    );
    setBillingEditInstallments(data.commercial_terms?.installments_count || 1);
    setBillingEditSyncCommercial(true);
    setBillingEditJustification('');
    setBillingCorrectionError(null);
    setBillingEditModalOpen(true);
  };

  const handleSaveBillingCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billingEditJustification.trim()) {
      setBillingCorrectionError('Informe o motivo/justificativa para a correção.');
      return;
    }
    setSavingBillingCorrection(true);
    setBillingCorrectionError(null);
    try {
      const parsedAmount = parseFloat(billingEditAmountBrl.replace(',', '.'));
      const amountCents = Number.isNaN(parsedAmount) ? 0 : Math.max(0, Math.round(parsedAmount * 100));
      const res = await adminCorrectBusinessBillingAction({
        business_id: data.business.id,
        invoice_id: billingEditInvoiceId,
        plan_code: billingEditPlanCode,
        subscription_status: billingEditSubStatus,
        invoice_status: billingEditInvoiceStatus,
        amount_cents: amountCents,
        commercial_modality: billingEditModality,
        installments_count: billingEditInstallments,
        justification: billingEditJustification.trim(),
        sync_commercial_status: billingEditSyncCommercial,
      });

      if (!res.success || !res.data) {
        setBillingCorrectionError(res.error || 'Falha ao corrigir dados financeiros.');
        return;
      }

      setMessage({
        type: 'success',
        text: `Dados financeiros atualizados: ${res.data.plan_name} · Assinatura ${res.data.subscription_status} · Fatura ${res.data.invoice_status}.`,
      });
      setBillingEditModalOpen(false);
      router.refresh();
    } catch (err: any) {
      setBillingCorrectionError(err?.message || 'Erro inesperado ao salvar correção.');
    } finally {
      setSavingBillingCorrection(false);
    }
  };

  const handleUpdatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planJustification.trim()) {
      setPlanMessage({ type: 'error', text: 'Informe a justificativa obrigatória para auditoria da alteração do plano.' });
      return;
    }

    setUpdatingPlan(true);
    setPlanMessage(null);

    try {
      const res = await updateAdminBusinessPlanAction(data.business.id, selectedPlanCode, planJustification.trim());
      if (!res.success || !res.data) throw new Error(res.error);
      const updatedPlan = res.data;

      setData((prev) => ({
        ...prev,
        business: {
          ...prev.business,
          plan_code: updatedPlan.plan_code as any,
        },
        subscription: {
          ...prev.subscription,
          plan_code: updatedPlan.plan_code,
          plan_name: updatedPlan.plan_name,
          status: (updatedPlan.subscription_status as any) || prev.subscription.status,
          entitlements: {
            services_limit: updatedPlan.entitlements.services_limit ?? 0,
            benefits_limit: updatedPlan.entitlements.benefits_limit ?? 0,
            gallery_limit: updatedPlan.entitlements.gallery_photos_limit ?? 0,
            video_limit: updatedPlan.entitlements.business_video_limit ?? 0,
            events_limit: updatedPlan.entitlements.events_limit ?? 0,
            posts_limit: updatedPlan.entitlements.posts_limit ?? 0,
          },
        },
        content_summary: {
          ...prev.content_summary,
          services_limit: updatedPlan.entitlements.services_limit ?? 0,
          benefits_limit: updatedPlan.entitlements.benefits_limit ?? 0,
          gallery_limit: updatedPlan.entitlements.gallery_photos_limit ?? 0,
          events_limit: updatedPlan.entitlements.events_limit ?? 0,
        },
      }));

      const selectedPlanName = getCommercialPlanName(updatedPlan.plan_name);
      setPlanMessage({
        type: 'success',
        text: `Plano comercial alterado para ${selectedPlanName} com sucesso em todas as telas.`,
      });
      setPlanJustification('');
      router.refresh();
    } catch (err: any) {
      setPlanMessage({ type: 'error', text: err.message || 'Erro ao alterar plano comercial.' });
    } finally {
      setUpdatingPlan(false);
    }
  };

  const handleSaveMasonicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!masonicLodgeInput.trim()) {
      setMessage({ type: 'error', text: 'Por favor, informe o nome da Loja Maçônica.' });
      return;
    }

    setLoading(true);
    setMessage(null);

    const res = await upsertAdminMasonicLinkAction(data.business.id, {
      lodge_name: masonicLodgeInput,
      potency: masonicPotencyInput,
      link_type: masonicLinkTypeInput,
      eligibility_type: masonicEligibilityTypeInput,
      reference_mason_name: masonicReferenceMasonNameInput.trim() || undefined,
      reference_mason_cim: masonicReferenceMasonCimInput.trim() || undefined,
      family_relationship: masonicFamilyRelationshipInput.trim() || undefined,
      status: masonicStatusInput,
      justification: masonicJustificationInput,
    });

    if (res.success) {
      setMessage({ type: 'success', text: 'Vínculo maçônico cadastrado/atualizado com sucesso!' });
      setShowMasonicUpsertModal(false);
      setData((prev) => ({
        ...prev,
        owner: {
          ...prev.owner,
          community_label:
            prev.owner?.community_label ||
            (masonicEligibilityTypeInput === 'mason_spouse'
              ? 'Cunhada'
              : masonicEligibilityTypeInput === 'mason_family'
                ? 'Sobrinho(a)'
                : 'Irmão'),
        },
        masonic_link_detail: {
          id: prev.masonic_link_detail?.id || `masonic-${Date.now()}`,
          organization_id: prev.masonic_link_detail?.organization_id || null,
          lodge_name: masonicLodgeInput,
          potency: masonicPotencyInput || 'GLEB / GOB / GLMMG',
          link_type: masonicLinkTypeInput,
          eligibility_type: masonicEligibilityTypeInput,
          reference_mason_name: masonicReferenceMasonNameInput.trim() || null,
          reference_mason_cim: masonicReferenceMasonCimInput.trim() || null,
          family_relationship: masonicFamilyRelationshipInput.trim() || null,
          status: masonicStatusInput,
          verified_at: masonicStatusInput === 'verified' ? new Date().toISOString() : null,
          verified_by: null,
        },
      }));
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao salvar vínculo maçônico.' });
    }
    setLoading(false);
  };

  const handleCopyContractText = () => {
    if (!data.contract?.rendered_text) return;
    navigator.clipboard.writeText(contractTextForPlainDisplay(data.contract.rendered_text));
    setMessage({ type: 'success', text: 'Texto completo do contrato copiado para a área de transferência!' });
  };

  const handlePrintContractPDF = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      window.print();
      return;
    }
    const rawContractText = data.contract?.rendered_text || '';
    const signatureSectionMatch = rawContractText.match(/<section data-contract-signature[\s\S]*?<\/section>/);
    const contractTextWithoutSignature = signatureSectionMatch
      ? rawContractText.replace(signatureSectionMatch[0], '').trimEnd()
      : rawContractText;
    const safeText = contractTextWithoutSignature
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const safeRepresentativeName = (data.owner?.full_name || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const safeLegalName = (data.business.legal_name || data.business.name)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const signatureBlock = signatureSectionMatch
      ? signatureSectionMatch[0]
      : data.contract?.signature_image_data
        ? `<div style="margin-top:28px;text-align:center;page-break-inside:avoid">
          <p style="font-family:Georgia,serif;font-weight:bold;color:#3B0B14">ASSINATURA ELETRÔNICA DO REPRESENTANTE LEGAL</p>
          <img src="${data.contract.signature_image_data}" alt="Assinatura do representante legal" style="display:block;max-width:320px;max-height:130px;margin:12px auto 4px;object-fit:contain" />
          <div style="width:360px;max-width:100%;margin:0 auto;border-top:1px solid #333;padding-top:6px;font-size:11px;font-weight:bold">
            <div>CONTRATANTE / RAZÃO SOCIAL: ${safeLegalName}</div>${safeRepresentativeName ? `
            <div>REPRESENTANTE LEGAL: ${safeRepresentativeName}</div>` : ''}
          </div>
        </div>`
        : '';

    const htmlContent = `<!DOCTYPE html>
<html>
  <head>
    <title>Contrato Assinado - ${data.business.name}</title>
    <meta charset="utf-8" />
    <style>
      @page { size: A4; margin: 20mm; }
      body { font-family: 'Courier New', Courier, monospace; font-size: 11px; line-height: 1.5; color: #111; padding: 20px; background: #fff; }
      .header { text-align: center; border-bottom: 2px solid #3B0B14; padding-bottom: 15px; margin-bottom: 20px; }
      .header h1 { font-size: 18px; margin: 0; color: #3B0B14; font-family: Georgia, serif; }
      .header p { font-size: 11px; color: #666; margin: 5px 0 0 0; }
      .content { white-space: pre-wrap; word-wrap: break-word; background: #fcfcfc; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px; font-size: 11px; }
      .footer { margin-top: 30px; border-top: 1px solid #ddd; padding-top: 10px; font-size: 10px; color: #666; text-align: center; }
      @media print {
        body { padding: 0; background: #fff; }
        .content { border: none; background: transparent; padding: 0; }
      }
    </style>
  </head>
  <body>
    <div class="letterhead">
      <div class="header-logo">
        <div style="background: #3B0B14; padding: 18px 24px; border-radius: 10px 10px 0 0; border-bottom: 3px solid #C9A227; display: grid; grid-template-columns: 80px 1fr 80px; align-items: center;">
          <img src="/logoconexao_red.png" alt="Conexão Maçônica Logo" style="height: 52px; object-fit: contain;" />
          <div style="text-align: center;">
            <h1 style="color: #C9A227; font-size: 20pt; margin: 0; font-family: 'Georgia', serif; letter-spacing: 2px;">CONEXÃO MAÇÔNICA</h1>
            <h2 style="color: #fff; font-size: 9pt; margin: 4px 0 0 0; text-transform: uppercase; letter-spacing: 2px; font-weight: normal;">GUIA DE EMPRESAS E SERVIÇOS MAÇÔNICOS</h2>
          </div>
          <div style="width: 80px;"></div>
        </div>
        <div style="background: #f4efe8; border-top: 1px solid #3B0B14; border-bottom: 2px solid #3B0B14; padding: 12px; margin-top: 10px; font-family: 'Georgia', serif; font-weight: bold; font-size: 11pt; color: #3B0B14; text-align: center; text-transform: uppercase; letter-spacing: 1px;">
          CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE PUBLICIDADE E PRESENÇA COMERCIAL DIGITAL
        </div>
      </div>
    <div class="content">${safeText}</div>
    ${signatureBlock}
    <div class="footer">
      Documento gerado via Plataforma Conexão Maçônica em ${new Date().toLocaleDateString('pt-BR')} — Hash SHA-256: ${data.contract?.sha256_hash || 'Verificado'}
    </div>
    <script>
      window.onload = function() {
        window.print();
      };
    </script>
  </body>
</html>`;
    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const [targetStatus, setTargetStatus] = useState<'published' | 'suspended'>('suspended');
  const [statusJustification, setStatusJustification] = useState('');

  // Modal State para Alterar Reconhecimento
  const [showRecognitionModal, setShowRecognitionModal] = useState(false);
  const [targetRecognitionKey, setTargetRecognitionKey] = useState<
    'is_pedra_fundamental' | 'is_founder' | 'is_coluna_honra' | 'is_verified'
  >('is_pedra_fundamental');
  const [targetRecognitionValue, setTargetRecognitionValue] = useState(true);
  const [recognitionJustification, setRecognitionJustification] = useState('');

  // Modais de Vínculo Maçônico e Moderação de Conteúdo
  const [showMasonicModal, setShowMasonicModal] = useState(false);
  const [targetMasonicStatus, setTargetMasonicStatus] = useState<'verified' | 'rejected'>('verified');
  const [masonicJustification, setMasonicJustification] = useState('');

  // Modal de Serviço
  const [showServiceModal, setShowServiceModal] = useState(false);
  const [serviceMode, setServiceMode] = useState<'create' | 'edit'>('create');
  const [editingServiceId, setEditingServiceId] = useState<string | undefined>(undefined);
  const [serviceName, setServiceName] = useState('');
  const [serviceDesc, setServiceDesc] = useState('');
  const [servicePrice, setServicePrice] = useState('');
  const [serviceImageUrl, setServiceImageUrl] = useState('');
  const [uploadingServiceImage, setUploadingServiceImage] = useState(false);
  const [previewServiceImage, setPreviewServiceImage] = useState<{ url: string; title: string } | null>(null);

  // Modal de Benefício Fraterno
  const [showBenefitModal, setShowBenefitModal] = useState(false);
  const [benefitMode, setBenefitMode] = useState<'create' | 'edit'>('create');
  const [editingBenefitId, setEditingBenefitId] = useState<string | undefined>(undefined);
  const [benefitTitle, setBenefitTitle] = useState('');
  const [benefitDesc, setBenefitDesc] = useState('');
  const [benefitDiscount, setBenefitDiscount] = useState<number | ''>('');
  const [benefitExternalUrl, setBenefitExternalUrl] = useState('');

  // Modal de Mídia (Logo, Capa, Galeria)
  const [showMediaModal, setShowMediaModal] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    kind: 'media' | 'service' | 'benefit' | 'event' | 'post';
    id: string;
    label: string;
  } | null>(null);
  const [mediaMode, setMediaMode] = useState<'update_logo' | 'update_cover' | 'add_gallery' | 'update_gallery_title'>('add_gallery');
  const [editingMediaId, setEditingMediaId] = useState<string | undefined>(undefined);
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaTitleInput, setMediaTitleInput] = useState('');
  const [businessVideoUrl, setBusinessVideoUrl] = useState(initialData.business_video?.url || '');
  const [savingBusinessVideo, setSavingBusinessVideo] = useState(false);

  // Travar o scroll da página de fundo quando qualquer modal estiver aberto
  useEffect(() => {
    const isAnyModalOpen =
      showServiceModal ||
      showBenefitModal ||
      showMediaModal ||
      showMasonicModal ||
      showMasonicUpsertModal ||
      Boolean(pendingDelete);

    if (isAnyModalOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [showServiceModal, showBenefitModal, showMediaModal, showMasonicModal, showMasonicUpsertModal, pendingDelete]);

  const handleBusinessVideo = async (remove = false) => {
    setSavingBusinessVideo(true);
    setMessage(null);
    const res = await manageAdminMediaAction(data.business.id, remove ? 'delete_video' : 'set_video', { url: businessVideoUrl });
    if (res.success) {
      setData((current) => ({
        ...current, business_video: remove ? undefined : {
          id: current.business_video?.id || 'video', url: businessVideoUrl.trim(), title: 'Vídeo institucional',
        }
      }));
      if (remove) setBusinessVideoUrl('');
      setMessage({ type: 'success', text: remove ? 'Vídeo institucional removido.' : 'Vídeo institucional salvo.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Não foi possível atualizar o vídeo.' });
    }
    setSavingBusinessVideo(false);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;
    setUploadingAvatar(true);
    try {
      // Otimização e compressão de imagem no cliente (WebP 800px max)
      const file = await compressImageOnClient(rawFile, 800, 0.85);

      const formData = new FormData();
      formData.append('businessId', data.business.id);
      formData.append('file', file);
      const res = await uploadAdminResponsibleAvatarAction(formData);

      if (res.success && res.url) {
        setRespAvatarUrl(res.url);
        setData((current) => ({
          ...current,
          owner: { ...current.owner, avatar_url: res.url },
        }));
        setMessage({ type: 'success', text: 'Foto do responsável enviada e salva com sucesso.' });
      } else {
        setMessage({ type: 'error', text: res.error || 'Erro ao enviar foto do empresário.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Falha ao processar arquivo.' });
    } finally {
      setUploadingAvatar(false);
    }
  };


  // Handler para Salvar Cadastro (Aba Cadastro)
  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingForm(true);
    setMessage(null);
    try {
      const res = await updateAdminBusinessDetailsAction(data.business.id, {
        name,
        slug,
        legal_name: legalName,
        short_description: shortDescription,
        search_keywords: searchKeywords,
        logo_background_color: data.business.logo_background_color,
        cnpj_cpf: cnpjCpf,
        phone,
        whatsapp,
        category_id: categoryId,
        category,
        secondary_category_ids: secondaryCategoryIds,
        email,
        website,
        instagram,
        facebook,
        linkedin,
        youtube,
        city,
        state,
        address,
        street,
        number: streetNumber,
        complement,
        neighborhood,
        postal_code: postalCode,
        latitude: parseCoordinate(latitudeText),
        longitude: parseCoordinate(longitudeText),
        description,
        responsible_name: respName,
        responsible_role: respRole,
        responsible_community_label: respCommunityLabel,
        responsible_whatsapp: respWhatsapp,
        responsible_avatar_url: respAvatarUrl,
      });

      if (res.success && res.data) {
        // Coordenadas que de fato ficaram gravadas (o servidor pode ter achado novas ou limpado as antigas).
        if (res.data.latitude !== undefined) {
          setLatitudeText(res.data.latitude != null ? String(res.data.latitude) : '');
          setLongitudeText(res.data.longitude != null ? String(res.data.longitude) : '');
        }
        if (res.data.coordinates_cleared) {
          setLocationHint({ ok: false, text: 'Endereço salvo, mas não encontramos as coordenadas do novo endereço. As antigas foram removidas para não apontar o lugar errado. Use "Localizar pelo endereço" ou digite a latitude e a longitude do Google Maps.' });
        } else if (res.data.geocode_precision && !['address', 'manual'].includes(res.data.geocode_precision)) {
          setLocationHint({ ok: false, text: 'Endereço salvo. As coordenadas foram encontradas de forma aproximada (rua, bairro, CEP ou cidade). Confira o ponto e, se precisar, ajuste a latitude e a longitude.' });
        } else if (res.data.geocode_precision === 'address') {
          setLocationHint({ ok: true, text: 'Endereço salvo e localizado no mapa.' });
        }
        const savedCnpj = res.data.cnpj_cpf || res.data.cnpj || cnpjCpf;
        setCnpjCpf(formatCpfCnpj(savedCnpj));
        setSlug(res.data.slug || slug);
        setData((prev) => ({
          ...prev,
          business: {
            ...prev.business,
            name: res.data.name,
            slug: res.data.slug || slug,
            legal_name: res.data.legal_name,
            short_description: res.data.short_description ?? shortDescription,
            logo_background_color: res.data.logo_background_color ?? prev.business.logo_background_color,
            cnpj_cpf: savedCnpj,
            phone: res.data.phone,

            whatsapp: res.data.whatsapp || whatsapp,
            category_id: res.data.category_id || categoryId,
            category: res.data.category,
            secondary_category_ids: res.data.secondary_category_ids || secondaryCategoryIds,
            secondary_categories: categoryOptions.filter((c) => (res.data.secondary_category_ids || secondaryCategoryIds).includes(c.id)),
            email: res.data.email,
            website: res.data.website,
            instagram: instagram,
            facebook: facebook,
            linkedin: linkedin,
            youtube: youtube,
            city: res.data.city,
            state: res.data.state,
            address: res.data.address,
            street: street.trim() || undefined,
            number: streetNumber.trim() || undefined,
            complement: complement.trim() || undefined,
            neighborhood: neighborhood.trim() || undefined,
            postal_code: postalCode || undefined,
            description: res.data.description,
            updated_at: res.data.updated_at,
          },
          owner: {
            ...(prev.owner || {}),
            id: res.data.responsible?.id || prev.owner?.id,
            full_name: res.data.responsible?.name ?? respName,
            business_role: res.data.responsible?.business_role ?? respRole,
            community_label: res.data.responsible?.community_label ?? respCommunityLabel,
            organization: res.data.responsible?.organization ?? prev.owner?.organization,
            whatsapp: res.data.responsible?.whatsapp ?? (respWhatsapp || undefined),
            avatar_url: res.data.responsible?.avatar_url ?? (respAvatarUrl || undefined),
          },
          audit_timeline: [
            {
              id: `t-${Date.now()}`,
              date: new Date().toISOString(),
              action: 'EDIÇÃO DE DADOS CADASTRAIS',
              description: `CNPJ: ${res.data.cnpj_cpf || 'N/A'}, Telefone: ${res.data.phone || 'N/A'}, Nome: ${res.data.name}`,
              performed_by: 'Admin Conexão',
            },
            ...prev.audit_timeline,
          ],
        }));
        setMessage({ type: 'success', text: 'Dados cadastrais da empresa salvos com sucesso no banco!' });
      } else {
        setMessage({ type: 'error', text: res.error || 'Falha ao salvar dados da empresa.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Erro inesperado ao salvar cadastro.' });
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!statusJustification.trim()) {
      setMessage({ type: 'error', text: 'Por favor, informe a justificativa da alteração de status.' });
      return;
    }
    setLoading(true);
    const res = await togglePublicationStatusAction(data.business.id, targetStatus, statusJustification);
    if (res.success) {
      setData((prev) => ({
        ...prev,
        business: { ...prev.business, publication_status: targetStatus },
        audit_timeline: [
          {
            id: `t-${Date.now()}`,
            date: new Date().toISOString(),
            action: targetStatus === 'suspended' ? 'SUSPENSÃO DE ANÚNCIO' : 'REATIVAÇÃO DE ANÚNCIO',
            description: statusJustification,
            performed_by: 'Admin Conexão',
          },
          ...prev.audit_timeline,
        ],
      }));
      setMessage({ type: 'success', text: `Status da empresa alterado para ${targetStatus === 'published' ? 'Publicada' : 'Suspensa'}.` });
      setShowStatusModal(false);
      setStatusJustification('');
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao alterar status.' });
    }
    setLoading(false);
  };

  const handleToggleRecognition = async () => {
    if (!recognitionJustification.trim()) {
      setMessage({ type: 'error', text: 'Por favor, informe a justificativa da concessão/revogação.' });
      return;
    }
    setLoading(true);
    const res = await toggleRecognitionAction(
      data.business.id,
      targetRecognitionKey,
      targetRecognitionValue,
      recognitionJustification
    );

    if (res.success) {
      setData((prev) => ({
        ...prev,
        business: { ...prev.business, [targetRecognitionKey]: targetRecognitionValue },
        audit_timeline: [
          {
            id: `t-${Date.now()}`,
            date: new Date().toISOString(),
            action: `ALTERAÇÃO DE RECONHECIMENTO (${targetRecognitionKey})`,
            description: recognitionJustification,
            performed_by: 'Admin Conexão',
          },
          ...prev.audit_timeline,
        ],
      }));
      setMessage({ type: 'success', text: 'Reconhecimento atualizado e auditado com sucesso.' });
      setShowRecognitionModal(false);
      setRecognitionJustification('');
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao alterar reconhecimento.' });
    }
    setLoading(false);
  };

  const handleVerifyMasonicLink = async (status: 'verified' | 'rejected') => {
    setLoading(true);
    setMessage(null);
    try {
      const res = await verifyAdminMasonicLinkAction(data.business.id, status, masonicJustification);
      if (res.success) {
        setData((prev) => ({
          ...prev,
          masonic_link_detail: prev.masonic_link_detail
            ? { ...prev.masonic_link_detail, status }
            : {
              id: `masonic-${Date.now()}`,
              organization_id: null,
              lodge_name: 'Loja Declarada / Registrada',
              potency: 'GLEB / GOB / GLMMG',
              link_type: 'Proprietário Ir∴',
              status,
              verified_at: status === 'verified' ? new Date().toISOString() : null,
              verified_by: null,
            },
          audit_timeline: [
            {
              id: `t-${Date.now()}`,
              date: new Date().toISOString(),
              action: status === 'verified' ? 'VERIFICAÇÃO DE VÍNCULO MAÇÔNICO' : 'REJEIÇÃO DE VÍNCULO MAÇÔNICO',
              description: masonicJustification || 'Status do vínculo alterado pelo Admin.',
              performed_by: 'Admin Conexão',
            },
            ...prev.audit_timeline,
          ],
        }));
        setMessage({ type: 'success', text: `Status do vínculo maçônico alterado para "${status === 'verified' ? 'Verificado' : 'Rejeitado'}".` });
        setShowMasonicModal(false);
      } else {
        setMessage({ type: 'error', text: res.error || 'Falha ao atualizar vínculo maçônico.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Erro inesperado.' });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const action = serviceMode === 'edit' ? 'update' : 'create';
      const res = await manageAdminServiceAction(data.business.id, action, {
        service_id: editingServiceId,
        name: serviceName,
        description: serviceDesc,
        price_info: servicePrice,
        image_url: serviceImageUrl || null,
      });
      if (res.success && res.data) {
        setData((prev) => {
          const exists = prev.services_items.some((item) => item.id === res.data!.id);
          const services = exists
            ? prev.services_items.map((item) => item.id === res.data!.id ? res.data! : item)
            : [...prev.services_items, res.data!];
          return {
            ...prev,
            services_items: services,
            content_summary: { ...prev.content_summary, services_count: services.length },
          };
        });
        setMessage({ type: 'success', text: 'Serviço salvo com sucesso!' });
        setShowServiceModal(false);
      } else {
        setMessage({ type: 'error', text: res.error || 'Erro ao salvar serviço.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Erro ao salvar serviço.' });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleServiceActive = async (serviceId: string, currentActive: boolean) => {
    setLoading(true);
    setMessage(null);
    const res = await manageAdminServiceAction(data.business.id, 'toggle_active', {
      service_id: serviceId,
      is_active: !currentActive,
    });
    if (res.success) {
      setData((prev) => ({
        ...prev,
        services_items: prev.services_items.map((s) => (s.id === serviceId ? { ...s, is_active: !currentActive } : s)),
      }));
      setMessage({ type: 'success', text: `Visibilidade operacional do serviço alterada para ${!currentActive ? 'Ativo' : 'Inativo'}.` });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao alterar visibilidade.' });
    }
    setLoading(false);
  };

  const handleMoveService = async (serviceId: string, direction: 'up' | 'down') => {
    setLoading(true);
    setMessage(null);
    const res = await manageAdminServiceAction(data.business.id, direction === 'up' ? 'move_up' : 'move_down', { service_id: serviceId });
    if (res.success) {
      setData((prev) => {
        const items = [...prev.services_items];
        const index = items.findIndex((s) => s.id === serviceId);
        const target = direction === 'up' ? index - 1 : index + 1;
        if (index >= 0 && target >= 0 && target < items.length) {
          [items[index], items[target]] = [items[target]!, items[index]!];
        }
        return { ...prev, services_items: items.map((s, i) => ({ ...s, display_order: i + 1 })) };
      });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao reordenar serviço.' });
    }
    setLoading(false);
  };

  const [certDraftFile, setCertDraftFile] = useState<File | null>(null);
  const [certDraftPreview, setCertDraftPreview] = useState<string | null>(null);
  const [certDraftZoom, setCertDraftZoom] = useState(100);
  const certSavingRef = useRef(false);

  useEffect(() => {
    if (!certDraftFile) {
      setCertDraftPreview(null);
      return;
    }
    const url = URL.createObjectURL(certDraftFile);
    setCertDraftPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [certDraftFile]);

  const handleSaveCertificationZoom = async (certificationId: string, zoom: number) => {
    setMessage(null);
    const res = await updateAdminBusinessCertificationZoomAction(data.business.id, certificationId, zoom);
    if (res.success) {
      setData((prev) => ({
        ...prev,
        certifications_items: (prev.certifications_items || []).map((c) =>
          c.id === certificationId ? { ...c, zoom_percent: res.zoom_percent ?? zoom } : c
        ),
      }));
      setMessage({ type: 'success', text: 'Zoom da certificação atualizado.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao ajustar o zoom.' });
    }
  };

  const handleUploadCertification = async (file: File | null | undefined, zoom = 100) => {
    if (!file || certSavingRef.current) return;
    certSavingRef.current = true;
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('businessId', data.business.id);
      formData.append('file', file);
      formData.append('zoom', String(zoom));
      const res = await uploadAdminBusinessCertificationAction(formData);
      if (res.success && res.item) {
        setData((prev) => {
          const existing = prev.certifications_items || [];
          const alreadyInList = existing.some((c) => c.id === res.item!.id);
          return {
            ...prev,
            certifications_items: alreadyInList
              ? existing.map((c) => (c.id === res.item!.id ? res.item! : c))
              : [...existing, res.item!],
          };
        });
        setCertDraftFile(null);
        setCertDraftZoom(100);
        setMessage({
          type: 'success',
          text: res.deduplicated
            ? 'Esta certificação já estava cadastrada e foi mantida sem duplicidade.'
            : 'Certificação adicionada ao cabeçalho e ao card de selos da empresa.',
        });
      } else {
        setMessage({ type: 'error', text: res.error || 'Erro ao enviar certificação.' });
      }
    } finally {
      certSavingRef.current = false;
      setLoading(false);
    }
  };

  const handleReplaceCertification = async (certificationId: string, file: File | null | undefined) => {
    if (!file || certSavingRef.current) return;
    certSavingRef.current = true;
    setLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('businessId', data.business.id);
      formData.append('certificationId', certificationId);
      formData.append('file', file);
      const res = await replaceAdminBusinessCertificationAction(formData);
      if (res.success && res.item) {
        setData((prev) => ({
          ...prev,
          certifications_items: (prev.certifications_items || []).map((c) =>
            c.id === certificationId ? res.item! : c
          ),
        }));
        setMessage({ type: 'success', text: 'Logo da certificação atualizada com sucesso.' });
      } else {
        setMessage({ type: 'error', text: res.error || 'Erro ao substituir certificação.' });
      }
    } finally {
      certSavingRef.current = false;
      setLoading(false);
    }
  };

  const handleDeleteCertification = async (certificationId: string) => {
    if (!window.confirm('Remover esta certificação da página da empresa?')) return;
    setLoading(true);
    setMessage(null);
    const res = await deleteAdminBusinessCertificationAction(data.business.id, certificationId);
    if (res.success) {
      setData((prev) => ({
        ...prev,
        certifications_items: (prev.certifications_items || []).filter((c) => c.id !== certificationId),
      }));
      setMessage({ type: 'success', text: 'Certificação removida.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao remover certificação.' });
    }
    setLoading(false);
  };

  const handleDeleteService = async (serviceId: string) => {
    setLoading(true);
    setMessage(null);
    const res = await manageAdminServiceAction(data.business.id, 'delete', { service_id: serviceId });
    if (res.success) {
      setData((prev) => ({
        ...prev,
        services_items: prev.services_items.filter((s) => s.id !== serviceId),
      }));
      setMessage({ type: 'success', text: 'Serviço excluído do banco de dados.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao excluir serviço.' });
    }
    setLoading(false);
  };

  const handleSaveBenefit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const action = benefitMode === 'edit' ? 'update' : 'create';
      const res = await manageAdminBenefitAction(data.business.id, action, {
        benefit_id: editingBenefitId,
        title: benefitTitle,
        description: benefitDesc,
        discount_percentage:
          benefitDiscount === '' || Number(benefitDiscount) <= 0 ? null : Number(benefitDiscount),
        external_url: benefitExternalUrl.trim() || null,
      });
      if (res.success && res.data) {
        setData((prev) => {
          const exists = prev.benefits_items.some((item) => item.id === res.data!.id);
          const benefits = exists
            ? prev.benefits_items.map((item) => item.id === res.data!.id ? res.data! : item)
            : [...prev.benefits_items, res.data!];
          return {
            ...prev,
            benefits_items: benefits,
            content_summary: { ...prev.content_summary, benefits_count: benefits.length },
          };
        });
        setMessage({ type: 'success', text: 'Benefício fraterno salvo com sucesso!' });
        setShowBenefitModal(false);
      } else {
        setMessage({ type: 'error', text: res.error || 'Erro ao salvar benefício.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Erro ao salvar benefício.' });
    } finally {
      setLoading(false);
    }
  };

  const handleToggleBenefitActive = async (benefitId: string, currentActive: boolean) => {
    setLoading(true);
    setMessage(null);
    const res = await manageAdminBenefitAction(data.business.id, 'toggle_active', {
      benefit_id: benefitId,
      is_active: !currentActive,
    });
    if (res.success) {
      setData((prev) => ({
        ...prev,
        benefits_items: prev.benefits_items.map((b) => (b.id === benefitId ? { ...b, is_active: !currentActive } : b)),
      }));
      setMessage({ type: 'success', text: `Visibilidade operacional do benefício alterada para ${!currentActive ? 'Ativo' : 'Inativo'}.` });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao alterar visibilidade.' });
    }
    setLoading(false);
  };

  const handleDeleteBenefit = async (benefitId: string) => {
    setLoading(true);
    setMessage(null);
    const res = await manageAdminBenefitAction(data.business.id, 'delete', { benefit_id: benefitId });
    if (res.success) {
      setData((prev) => ({
        ...prev,
        benefits_items: prev.benefits_items.filter((b) => b.id !== benefitId),
      }));
      setMessage({ type: 'success', text: 'Benefício fraterno excluído do banco de dados.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao excluir benefício.' });
    }
    setLoading(false);
  };

  // Handlers de Eventos
  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim() || !eventStartsAt) {
      setMessage({ type: 'error', text: 'Por favor, informe o título e a data de início do evento.' });
      return;
    }
    setLoading(true);
    const res = await upsertBusinessEventAction({
      id: editingEventId || undefined,
      tenantId: data.business.tenant_id,
      businessId: data.business.id,
      title: eventTitle,
      description: eventDesc,
      startsAt: new Date(eventStartsAt).toISOString(),
      endsAt: eventEndsAt ? new Date(eventEndsAt).toISOString() : undefined,
      locationName: eventLocation,
      coverImageUrl: eventCoverUrl || undefined,
      publicationStatus: eventStatus,
    });

    if (res.success && res.data) {
      const savedEv = res.data as any;
      setData((prev) => {
        const exists = prev.events_items.some((ev) => ev.id === savedEv.id);
        const updatedItems = exists
          ? prev.events_items.map((ev) => (ev.id === savedEv.id ? savedEv : ev))
          : [savedEv, ...prev.events_items];
        return {
          ...prev,
          events_items: updatedItems,
          content_summary: {
            ...prev.content_summary,
            events_count: updatedItems.filter((e) => e.publication_status === 'published').length,
          },
        };
      });
      setMessage({ type: 'success', text: `Evento ${eventMode === 'create' ? 'cadastrado' : 'atualizado'} com sucesso!` });
      setShowEventModal(false);
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao salvar evento.' });
    }
    setLoading(false);
  };

  const handleDeleteEvent = async (eventId: string) => {
    setLoading(true);
    const res = await deleteBusinessEventAction({ eventId, businessId: data.business.id });
    if (res.success) {
      setData((prev) => {
        const updated = prev.events_items.filter((e) => e.id !== eventId);
        return {
          ...prev,
          events_items: updated,
          content_summary: {
            ...prev.content_summary,
            events_count: updated.filter((e) => e.publication_status === 'published').length,
          },
        };
      });
      setMessage({ type: 'success', text: 'Evento excluído com sucesso.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao excluir evento.' });
    }
    setLoading(false);
  };

  // Handlers de Posts / Novidades
  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postTitle.trim() || !postContent.trim()) {
      setMessage({ type: 'error', text: 'Por favor, informe o título e o conteúdo da publicação.' });
      return;
    }
    setLoading(true);
    const res = await upsertBusinessPostAction({
      id: editingPostId || undefined,
      tenantId: data.business.tenant_id,
      businessId: data.business.id,
      title: postTitle,
      summary: postSummary,
      content: postContent,
      publicationStatus: postStatus,
    });

    if (res.success && res.data) {
      const savedPost = res.data as any;
      setData((prev) => {
        const exists = prev.posts_items.some((p) => p.id === savedPost.id);
        const updatedItems = exists
          ? prev.posts_items.map((p) => (p.id === savedPost.id ? savedPost : p))
          : [savedPost, ...prev.posts_items];
        return {
          ...prev,
          posts_items: updatedItems,
        };
      });
      setMessage({ type: 'success', text: `Publicação ${postMode === 'create' ? 'cadastrada' : 'atualizada'} com sucesso!` });
      setShowPostModal(false);
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao salvar publicação.' });
    }
    setLoading(false);
  };

  const handleDeletePost = async (postId: string) => {
    setLoading(true);
    const res = await deleteBusinessPostAction({ postId, businessId: data.business.id });
    if (res.success) {
      setData((prev) => ({
        ...prev,
        posts_items: prev.posts_items.filter((p) => p.id !== postId),
      }));
      setMessage({ type: 'success', text: 'Publicação excluída com sucesso.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao excluir publicação.' });
    }
    setLoading(false);
  };

  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number; percentage: number; stepLabel: string } | null>(null);
  const [imageOffsetY, setImageOffsetY] = useState(50);
  const [imageZoom, setImageZoom] = useState(1.0);
  const [imageFitMode, setImageFitMode] = useState<'cover' | 'contain'>('cover');
  const [imageBackgroundColor, setImageBackgroundColor] = useState(data.business.logo_background_color || '#ffffff');
  const [selectedFileForCrop, setSelectedFileForCrop] = useState<File | null>(null);

  // Capa: escolher o arquivo só MOSTRA uma prévia local. O envio e a gravação acontecem apenas em "Salvar Mídia" (sem arquivos órfãos ao cancelar).
  const coverPreviewUrlRef = useRef<string | null>(null);
  const clearCoverLocalPreview = () => {
    if (coverPreviewUrlRef.current) {
      URL.revokeObjectURL(coverPreviewUrlRef.current);
      coverPreviewUrlRef.current = null;
    }
  };
  useEffect(() => {
    if (!showMediaModal) {
      clearCoverLocalPreview();
      setSelectedFileForCrop(null);
    }
  }, [showMediaModal]);
  useEffect(() => () => clearCoverLocalPreview(), []);

  const handleSelectCoverFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setMessage({ type: 'error', text: 'Use uma imagem PNG, JPG ou WebP.' });
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setMessage({ type: 'error', text: `O arquivo "${file.name}" excede o limite máximo de 15MB.` });
      return;
    }
    clearCoverLocalPreview();
    const url = URL.createObjectURL(file);
    coverPreviewUrlRef.current = url;
    setSelectedFileForCrop(file);
    setMediaUrlInput(url);
    setMessage({ type: 'success', text: 'Imagem escolhida. Ela só será enviada e gravada quando você clicar em "Salvar Mídia".' });
  };

  const reprocessSelectedImage = (backgroundColor: string) => {
    // Na capa a cor é só uma configuração (não é incorporada ao arquivo): nada a reprocessar nem enviar.
    if (!selectedFileForCrop || mediaMode === 'update_cover') return;
    void handleAdminFileUpload(
      { target: { files: [selectedFileForCrop] } } as unknown as React.ChangeEvent<HTMLInputElement>,
      undefined,
      undefined,
      backgroundColor
    );
  };

  const handlePickImageBackground = async () => {
    const EyeDropperCtor = (window as typeof window & {
      EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
    }).EyeDropper;

    if (!EyeDropperCtor) {
      setMessage({ type: 'error', text: 'O conta-gotas não é suportado neste navegador. Use o seletor de cor.' });
      return;
    }

    try {
      const { sRGBHex } = await new EyeDropperCtor().open();
      setImageBackgroundColor(sRGBHex);
      reprocessSelectedImage(sRGBHex);
    } catch {
      // O navegador rejeita a promessa quando o usuário cancela o conta-gotas.
    }
  };

  const handleAdminFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    customOffsetY?: number,
    customZoom?: number,
    customBackgroundColor?: string
  ) => {
    const files = Array.from(e.target.files || (selectedFileForCrop ? [selectedFileForCrop] : []));
    if (files.length === 0) return;

    for (const f of files) {
      if (f.size > 15 * 1024 * 1024) {
        setMessage({ type: 'error', text: `O arquivo "${f.name}" excede o limite máximo de 15MB.` });
        return;
      }
    }

    const offsetYToUse = customOffsetY !== undefined ? customOffsetY : imageOffsetY;
    const zoomToUse = customZoom !== undefined ? customZoom : imageZoom;

    setUploadingFile(true);
    setMessage(null);

    try {
      const assetType = mediaMode === 'update_logo' ? 'logo' : mediaMode === 'update_cover' ? 'cover' : 'gallery';

      if (assetType === 'gallery' && files.length > 1) {
        let successCount = 0;
        const newMediaItems: AdminBusiness360DTO['gallery_items'] = [];
        const total = files.length;

        for (let i = 0; i < total; i++) {
          const rawFile = files[i];
          if (!rawFile) continue;

          setUploadProgress({
            current: i + 1,
            total,
            percentage: Math.round(((i + 0.2) / total) * 100),
            stepLabel: `Otimizando foto ${i + 1} de ${total}...`,
          });

          // Compress image client-side to WebP with position framing and zoom
          const file = await compressImageOnClient(
            rawFile,
            1920,
            0.82,
            offsetYToUse / 100,
            imageFitMode,
            zoomToUse,
            ['update_logo', 'update_cover'].includes(mediaMode)
              ? (customBackgroundColor || imageBackgroundColor)
              : undefined
          );

          setUploadProgress({
            current: i + 1,
            total,
            percentage: Math.round(((i + 0.7) / total) * 100),
            stepLabel: `Enviando foto ${i + 1} de ${total} ao Storage...`,
          });

          const formData = new FormData();
          formData.append('file', file);
          formData.append('businessId', data.business.id);
          formData.append('assetType', 'gallery');

          const res = await uploadAdminBusinessAssetAction(formData);
          if (res.success && res.url && res.media) {
            successCount++;
            newMediaItems.push(res.media);
          }

          setUploadProgress({
            current: i + 1,
            total,
            percentage: Math.round(((i + 1) / total) * 100),
            stepLabel: `Foto ${i + 1} enviada com sucesso!`,
          });
        }

        if (newMediaItems.length > 0) {
          setData((prev) => ({
            ...prev,
            gallery_items: [...prev.gallery_items, ...newMediaItems],
          }));
          setMessage({
            type: 'success',
            text: `${successCount} fotos otimizadas e adicionadas à galeria com sucesso!`,
          });
          setShowMediaModal(false);
        } else {
          setMessage({ type: 'error', text: 'Falha ao processar upload das fotos.' });
        }
      } else {
        const rawFile = files[0];
        if (!rawFile) return;

        setSelectedFileForCrop(rawFile);

        setUploadProgress({
          current: 1,
          total: 1,
          percentage: 30,
          stepLabel: 'Otimizando e enquadrando imagem no navegador...',
        });

        // Para a capa (update_cover), enviamos a imagem limpa otimizada em WebP e aplicamos/persistimos
        // o enquadramento (zoom, posição vertical, modo contain/cover e cor de fundo) via atributos da empresa,
        // evitando duplo zoom e permitindo re-enquadrar capas já salvas sem reenviar arquivo.
        const isCoverMode = mediaMode === 'update_cover';
        const file = await compressImageOnClient(
          rawFile,
          1920,
          0.82,
          isCoverMode ? 0.5 : offsetYToUse / 100,
          isCoverMode ? 'cover' : imageFitMode,
          isCoverMode ? 1.0 : zoomToUse,
          mediaMode === 'update_logo'
            ? (customBackgroundColor || imageBackgroundColor)
            : undefined
        );

        setUploadProgress({
          current: 1,
          total: 1,
          percentage: 75,
          stepLabel: 'Enviando imagem ao Storage...',
        });

        const formData = new FormData();
        formData.append('file', file);
        formData.append('businessId', data.business.id);
        formData.append('assetType', assetType);
        if (mediaTitleInput) formData.append('title', mediaTitleInput);

        const res = await uploadAdminBusinessAssetAction(formData);

        setUploadProgress({
          current: 1,
          total: 1,
          percentage: 100,
          stepLabel: 'Upload concluído!',
        });

        if (res.success && res.url) {
          setMediaUrlInput(res.url);
          if (mediaMode === 'add_gallery' && res.media) {
            setData((prev) => ({
              ...prev,
              gallery_items: [...prev.gallery_items, res.media!],
            }));
            setMessage({ type: 'success', text: 'Foto otimizada e adicionada com sucesso à galeria!' });
            setShowMediaModal(false);
          } else {
            setMessage({ type: 'success', text: 'Imagem otimizada e enviada com sucesso! Clique em "Salvar Mídia" para confirmar.' });
          }
        } else {
          setMessage({ type: 'error', text: res.error || 'Falha ao realizar upload da imagem.' });
        }
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Erro ao processar upload de arquivos de imagem.' });
    } finally {
      setUploadingFile(false);
      setUploadProgress(null);
    }
  };

  const handleSaveMedia = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      let normalizedMediaUrl = mediaUrlInput.trim();
      if (mediaMode === 'update_cover' && selectedFileForCrop) {
        setUploadingFile(true);
        try {
          const optimized = await compressImageOnClient(selectedFileForCrop, 1920, 0.82, 0.5, 'cover', 1.0, undefined);
          const fd = new FormData();
          fd.append('file', optimized);
          fd.append('businessId', data.business.id);
          fd.append('assetType', 'cover');
          if (mediaTitleInput) fd.append('title', mediaTitleInput);
          const up = await uploadAdminBusinessAssetAction(fd);
          if (!up.success || !up.url) {
            setMessage({ type: 'error', text: up.error || 'Falha ao enviar a imagem da capa. Nada foi salvo.' });
            return;
          }
          normalizedMediaUrl = up.url;
          setMediaUrlInput(up.url);
          setSelectedFileForCrop(null);
          clearCoverLocalPreview();
        } finally {
          setUploadingFile(false);
        }
      }
      const res = await manageAdminMediaAction(data.business.id, mediaMode, {
        media_id: editingMediaId,
        url: normalizedMediaUrl,
        title: mediaTitleInput,
        logo_background_color: mediaMode === 'update_logo' ? imageBackgroundColor : undefined,
        logo_offset_y: mediaMode === 'update_logo' ? imageOffsetY : undefined,
        logo_zoom: mediaMode === 'update_logo' ? imageZoom : undefined,
        logo_fit_mode: mediaMode === 'update_logo' ? imageFitMode : undefined,
        cover_offset_y: mediaMode === 'update_cover' ? imageOffsetY : undefined,
        cover_zoom: mediaMode === 'update_cover' ? imageZoom : undefined,
        cover_fit_mode: mediaMode === 'update_cover' ? imageFitMode : undefined,
        cover_background_color: mediaMode === 'update_cover' ? imageBackgroundColor : undefined,
      });
      if (res.success) {
        if (mediaMode === 'update_logo') {
          setData((prev) => ({
            ...prev,
            business: {
              ...prev.business,
              logo_url: normalizedMediaUrl,
              logo_background_color: imageBackgroundColor,
              logo_offset_y: imageOffsetY,
              logo_zoom: imageZoom,
              logo_fit_mode: imageFitMode,
            },
          }));
        } else if (mediaMode === 'update_cover') {
          setData((prev) => ({
            ...prev,
            business: {
              ...prev.business,
              cover_url: normalizedMediaUrl,
              cover_offset_y: imageOffsetY,
              cover_zoom: imageZoom,
              cover_fit_mode: imageFitMode,
              cover_background_color: imageBackgroundColor,
            },
            cover_item: {
              id: prev.cover_item?.id || 'cover-0',
              url: normalizedMediaUrl,
              title: mediaTitleInput || prev.cover_item?.title || 'Imagem de Capa',
            },
          }));
        } else if (mediaMode === 'add_gallery' && res.media) {
          setData((prev) => ({
            ...prev,
            gallery_items: [...prev.gallery_items, res.media!],
          }));
        } else if (mediaMode === 'update_gallery_title' && editingMediaId) {
          setData((prev) => ({
            ...prev,
            gallery_items: prev.gallery_items.map((item) =>
              item.id === editingMediaId ? (res.media || { ...item, title: mediaTitleInput || null }) : item
            ),
          }));
        }
        setMessage({ type: 'success', text: 'Mídia salva com sucesso!' });
        setShowMediaModal(false);
      } else {
        setMessage({ type: 'error', text: res.error || 'Erro ao salvar mídia.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Erro ao salvar mídia.' });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteMedia = async (mediaId: string) => {
    setLoading(true);
    setMessage(null);
    const res = await manageAdminMediaAction(data.business.id, 'delete_media', { media_id: mediaId });
    if (res.success) {
      setData((prev) => ({
        ...prev,
        gallery_items: prev.gallery_items.filter((m) => m.id !== mediaId),
      }));
      setMessage({ type: 'success', text: 'Foto excluída com sucesso do banco e do armazenamento.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Erro ao excluir foto.' });
    }
    setLoading(false);
  };

  const handleReorderMedia = async (mediaId: string, direction: 'up' | 'down') => {
    setLoading(true);
    setMessage(null);
    const res = await manageAdminMediaAction(data.business.id, 'reorder_gallery', { media_id: mediaId, direction });
    if (res.success) {
      setData((prev) => {
        const items = [...prev.gallery_items].sort((a, b) => a.display_order - b.display_order);
        const currentIndex = items.findIndex((item) => item.id === mediaId);
        const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
        if (currentIndex < 0 || targetIndex < 0 || targetIndex >= items.length) return prev;
        const currentOrder = items[currentIndex]!.display_order;
        items[currentIndex] = { ...items[currentIndex]!, display_order: items[targetIndex]!.display_order };
        items[targetIndex] = { ...items[targetIndex]!, display_order: currentOrder };
        items.sort((a, b) => a.display_order - b.display_order);
        return { ...prev, gallery_items: items };
      });
      setMessage({ type: 'success', text: 'Ordem da galeria atualizada.' });
    } else {
      setMessage({ type: 'error', text: res.error || 'Não foi possível alterar a ordem da foto.' });
    }
    setLoading(false);
  };

  const confirmPendingDelete = async () => {
    const target = pendingDelete;
    if (!target) return;
    setPendingDelete(null);
    if (target.kind === 'media') await handleDeleteMedia(target.id);
    else if (target.kind === 'service') await handleDeleteService(target.id);
    else if (target.kind === 'benefit') await handleDeleteBenefit(target.id);
    else if (target.kind === 'event') await handleDeleteEvent(target.id);
    else await handleDeletePost(target.id);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 text-left pb-24 lg:pb-6">
      {/* NAVEGAÇÃO E HEADER */}
      <div className="flex items-center justify-between border-b border-stone-200 pb-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/empresas"
            className="p-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#3B0B14] text-[#C9A227] font-bold text-[10px] uppercase tracking-wider">
                Prontuário 360º de Gestão
              </span>
              <span className="text-xs text-stone-500 font-mono">ID: {data.business.id}</span>
            </div>
            <h1 className="text-2xl font-serif font-bold text-stone-900 mt-0.5">
              {data.business.name}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            href={`/admin/empresas/${data.business.id}/contratacao`}
            className="px-3.5 py-2 bg-[#3B0B14] hover:bg-[#4B161B] text-[#C9A227] font-bold text-xs rounded-xl border border-[#C9A227]/40 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <FileText className="w-4 h-4" />
            <span>Acompanhar ativação</span>
          </Link>
          <Link
            href={`/guia/${data.business.slug || data.business.id}?preview=true`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs rounded-xl border border-stone-300 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="Visualizar o anúncio no Guia em modo de pré-visualização e aprovação"
          >
            <Eye className="w-4 h-4 text-[#C9A227]" />
            <span>Pré-visualizar para Aprovação</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </Link>
          <button
            type="button"
            onClick={handleCopyPreviewLink}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer shadow-xs ${
              copiedPreviewLink
                ? 'bg-emerald-700 text-white border-emerald-600'
                : 'bg-white hover:bg-stone-50 text-stone-800 border-stone-300'
            }`}
            title="Copiar link completo de pré-visualização para envio ao cliente via WhatsApp ou e-mail"
          >
            {copiedPreviewLink ? <Check className="w-4 h-4 text-emerald-200 stroke-[3]" /> : <Copy className="w-4 h-4 text-[#C9A227]" />}
            <span>{copiedPreviewLink ? 'Copiado!' : 'Copiar Link de Aprovação'}</span>
          </button>
          {smartImportEnabled && (
            <button
              type="button"
              onClick={() => setSmartImportOpen(true)}
              className="px-3.5 py-2 font-bold text-xs rounded-xl border border-[#C9A227]/60 bg-[#4B161B] hover:bg-[#301015] text-white transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <FolderUp className="w-4 h-4 text-[#C9A227]" />
              <span>Importação inteligente</span>
            </button>
          )}
        </div>
      </div>

      {smartImportEnabled && (
        <SmartImportModal
          isOpen={smartImportOpen}
          onClose={() => setSmartImportOpen(false)}
          businessId={data.business.id}
          businessName={data.business.name}
          excelEnabled={smartImportExcelEnabled}
          onImportCompleted={() => router.refresh()}
          existingContext={{
            businessId: data.business.id,
            businessName: data.business.name,
            planCode: data.business.plan_code || 'esquadro',
            hasLogo: Boolean(data.business.logo_url),
            existingLogoUrl: data.business.logo_url || null,
            hasCover: Boolean(data.cover_item?.url),
            existingCoverUrl: data.cover_item?.url || null,
            galleryCount: data.gallery_items.length,
            galleryLimit: data.subscription.entitlements.gallery_limit,
            servicesCount: data.services_items.length,
            servicesLimit: data.subscription.entitlements.services_limit,
            benefitsCount: data.benefits_items.length,
            benefitsLimit: data.subscription.entitlements.benefits_limit,
            certificationsEnabled: data.certifications_enabled,
            certificationsCount: (data.certifications_items || []).length,
            certificationsLimit: data.certifications_enabled ? 3 : 0,
            hasVideo: Boolean(data.business_video?.url),
          }}
        />
      )}

      {message && (
        <div
          role={message.type === 'error' ? 'alert' : 'status'}
          aria-live={message.type === 'error' ? 'assertive' : 'polite'}
          className={`fixed top-4 right-4 left-4 sm:left-auto z-[100] sm:w-full sm:max-w-md p-4 rounded-2xl text-sm font-bold flex items-start gap-3 shadow-2xl animate-in slide-in-from-top-2 fade-in ${message.type === 'success'
            ? 'bg-emerald-50 text-emerald-950 border border-emerald-400'
            : 'bg-rose-50 text-rose-950 border border-rose-400'
            }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
          )}
          <span className="flex-1 leading-relaxed">{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="shrink-0 rounded-lg p-0.5 opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-current"
            aria-label="Fechar mensagem"
          >
            <XCircle className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* 6.3: CARD DE APROVAÇÃO DO ANUNCIANTE CONFIRMADA                   */}
      {/* =================================================================== */}
      {data.client_approval?.approved_at && (
        <div
          className={`rounded-2xl border-2 p-5 shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-all ${
            data.business.publication_status === 'published'
              ? 'border-emerald-200 bg-emerald-50/80 text-emerald-950'
              : 'border-emerald-500 bg-gradient-to-r from-emerald-950 via-emerald-900 to-[#1e1014] text-white shadow-emerald-950/20'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                data.business.publication_status === 'published'
                  ? 'bg-emerald-100 border border-emerald-300 text-emerald-700'
                  : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-400'
              }`}
            >
              <CheckCircle2 className="w-6 h-6 stroke-[2.5]" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                    data.business.publication_status === 'published'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-400 text-stone-950'
                  }`}
                >
                  ✓ Aprovação do Anunciante Confirmada
                </span>
                <span
                  className={`text-xs font-semibold ${
                    data.business.publication_status === 'published' ? 'text-emerald-800' : 'text-emerald-300'
                  }`}
                >
                  {new Date(data.client_approval.approved_at).toLocaleString('pt-BR')}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-bold mt-1">
                {data.business.publication_status === 'published'
                  ? 'Esta página foi formalmente aprovada pelo cliente e está ativa no Guia'
                  : 'O cliente revisou e aprovou formalmente a página para publicação oficial'}
              </h3>
              <p
                className={`text-xs mt-0.5 ${
                  data.business.publication_status === 'published' ? 'text-emerald-900/80' : 'text-emerald-100/90'
                }`}
              >
                Aprovado por: <strong>{data.client_approval.approved_by || 'Anunciante Titular'}</strong>
                {data.client_approval.notes && (
                  <span className="block mt-1 italic opacity-90">
                    &quot;{data.client_approval.notes}&quot;
                  </span>
                )}
              </p>
            </div>
          </div>

          {data.business.publication_status !== 'published' && (
            <div className="flex items-center gap-2.5 shrink-0 w-full md:w-auto">
              <button
                type="button"
                disabled={!publicationGate.canPublish || isPublishing}
                onClick={handlePublishBusiness}
                className={`w-full md:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-bold transition shadow-lg ${
                  publicationGate.canPublish
                    ? 'bg-emerald-400 hover:bg-emerald-300 text-stone-950 cursor-pointer hover:scale-102 active:scale-98 font-black'
                    : 'bg-stone-700 text-stone-400 cursor-not-allowed'
                }`}
                title={
                  publicationGate.canPublish
                    ? 'Publicar a empresa imediatamente no Guia Conexão Maçônica'
                    : `Pendências: ${publicationGate.missing.join('; ')}`
                }
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin text-stone-950" />
                    <span>Publicando Anúncio...</span>
                  </>
                ) : (
                  <>
                    <Rocket className="h-4 w-4" />
                    <span>Publicar Oficialmente Agora</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 6.4: BANNER DE GOVERNANÇA DO PRONTUÁRIO 360                         */}
      {/* =================================================================== */}
      {(commercialStatus === 'pagamento_confirmado' ||
        commercialStatus === 'prontuario_em_configuracao' ||
        commercialStatus === 'pronto_para_publicar' ||
        commercialStatus === 'publicado') && (
          <div className="rounded-2xl border-2 border-stone-200 bg-white p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#3B0B14] text-white text-[10px] font-bold uppercase tracking-wider">
                    Prontuário 360
                  </span>
                  <span className="text-xs text-stone-500 font-semibold">
                    Status Comercial:{' '}
                    <strong className="text-stone-900">
                      {commercialStatus === 'pagamento_confirmado'
                        ? 'Pagamento Confirmado'
                        : commercialStatus === 'prontuario_em_configuracao'
                          ? 'Prontuário em Configuração'
                          : commercialStatus === 'pronto_para_publicar'
                            ? 'Pronto para Publicar'
                            : 'Publicado'}
                    </strong>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 mt-2 text-xs font-semibold">
                  <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${masonicLinkVerified ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-stone-600 bg-stone-50 border-stone-200'}`}>
                    {masonicLinkVerified ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Clock className="h-3.5 w-3.5" />}
                    {masonicLinkVerified ? 'Vínculo validado' : 'Vínculo pendente'}
                  </span>
                  <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${contractSigned ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-stone-600 bg-stone-50 border-stone-200'}`}>
                    {contractSigned ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Clock className="h-3.5 w-3.5" />}
                    {contractSigned ? 'Contrato assinado' : 'Assinatura pendente'}
                  </span>
                  <span className={`inline-flex items-center gap-1 border px-2.5 py-0.5 rounded-md ${paymentConfirmed ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-stone-600 bg-stone-50 border-stone-200'}`}>
                    {paymentConfirmed ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <Clock className="h-3.5 w-3.5" />}
                    {paymentConfirmed ? 'Pagamento confirmado' : 'Pagamento pendente'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {commercialStatus === 'pagamento_confirmado' && (
                  <button
                    type="button"
                    disabled={isUnlockingDossier}
                    onClick={handleUnlockDossierFrom360}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2.5 text-xs font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isUnlockingDossier ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Liberando Prontuário...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4 text-emerald-300" />
                        <span>Liberar Prontuário 360</span>
                      </>
                    )}
                  </button>
                )}

                {commercialStatus === 'prontuario_em_configuracao' && (
                  <button
                    type="button"
                    disabled={!readiness.ready || isAdvancingToReady}
                    onClick={handleAdvanceToReadyFrom360}
                    title={!readiness.ready ? `Itens pendentes: ${readiness.missing_labels.join(', ')}` : 'Concluir prontuário'}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition shadow-xs ${readiness.ready
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                      : 'bg-stone-200 text-stone-400 cursor-not-allowed'
                      }`}
                  >
                    {isAdvancingToReady ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Avançando...</span>
                      </>
                    ) : (
                      <>
                        <Check className="h-4 w-4 stroke-[3]" />
                        <span>Concluir Prontuário & Marcar como Pronto para Publicar</span>
                      </>
                    )}
                  </button>
                )}

                {commercialStatus === 'pronto_para_publicar' && (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 border border-blue-200 px-4 py-2 text-xs font-bold text-blue-900">
                    <CheckCircle2 className="h-4 w-4 text-blue-600" />
                    Pronto para Publicação (Aguardando Gate Final)
                  </span>
                )}
              </div>
            </div>

            {/* PAINEL PERMANENTE DE PRÉ-VISUALIZAÇÃO & APROVAÇÃO DO ANÚNCIO (SEMPRE VISÍVEL) */}
            <div className="rounded-xl border border-amber-200/90 bg-gradient-to-r from-amber-50/80 via-stone-50 to-emerald-50/50 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-serif font-bold text-xs text-stone-900 flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-[#C9A227]" />
                    <span>Pré-visualização do Anúncio para Aprovação</span>
                  </span>
                  <span className={`text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full ${
                    data.business.publication_status === 'published'
                      ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                      : 'bg-amber-100 text-amber-900 border border-amber-300'
                  }`}>
                    {data.business.publication_status === 'published' ? '✓ Online no Guia' : '👁️ Modo Prévia (Rascunho)'}
                  </span>
                </div>
                <p className="text-[11px] text-stone-600">
                  {data.business.publication_status === 'published'
                    ? 'O anúncio está público no Guia. Use os botões para conferir a visualização oficial ou copiar o link com modo de aprovação.'
                    : 'Visualize como o anúncio será renderizado no Guia antes da publicação ou copie o link com modo de aprovação para enviar ao anunciante via WhatsApp ou e-mail.'}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <Link
                  href={`/guia/${data.business.slug || data.business.id}?preview=true`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-stone-300 hover:border-[#C9A227] px-3.5 py-2 text-xs font-bold text-stone-800 hover:bg-stone-50 shadow-xs transition-all cursor-pointer"
                  title="Abrir pré-visualização do anúncio em nova aba"
                >
                  <Eye className="h-3.5 w-3.5 text-[#C9A227]" />
                  <span>Pré-visualizar para Aprovação</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-70" />
                </Link>

                <button
                  type="button"
                  onClick={handleCopyPreviewLink}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shadow-xs transition-all cursor-pointer ${
                    copiedPreviewLink
                      ? 'bg-emerald-700 text-white'
                      : 'bg-[#3B0B14] hover:bg-[#520f1c] text-[#C9A227] border border-[#C9A227]/40'
                  }`}
                  title="Copiar link de pré-visualização para enviar ao cliente via WhatsApp ou e-mail"
                >
                  {copiedPreviewLink ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : <Copy className="h-3.5 w-3.5 text-[#C9A227]" />}
                  <span>{copiedPreviewLink ? 'Link Copiado!' : 'Copiar Link de Aprovação'}</span>
                </button>
              </div>
            </div>

            {/* 6.4B: Checklist de Completude do Perfil Operacional */}
            {commercialStatus === 'prontuario_em_configuracao' && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-stone-700">
                    Etapa atual: <span className="text-[#3B0B14]">Configuração do anúncio</span>
                  </span>
                  <span className="font-mono text-stone-500">
                    Completude Obrigatória: <strong>{readiness.completion_percentage}%</strong>
                  </span>
                </div>

                {/* Grid do Checklist */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-xs">
                  <div className={`p-2.5 rounded-xl border flex flex-col justify-between ${readiness.details.logo ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-stone-50 border-stone-200 text-stone-600'}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">Logo</span>
                      {readiness.details.logo ? <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[3]" /> : <span className="h-2 w-2 rounded-full bg-rose-400" />}
                    </div>
                    <span className="text-[10px] text-stone-500 mt-1">{readiness.details.logo ? 'Preenchido' : 'Pendente'}</span>
                  </div>

                  <div className={`p-2.5 rounded-xl border flex flex-col justify-between ${readiness.details.nome ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-stone-50 border-stone-200 text-stone-600'}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">Nome Fantasia</span>
                      {readiness.details.nome ? <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[3]" /> : <span className="h-2 w-2 rounded-full bg-rose-400" />}
                    </div>
                    <span className="text-[10px] text-stone-500 mt-1">{readiness.details.nome ? 'Preenchido' : 'Pendente'}</span>
                  </div>

                  <div className={`p-2.5 rounded-xl border flex flex-col justify-between ${readiness.details.descricao ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-stone-50 border-stone-200 text-stone-600'}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">Descrição</span>
                      {readiness.details.descricao ? <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[3]" /> : <span className="h-2 w-2 rounded-full bg-rose-400" />}
                    </div>
                    <span className="text-[10px] text-stone-500 mt-1">{readiness.details.descricao ? 'Preenchido' : 'Pendente'}</span>
                  </div>

                  <div className={`p-2.5 rounded-xl border flex flex-col justify-between ${readiness.details.categoria ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-stone-50 border-stone-200 text-stone-600'}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">Categoria</span>
                      {readiness.details.categoria ? <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[3]" /> : <span className="h-2 w-2 rounded-full bg-rose-400" />}
                    </div>
                    <span className="text-[10px] text-stone-500 mt-1">{readiness.details.categoria ? 'Preenchido' : 'Pendente'}</span>
                  </div>

                  <div className={`p-2.5 rounded-xl border flex flex-col justify-between ${readiness.details.localizacao ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-stone-50 border-stone-200 text-stone-600'}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">Cidade / UF</span>
                      {readiness.details.localizacao ? <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[3]" /> : <span className="h-2 w-2 rounded-full bg-rose-400" />}
                    </div>
                    <span className="text-[10px] text-stone-500 mt-1">{readiness.details.localizacao ? 'Preenchido' : 'Pendente'}</span>
                  </div>

                  <div className={`p-2.5 rounded-xl border flex flex-col justify-between ${readiness.details.contato ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900' : 'bg-stone-50 border-stone-200 text-stone-600'}`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[11px]">Telefone/WhatsApp</span>
                      {readiness.details.contato ? <Check className="h-3.5 w-3.5 text-emerald-600 stroke-[3]" /> : <span className="h-2 w-2 rounded-full bg-rose-400" />}
                    </div>
                    <span className="text-[10px] text-stone-500 mt-1">{readiness.details.contato ? 'Preenchido' : 'Pendente'}</span>
                  </div>
                </div>

                {/* Status de Aviso */}
                {!readiness.ready ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold">Perfil ainda incompleto</strong>
                      <span>Faltam preencher: {readiness.missing_labels.join(', ')}. Utilize as abas abaixo (Cadastro, Conteúdo, etc.) para completar as informações.</span>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span><strong>Prontuário concluído ✓</strong> Todos os itens obrigatórios foram conferidos. Você já pode marcar o anúncio como <strong>Pronto para Publicar</strong>.</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Fase 7: Card de Revisão Final para Publicação */}
            {commercialStatus === 'pronto_para_publicar' && (
              <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-blue-950 flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-blue-700" />
                      <span>Revisão Final para Publicação</span>
                    </h4>
                    <p className="text-xs text-blue-700 mt-0.5">
                      Todos os requisitos contratuais, financeiros e operacionais devem ser rigorosamente validados antes da liberação do anúncio.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!publicationGate.canPublish || isPublishing}
                    onClick={handlePublishBusiness}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold transition shadow-sm ${publicationGate.canPublish
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                      : 'bg-stone-200 text-stone-400 cursor-not-allowed'
                      }`}
                  >
                    {isPublishing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Validando e Publicando...</span>
                      </>
                    ) : (
                      <>
                        <Globe className="h-4 w-4" />
                        <span>Publicar Empresa no Guia</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Lista dos 4 Pilares de Validação do Gate */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  <div className={`p-2.5 rounded-xl border flex items-center justify-between ${publicationGate.reasons.masonicLinkVerified ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                    <span className="font-medium">✓ Vínculo maçônico verificado</span>
                    {publicationGate.reasons.masonicLinkVerified ? <Check className="h-4 w-4 text-emerald-600 stroke-[3]" /> : <XCircle className="h-4 w-4 text-rose-600" />}
                  </div>

                  <div className={`p-2.5 rounded-xl border flex items-center justify-between ${publicationGate.reasons.contractSigned ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                    <span className="font-medium">✓ Contrato assinado</span>
                    {publicationGate.reasons.contractSigned ? <Check className="h-4 w-4 text-emerald-600 stroke-[3]" /> : <XCircle className="h-4 w-4 text-rose-600" />}
                  </div>

                  <div className={`p-2.5 rounded-xl border flex items-center justify-between ${publicationGate.reasons.paymentConfirmed ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                    <span className="font-medium">✓ Pagamento confirmado</span>
                    {publicationGate.reasons.paymentConfirmed ? <Check className="h-4 w-4 text-emerald-600 stroke-[3]" /> : <XCircle className="h-4 w-4 text-rose-600" />}
                  </div>

                  <div className={`p-2.5 rounded-xl border flex items-center justify-between ${publicationGate.reasons.profileReady ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'}`}>
                    <span className="font-medium">✓ Perfil obrigatório completo</span>
                    {publicationGate.reasons.profileReady ? <Check className="h-4 w-4 text-emerald-600 stroke-[3]" /> : <XCircle className="h-4 w-4 text-rose-600" />}
                  </div>
                </div>

                {!publicationGate.canPublish && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block font-bold">Publicação Bloqueada pelo Gate Final</strong>
                      <span>Pendências: {publicationGate.missing.join('; ')}. Complete os itens para habilitar a publicação.</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Fase 7: Card de Empresa Publicada / Gestão de Visibilidade */}
            {commercialStatus === 'publicado' && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-emerald-100 border border-emerald-300 flex items-center justify-center text-emerald-700 shrink-0">
                      <Globe className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-emerald-950">Empresa publicada com sucesso ✓</h4>
                        <span className={`text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full ${data.business.publication_status === 'published'
                          ? 'bg-emerald-200 text-emerald-900'
                          : 'bg-amber-200 text-amber-900'
                          }`}>
                          {data.business.publication_status === 'published' ? 'Online no Guia' : 'Rascunho (Despublicada)'}
                        </span>
                      </div>
                      <p className="text-xs text-emerald-700 mt-0.5">
                        {data.business.publication_status === 'published'
                          ? 'O anúncio está público e indexável para membros e visitantes.'
                          : 'A empresa concluiu todo o onboarding comercial, mas está temporariamente fora do ar como rascunho.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      href={`/guia/${data.business.slug || data.business.id}?preview=true`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shadow-sm transition-colors ${data.business.publication_status === 'published'
                        ? 'bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                        : 'bg-amber-50 border border-amber-300 text-amber-900 hover:bg-amber-100'
                        }`}
                      title="Pré-visualizar anúncio antes ou depois da publicação"
                    >
                      <Eye className="h-3.5 w-3.5 text-[#C9A227]" />
                      <span>{data.business.publication_status === 'published' ? 'Ver no Guia' : 'Pré-visualizar para Aprovação'}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/guia/${data.business.slug || data.business.id}?preview=true`;
                        navigator.clipboard.writeText(url);
                        setMessage({ type: 'success', text: 'Link de pré-visualização copiado! Envie ao anunciante para aprovação.' });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-stone-100 border border-stone-300 px-3 py-2 text-xs font-bold text-stone-700 hover:bg-stone-200 transition-colors cursor-pointer"
                      title="Copiar link de pré-visualização para enviar ao cliente via WhatsApp ou e-mail"
                    >
                      <Copy className="h-3.5 w-3.5 text-stone-600" />
                      <span>Copiar Link de Aprovação</span>
                    </button>

                    {data.business.publication_status === 'published' ? (
                      <button
                        type="button"
                        disabled={isUnpublishing}
                        onClick={handleUnpublishBusiness}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 border border-amber-300 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-200 disabled:opacity-50 cursor-pointer"
                      >
                        {isUnpublishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                        <span>Despublicar (Tornar Rascunho)</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={handlePublishBusiness}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 shadow-sm cursor-pointer"
                      >
                        {isPublishing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                        <span>Republicar no Guia</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

      {/* =================================================================== */}
      {/* TOPO EXECUTIVO DE RESPOSTA RÁPIDA                                   */}
      {/* =================================================================== */}
      <div className="bg-[#3B0B14] border border-[#C9A227]/50 rounded-2xl p-6 text-white shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-700/60 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-serif font-bold text-xl text-[#C9A227]">{data.business.name}</h2>
              {data.business.publication_status === 'published' ? (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-700 text-white font-extrabold text-[10px] uppercase">
                  ✓ Publicada
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-600 text-white font-extrabold text-[10px] uppercase">
                  {commercialStatus === 'publicado' ? 'Despublicada' : 'Rascunho'}
                </span>
              )}
            </div>
            <div className="text-xs text-stone-300 mt-1 flex items-center gap-1.5 flex-wrap">
              <span className="font-semibold text-white">{data.business.category}</span>
              {data.business.secondary_categories && data.business.secondary_categories.length > 0 && (
                <span className="text-[10px] text-stone-400" title={`Categorias secundárias: ${data.business.secondary_categories.map((c) => c.name).join(', ')}`}>
                  (+{data.business.secondary_categories.length} {data.business.secondary_categories.length === 1 ? 'secundária' : 'secundárias'})
                </span>
              )}
              <span>•</span>
              <span>Responsável: <strong className="text-white">{data.owner.full_name}</strong></span>
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] text-[#C9A227] font-bold">
                {data.owner.community_label || (isCunhada ? 'Cunhada' : isSobrinha ? 'Sobrinha' : isSobrinho ? 'Sobrinho' : 'Irmão')}
              </span>
              {isFamilyOrSpouse && (
                <>
                  <span>•</span>
                  <span className="text-stone-300">
                    Irmão Ref: <strong className="text-[#C9A227]">{data.masonic_link_detail?.reference_mason_name ? `Ir. ${data.masonic_link_detail.reference_mason_name}` : 'Pendente de cadastro'}</strong>
                    {data.masonic_link_detail?.reference_mason_cim ? ` (CIM: ${data.masonic_link_detail.reference_mason_cim})` : ''}
                  </span>
                </>
              )}
              <span>•</span>
              <span className="text-stone-400 font-mono text-[11px]">{data.owner.email}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="px-3 py-1.5 rounded-xl bg-stone-900/60 border border-stone-700 text-stone-200">
              Plano: <strong className="text-[#C9A227]">{getCommercialPlanName(data.business.plan_code)}</strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-stone-900/60 border border-stone-700 text-stone-200">
              Vigência: <strong className="text-emerald-400" suppressHydrationWarning>
                {data.subscription.next_billing_date
                  ? `Até ${formatDateBR(data.subscription.next_billing_date)}`
                  : 'Não disponível'}
              </strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-stone-900/60 border border-stone-700 text-stone-200">
              Assinatura: <strong className={data.subscription.status === 'active' ? 'text-emerald-400' : 'text-amber-300'}>
                {{ active: 'Ativa', pending: 'Pendente', past_due: 'Em atraso', canceled: 'Cancelada', expired: 'Expirada', not_found: 'Não cadastrada' }[data.subscription.status]}
              </strong>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-stone-900/60 border border-stone-700 text-stone-200">
              Status do cadastro: <strong className="text-emerald-400">{data.business.completeness_percent}%</strong>
            </div>
            {data.business.is_pedra_fundamental && (
              <div className="px-3 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 font-bold">
                Pedra Fundamental
              </div>
            )}
          </div>
        </div>

        {/* AÇÕES DE GOVERNANÇA NO TOPO EXECUTIVO */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <Link
            href={`/guia/${data.business.slug || data.business.id}?preview=true`}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-[#C9A227] border border-[#C9A227]/40 font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
            title="Pré-visualizar anúncio no Guia"
          >
            <Eye className="w-4 h-4 text-[#C9A227]" />
            <span>Pré-visualizar para Aprovação</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-70" />
          </Link>

          <button
            type="button"
            onClick={handleCopyPreviewLink}
            className={`px-3.5 py-2 font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md ${
              copiedPreviewLink
                ? 'bg-emerald-700 text-white'
                : 'bg-stone-900/70 hover:bg-stone-900 text-stone-200 border border-stone-600'
            }`}
            title="Copiar link de pré-visualização para o WhatsApp ou e-mail do cliente"
          >
            {copiedPreviewLink ? <Check className="w-4 h-4 text-emerald-300 stroke-[3]" /> : <Copy className="w-4 h-4 text-[#C9A227]" />}
            <span>{copiedPreviewLink ? 'Link Copiado!' : 'Copiar Link de Aprovação'}</span>
          </button>

          {commercialStatus === 'publicado' && data.business.publication_status === 'published' && (
            <button
              type="button"
              onClick={() => {
                setTargetStatus('suspended');
                setShowStatusModal(true);
              }}
              className="px-4 py-2 font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md bg-rose-700 hover:bg-rose-800 text-white"
            >
              <XCircle className="w-4 h-4" /> Suspender Anúncio
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowRecognitionModal(true)}
            className="px-4 py-2 bg-[#C9A227] hover:bg-amber-400 text-[#3B0B14] font-extrabold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-md"
          >
            <Sparkles className="w-4 h-4 text-[#3B0B14]" />
            <span>Gerenciar Reconhecimentos</span>
          </button>
        </div>
      </div>

      {/* ALERTA DE APROVAÇÃO CONFIRMADA PELO CLIENTE NO LINK DE PRÉVIA */}
      {data.client_approval?.approved_at && (
        <div className="rounded-2xl border-2 border-emerald-500/80 bg-gradient-to-r from-emerald-950/95 via-stone-900/95 to-emerald-950/90 p-4 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-emerald-500/20 border border-emerald-500/40 rounded-2xl text-emerald-400 shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-0.5 text-left">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-serif font-bold text-sm text-white">
                  Aprovação do Anunciante Confirmada!
                </h4>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-stone-950 font-black text-[10px] uppercase tracking-wider">
                  Revisado pelo Cliente
                </span>
              </div>
              <p className="text-xs text-emerald-200/90">
                Aprovado em <strong>{formatDateBR(data.client_approval.approved_at)}</strong> por <strong>{data.client_approval.approved_by}</strong>.
                {data.client_approval.notes ? ` Obs: "${data.client_approval.notes}"` : ''}
              </p>
            </div>
          </div>

          {data.business.publication_status !== 'published' ? (
            <button
              type="button"
              onClick={() => {
                setTargetStatus('published');
                setStatusJustification(`Publicação oficial aprovada pelo cliente (${data.client_approval?.approved_by || 'Anunciante'}) via link de pré-visualização.`);
                setShowStatusModal(true);
              }}
              className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-black text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 shrink-0 cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
            >
              <Rocket className="w-4 h-4 text-white" />
              <span>Publicar Oficialmente Agora</span>
            </button>
          ) : (
            <div className="px-3 py-1.5 rounded-xl bg-emerald-900/50 border border-emerald-500/40 text-emerald-300 font-bold text-xs flex items-center gap-1.5 shrink-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Anúncio Oficialmente Publicado</span>
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* BARRA DE NAVEGAÇÃO STICKY POR ABAS                                  */}
      {/* =================================================================== */}
      <div className="sticky top-16 z-30 bg-white border border-stone-300 rounded-xl p-1.5 shadow-xs flex items-center gap-1 overflow-x-auto scrollbar-none">
        {[
          { id: 'resumo', label: 'Resumo' },
          { id: 'cadastro', label: 'Cadastro' },
          { id: 'conteudo', label: 'Conteúdo' },
          { id: 'plano', label: 'Plano & Cotas' },
          { id: 'contrato', label: 'Contrato' },
          { id: 'pagamentos', label: 'Pagamentos' },
          { id: 'analytics', label: 'Analytics' },
          { id: 'reconhecimentos', label: 'Reconhecimentos' },
          { id: 'notificacoes', label: 'Notificações' },
          { id: 'auditoria', label: 'Timeline & Auditoria' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer ${activeTab === tab.id
              ? 'bg-[#3B0B14] text-[#C9A227] shadow-xs'
              : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
              }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* CONTEÚDO DAS ABAS SELECIONADAS                                      */}
      {/* =================================================================== */}

      {/* ABA 1: RESUMO OPERACIONAL */}
      {activeTab === 'resumo' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-stone-300 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="font-serif font-bold text-sm text-[#3B0B14] border-b border-stone-200 pb-2 uppercase tracking-wider">
              Resumo da Saúde Operacional do Anúncio
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                <span className="text-stone-500 block">Status:</span>
                <strong className="text-emerald-700 font-bold">✓ Publicado</strong>
              </div>
              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                <span className="text-stone-500 block">Financeiro:</span>
                <strong className="text-emerald-700 font-bold">✓ Em Dia</strong>
              </div>
              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                <span className="text-stone-500 block">Próxima Renovação:</span>
                <strong className="text-stone-900 font-mono">24/08/2027</strong>
              </div>
              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                <span className="text-stone-500 block">Performance 30d:</span>
                <strong className="text-emerald-700 font-bold">+18.4% visualizações</strong>
              </div>
            </div>
          </div>

          <div className="bg-white border border-stone-300 rounded-2xl p-5 shadow-xs space-y-4">
            <h3 className="font-serif font-bold text-sm text-stone-800 border-b border-stone-200 pb-2 uppercase tracking-wider">
              Uso de Cotas do Plano
            </h3>
            <div className="space-y-3 text-xs font-semibold text-stone-800">
              <div>
                <div className="flex justify-between mb-1">
                  <span>Fotos na Galeria:</span>
                  <span>{data.content_summary.gallery_count} / {data.content_summary.gallery_limit}</span>
                </div>
                <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#3B0B14] h-full"
                    style={{ width: `${(data.content_summary.gallery_count / data.content_summary.gallery_limit) * 100}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span>Serviços Cadastrados:</span>
                  <span>{data.content_summary.services_count} / {data.content_summary.services_limit}</span>
                </div>
                <div className="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#3B0B14] h-full"
                    style={{ width: `${(data.content_summary.services_count / data.content_summary.services_limit) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: CADASTRO COMPLETO DA EMPRESA (COM FORMULÁRIO DE EDIÇÃO & VÍNCULO MAÇÔNICO) */}
      {activeTab === 'cadastro' && (
        <div className="space-y-6">
          <form onSubmit={handleSaveForm} className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-6">
            <div className="flex items-center justify-between border-b border-stone-200 pb-4">
              <div>
                <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-[#3B0B14]" />
                  <span>Dados Cadastrais da Empresa</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Edite os dados cadastrais completos da empresa e clique em Salvar para atualizar no banco de dados.
                </p>
              </div>

              <button
                type="submit"
                disabled={savingForm}
                className="px-5 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {savingForm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#C9A227]" />}
                <span>Salvar Alterações de Cadastro</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-stone-800 mb-1">Nome da Empresa / Nome Fantasia *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-semibold outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Razão Social</label>
                <input
                  type="text"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Razão Social completa"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-stone-800 mb-1">
                  Complemento / Descrição Curta do Cabeçalho (Opcional)
                </label>
                <input
                  type="text"
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                  placeholder="Ex.: Advocacia e consultoria especializada"
                  maxLength={120}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
                <p className="mt-1 text-[10px] text-stone-500">
                  Exibido na 2ª linha do cabeçalho da página pública logo abaixo do nome, valorizando a especialidade ou ramo da empresa (Ex.: Nome: GB Gomes e Brasil | Complemento: Advocacia e consultoria especializada).
                </p>
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-stone-800 mb-1">
                  Palavras-chave para Busca Inteligente (Opcional)
                </label>
                <input
                  type="text"
                  value={searchKeywords}
                  onChange={(e) => setSearchKeywords(e.target.value)}
                  placeholder="Ex.: energia solar, placas fotovoltaicas, inversor, manutenção elétrica"
                  maxLength={500}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
                <p className="mt-1 text-[10px] text-stone-500">
                  Separe termos por vírgula. Não aparece no perfil público, mas ajuda os usuários a encontrarem esta empresa na busca do site e dos aplicativos Android e iOS.
                </p>
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-stone-800 mb-1">Link público da empresa</label>
                <div className="flex overflow-hidden rounded-xl border border-stone-300 bg-stone-50 focus-within:ring-2 focus-within:ring-[#3B0B14]">
                  <span className="flex items-center border-r border-stone-300 bg-stone-100 px-3 text-xs text-stone-500">/guia/</span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-{2,}/g, '-'))}
                    onBlur={() => setSlug((current) => current.replace(/^-+|-+$/g, ''))}
                    minLength={3}
                    maxLength={100}
                    pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
                    placeholder="nome-da-empresa"
                    className="min-w-0 flex-1 bg-transparent px-3 py-2 font-mono text-stone-900 outline-none"
                    required
                  />
                </div>
                <p className="mt-1 text-[10px] text-stone-500">Use letras minúsculas, números e hífens. O sistema impede links duplicados.</p>
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">CNPJ ou CPF</label>
                <input
                  type="text"
                  value={cnpjCpf}
                  onChange={(e) => setCnpjCpf(formatCpfCnpj(e.target.value))}
                  placeholder="000.000.000-00 ou 00.000.000/0000-00"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-mono outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Categoria Principal</label>
                <div className="flex gap-2">
                  <select
                    value={categoryId}
                    onChange={(e) => {
                      const nextCategory = categoryOptions.find((item) => item.id === e.target.value);
                      const nextName = nextCategory?.name || '';
                      setCategoryId(e.target.value);
                      setCategory(nextName);
                      if (e.target.value || nextName) {
                        setSecondaryCategoryIds((prev) =>
                          prev.filter((secId) => {
                            const secCat = categoryOptions.find((c) => c.id === secId);
                            return secId !== e.target.value && !isSameCategoryName(secCat?.name, nextName);
                          })
                        );
                      }
                    }}
                    disabled={loadingCategories}
                    className="min-w-0 flex-1 px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] disabled:opacity-60"
                  >
                    <option value="">{loadingCategories ? 'Carregando categorias...' : 'Selecione uma categoria'}</option>
                    {category && !categoryId && <option value="">{category} (categoria atual)</option>}
                    {categoryOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <button type="button" onClick={() => { setCategoryCreateTarget('primary'); setShowCategoryModal(true); }} className="inline-flex items-center gap-1.5 rounded-xl border border-[#3B0B14] px-3 py-2 text-xs font-bold text-[#3B0B14] hover:bg-[#3B0B14] hover:text-[#C9A227]">
                    <Plus className="h-4 w-4" /> Nova
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Telefone Principal *</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  placeholder="(11) 98888-7777"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-bold text-amber-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  required
                />
              </div>

              <div className="md:col-span-2 rounded-2xl border border-stone-200/90 bg-stone-50/70 p-4 shadow-2xs">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-bold text-stone-800">
                    Categorias Secundárias / Adicionais (Descoberta & Busca)
                  </label>
                  <span className="text-xs text-stone-500 font-medium">Opcional</span>
                </div>
                <p className="text-xs text-stone-600 mb-3 leading-relaxed">
                  Permite que a empresa seja encontrada quando o visitante filtrar ou buscar por essas áreas no Guia, mantendo a Categoria Principal como identidade visual nos cards da vitrine.
                </p>
                <div className="flex gap-2 mb-3">
                  <select
                    value=""
                    onChange={(e) => {
                      const selectedId = e.target.value;
                      if (selectedId && !secondaryCategoryIds.includes(selectedId)) {
                        setSecondaryCategoryIds((prev) => [...prev, selectedId]);
                      }
                    }}
                    disabled={loadingCategories}
                    className="min-w-0 flex-1 px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] disabled:opacity-60 text-sm"
                  >
                    <option value="">+ Selecionar categoria complementar para adicionar...</option>
                    {categoryOptions
                      .filter((item) => {
                        const primaryName = categoryOptions.find((c) => c.id === categoryId)?.name || category;
                        if (item.id === categoryId || isSameCategoryName(item.name, primaryName)) return false;
                        if (secondaryCategoryIds.includes(item.id)) return false;
                        const itemKey = normalizeCategoryKey(item.name);
                        const alreadyInSec = secondaryCategoryIds.some((secId) => {
                          const secCat = categoryOptions.find((c) => c.id === secId);
                          return normalizeCategoryKey(secCat?.name) === itemKey;
                        });
                        return !alreadyInSec;
                      })
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                  <button type="button" onClick={() => { setCategoryCreateTarget('secondary'); setShowCategoryModal(true); }} className="inline-flex items-center gap-1.5 rounded-xl border border-[#3B0B14] px-3 py-2 text-xs font-bold text-[#3B0B14] hover:bg-[#3B0B14] hover:text-[#C9A227] shrink-0">
                    <Plus className="h-4 w-4" /> Nova
                  </button>
                </div>

                {secondaryCategoryIds.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {secondaryCategoryIds.map((secId) => {
                      const secCat = categoryOptions.find((c) => c.id === secId) ||
                        data.business.secondary_categories?.find((c) => c.id === secId);
                      return (
                        <span
                          key={secId}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200/80 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-950 shadow-2xs"
                        >
                          {secCat?.name || secId}
                          <button
                            type="button"
                            onClick={() => setSecondaryCategoryIds((prev) => prev.filter((id) => id !== secId))}
                            className="text-stone-400 hover:text-rose-600 transition p-0.5 rounded cursor-pointer"
                            title="Remover categoria"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-stone-400 italic">
                    Nenhuma categoria secundária vinculada. Adicione áreas complementares acima para ampliar a visibilidade nas buscas.
                  </p>
                )}
              </div>

              {showCategoryModal && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 p-4 backdrop-blur-sm">
                  <div role="dialog" aria-modal="true" aria-labelledby="new-category-title" className="w-full max-w-md rounded-2xl border border-stone-300 bg-white p-6 text-left shadow-2xl">
                    <div className="mb-4 flex items-center justify-between border-b border-stone-200 pb-3">
                      <div>
                        <h3 id="new-category-title" className="font-serif text-lg font-bold text-stone-900">Criar nova categoria</h3>
                        <p className="mt-1 text-xs text-stone-500">A categoria ficará disponível para outras empresas deste tenant.</p>
                      </div>
                      <button type="button" onClick={() => setShowCategoryModal(false)} className="rounded-lg p-1 text-stone-500 hover:bg-stone-100" aria-label="Fechar modal"><XCircle className="h-5 w-5" /></button>
                    </div>
                    <label className="block text-xs font-bold text-stone-700">
                      Nome da categoria
                      <input autoFocus value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void handleCreateCategory(); } }} maxLength={80} placeholder="Ex.: Segurança Eletrônica" className="mt-1.5 w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2.5 text-sm text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]" />
                    </label>
                    <div className="mt-5 flex justify-end gap-2 border-t border-stone-200 pt-4">
                      <button type="button" onClick={() => setShowCategoryModal(false)} className="rounded-xl bg-stone-100 px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-200">Cancelar</button>
                      <button type="button" onClick={() => void handleCreateCategory()} disabled={savingCategory || newCategoryName.trim().length < 3} className="inline-flex items-center gap-2 rounded-xl bg-[#3B0B14] px-4 py-2 text-xs font-extrabold text-[#C9A227] disabled:opacity-50">
                        {savingCategory ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Criar categoria
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block font-bold text-stone-800 mb-1">WhatsApp para Contato Direto</label>
                <input
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(formatPhone(e.target.value))}
                  placeholder="(11) 99999-8888"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-semibold outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">E-mail de Contato</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Website Oficial</label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://suaempresa.com.br"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Instagram (@usuario ou URL)</label>
                <input
                  type="text"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="@suaempresa"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Facebook (Página ou URL)</label>
                <input
                  type="text"
                  value={facebook}
                  onChange={(e) => setFacebook(e.target.value)}
                  placeholder="facebook.com/suaempresa"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">LinkedIn (Perfil/Empresa ou URL)</label>
                <input
                  type="text"
                  value={linkedin}
                  onChange={(e) => setLinkedin(e.target.value)}
                  placeholder="linkedin.com/company/suaempresa"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">YouTube (Canal ou @usuario)</label>
                <input
                  type="text"
                  value={youtube}
                  onChange={(e) => setYoutube(e.target.value)}
                  placeholder="@suaempresa"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-stone-800 mb-1">CEP</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={postalCode}
                    onChange={(e) => {
                      const next = formatCep(e.target.value);
                      setPostalCode(next);
                      setCepFeedback(null);
                      if (next.replace(/\D/g, '').length === 8) void handleCepLookup(next);
                    }}
                    placeholder="00000-000"
                    maxLength={9}
                    aria-label="CEP"
                    className="w-40 px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCepLookup()}
                    disabled={cepBusy}
                    className="px-3 py-2 rounded-xl bg-[#3B0B14] text-[#C9A227] font-bold text-xs disabled:opacity-50"
                  >
                    {cepBusy ? 'Buscando…' : 'Buscar endereço pelo CEP'}
                  </button>
                </div>
                {cepFeedback && (
                  <p className={'mt-1 text-xs font-semibold ' + (cepFeedback.ok ? 'text-emerald-700' : 'text-amber-800')}>{cepFeedback.text}</p>
                )}
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Estado (UF)</label>
                <select
                  value={state}
                  onChange={(e) => { setState(e.target.value); setCity(''); }}
                  disabled={loadingLocations}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 uppercase font-bold outline-none focus:ring-2 focus:ring-[#3B0B14] disabled:opacity-60"
                >
                  <option value="">{loadingLocations ? 'Carregando estados...' : 'Selecione a UF'}</option>
                  {state && !availableStates.includes(state) && <option value={state}>{state} (atual)</option>}
                  {availableStates.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Cidade</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  disabled={loadingLocations || !state}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] disabled:opacity-60"
                >
                  <option value="">{state ? 'Selecione a cidade' : 'Selecione primeiro a UF'}</option>
                  {city && !availableCities.includes(city) && <option value={city}>{city} (atual)</option>}
                  {availableCities.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </div>

              <div className="md:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-6">
                {!street.trim() ? (
                  <div className="sm:col-span-6 bg-amber-50/80 border border-amber-200 rounded-xl p-2.5 flex items-center justify-between gap-2 text-stone-700">
                    <span className="text-[11px] leading-tight flex items-center gap-1.5 font-medium">
                      <span className="text-amber-800 font-bold">🌐 Atendimento Online / Sem Ponto Físico Aberto:</span>
                      <span>Como a rua está em branco, o mapa interativo e o botão &quot;Localização&quot; são ocultados do perfil público.</span>
                    </span>
                  </div>
                ) : (
                  <div className="sm:col-span-6 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setStreet('');
                        setStreetNumber('');
                        setComplement('');
                        setNeighborhood('');
                        setPostalCode('');
                        setLatitudeText('');
                        setLongitudeText('');
                        setLocationHint({ ok: true, text: 'Endereço físico removido. O anúncio funcionará como atendimento 100% online (mapa e localização ocultados da página).' });
                      }}
                      className="text-[11px] font-bold text-[#3B0B14] hover:underline cursor-pointer"
                    >
                      Definir como atendimento 100% online (remover ponto físico)
                    </button>
                  </div>
                )}

                <div className="sm:col-span-4">
                  <label className="block font-bold text-stone-800 mb-1">Rua / Logradouro</label>
                  <input
                    type="text"
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    placeholder="Ex.: Avenida Getúlio Vargas (ou deixe vazio para online)"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-stone-800 mb-1">Número</label>
                  <input
                    type="text"
                    value={streetNumber}
                    onChange={(e) => setStreetNumber(e.target.value)}
                    placeholder="Ex.: 500 ou s/n"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-bold text-stone-800 mb-1">Complemento</label>
                  <input
                    type="text"
                    value={complement}
                    onChange={(e) => setComplement(e.target.value)}
                    placeholder="Sala, loja, bloco…"
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-bold text-stone-800 mb-1">Bairro</label>
                  <input
                    type="text"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  />
                </div>
              </div>

              <div className="md:col-span-2 rounded-xl border border-stone-200 bg-stone-50/60 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block font-bold text-stone-800">Localização no mapa do Guia</span>
                  <button
                    type="button"
                    onClick={handleLocate}
                    disabled={locating || !city || !state}
                    className="px-3 py-1.5 rounded-lg bg-[#3B0B14] text-[#C9A227] font-bold text-xs disabled:opacity-50"
                  >
                    {locating ? 'Localizando…' : 'Localizar pelo endereço'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-stone-700 font-semibold">
                    Latitude
                    <input
                      type="text"
                      inputMode="decimal"
                      value={latitudeText}
                      onChange={(e) => setLatitudeText(e.target.value)}
                      onPaste={(e) => {
                        const pair = parseCoordinatesText(e.clipboardData.getData('text'));
                        if (pair) {
                          e.preventDefault();
                          setLatitudeText(String(pair.latitude));
                          setLongitudeText(String(pair.longitude));
                        }
                      }}
                      placeholder="-12.2740977"
                      className="mt-1 w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 font-normal outline-none focus:ring-2 focus:ring-[#3B0B14]"
                    />
                  </label>
                  <label className="block text-stone-700 font-semibold">
                    Longitude
                    <input
                      type="text"
                      inputMode="decimal"
                      value={longitudeText}
                      onChange={(e) => setLongitudeText(e.target.value)}
                      placeholder="-38.9594723"
                      className="mt-1 w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 font-normal outline-none focus:ring-2 focus:ring-[#3B0B14]"
                    />
                  </label>
                </div>
                {locationHint && (
                  <p className={`text-xs font-semibold ${locationHint.ok ? 'text-emerald-700' : 'text-amber-800'}`}>{locationHint.text}</p>
                )}
                <div className="rounded-lg border border-stone-200 bg-white p-2.5 space-y-1.5">
                  <label className="block text-stone-700 font-semibold text-xs">
                    Colar link do Google Maps ou coordenadas
                    <div className="mt-1 flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={mapsPaste}
                        onChange={(e) => setMapsPaste(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void applyMapsPaste(); } }}
                        placeholder="https://maps.app.goo.gl/… ou -12.2578, -38.9598"
                        className="min-w-0 flex-1 px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 font-normal outline-none focus:ring-2 focus:ring-[#3B0B14]"
                      />
                      <button
                        type="button"
                        onClick={() => void applyMapsPaste()}
                        disabled={mapsBusy || !mapsPaste.trim()}
                        className="px-3 py-2 rounded-xl bg-stone-800 text-white font-bold text-xs disabled:opacity-50"
                      >
                        {mapsBusy ? 'Lendo…' : 'Usar'}
                      </button>
                    </div>
                  </label>
                  <a
                    href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([address, neighborhood, city, state, postalCode, 'Brasil'].filter(Boolean).join(', '))}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs font-bold text-[#3B0B14] underline"
                  >
                    Abrir este endereço no Google Maps (copie o link ou clique com o botão direito no ponto)
                  </a>
                </div>
                {parseCoordinate(latitudeText) !== undefined && parseCoordinate(longitudeText) !== undefined && (
                  <a
                    href={`https://www.google.com/maps?q=${parseCoordinate(latitudeText)},${parseCoordinate(longitudeText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs font-bold text-[#3B0B14] underline"
                  >
                    Ver este ponto no Google Maps
                  </a>
                )}
                <p className="text-[11px] text-stone-500">
                  Sem coordenadas, a empresa não aparece no mapa. Se o endereço não for encontrado, o sistema usa o CEP e, por fim, a cidade (posição aproximada). Para o ponto exato, cole aqui a latitude e a longitude do Google Maps (botão direito no local).
                </p>
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-stone-800 mb-1">Descrição / Apresentação Comercial</label>
                <RichTextEditor
                  value={description}
                  onChange={setDescription}
                  placeholder="Apresentação institucional e comercial da empresa, história, diferenciais e serviços oferecidos..."
                  minHeight="140px"
                />
              </div>

              {/* SEÇÃO DADOS DO EMPRESÁRIO / ANUNCIANTE RESPONSÁVEL & FOTO AVATAR */}
              <div className="md:col-span-2 pt-4 border-t border-stone-200 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-serif font-bold text-sm text-[#3B0B14] flex items-center gap-1.5">
                      <UserCheck className="w-4 h-4 text-[#C9A227]" />
                      <span>Card do Empresário / Anunciante Responsável Exibido no Guia</span>
                    </h4>
                    <p className="text-xs text-stone-500">
                      Configure os dados do titular e faça upload da foto do empresário para exibição no perfil público.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-stone-50 p-4 rounded-2xl border border-stone-200">
                  {/* Foto do Empresário (Upload & Preview) */}
                  <div className="flex flex-col items-center justify-center space-y-2 p-3 bg-white rounded-xl border border-stone-200 text-center">
                    <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-[#C9A227] bg-stone-100 flex items-center justify-center relative group shadow-sm">
                      {respAvatarUrl ? (
                        <img
                          src={respAvatarUrl}
                          alt={respName || 'Foto do Empresário'}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <UserCheck className="w-10 h-10 text-stone-400" />
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => avatarFileInputRef.current?.click()}
                        disabled={uploadingAvatar}
                        className="px-2.5 py-1 bg-[#3B0B14] hover:bg-[#4B161B] text-[#C9A227] font-bold text-xs rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-xs"
                      >
                        {uploadingAvatar ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C9A227]" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-[#C9A227]" />
                        )}
                        <span>{respAvatarUrl ? 'Substituir Foto' : 'Enviar Foto'}</span>
                      </button>

                      {respAvatarUrl && (
                        <button
                          type="button"
                          onClick={() => setRespAvatarUrl('')}
                          className="px-2 py-1 bg-stone-200 hover:bg-stone-300 text-stone-700 font-bold text-xs rounded-lg transition-all cursor-pointer"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                    <input
                      ref={avatarFileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={handleAvatarUpload}
                    />
                    <span className="text-[10px] text-stone-500 font-mono">Avatar do Empresário (PNG, JPG)</span>
                  </div>

                  {/* Inputs dos Dados do Empresário */}
                  <div className="md:col-span-2 space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-stone-800 mb-1">Nome do Empresário / Responsável</label>
                      <input
                        type="text"
                        value={respName}
                        onChange={(e) => setRespName(e.target.value)}
                        placeholder="Ex: Dr. Eduardo Saba"
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 text-xs outline-none focus:ring-2 focus:ring-[#3B0B14]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-stone-800 mb-1">Cargo na Empresa</label>
                        <input
                          type="text"
                          value={respRole}
                          onChange={(e) => setRespRole(e.target.value)}
                          placeholder={isFemale ? "Ex: Proprietária / Sócia / Médica / Advogada" : "Ex: Proprietário / Sócio / Médico / Advogado"}
                          className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 text-xs outline-none focus:ring-2 focus:ring-[#3B0B14]"
                        />
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          <span className="text-[10px] text-stone-500 font-medium">Sugestões:</span>
                          <button
                            type="button"
                            onClick={() => setRespRole(isFemale ? 'Proprietária' : 'Proprietário')}
                            className="text-[10px] px-2 py-0.5 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold border border-stone-300 cursor-pointer"
                          >
                            {isFemale ? 'Proprietária' : 'Proprietário'}
                          </button>
                          {suggestedProfession && (
                            <button
                              type="button"
                              onClick={() => setRespRole(suggestedProfession)}
                              className="text-[10px] px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold border border-amber-300 cursor-pointer"
                            >
                              {suggestedProfession}
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-stone-800 mb-1">Tratamento / Vínculo</label>
                        <input
                          type="text"
                          value={respCommunityLabel}
                          onChange={(e) => setRespCommunityLabel(e.target.value)}
                          placeholder="Ex: Ir∴ / Cunhada / Sobrinho / Sobrinha"
                          className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 text-xs outline-none focus:ring-2 focus:ring-[#3B0B14]"
                        />
                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                          {['Ir∴', 'Cunhada', 'Sobrinho', 'Sobrinha'].map((lbl) => (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() => {
                                setRespCommunityLabel(lbl);
                                const fem = lbl === 'Cunhada' || lbl === 'Sobrinha';
                                const prof = resolveProfessionFromCategory(category, fem ? 'feminino' : 'masculino');
                                if (!respRole) {
                                  setRespRole(prof || (fem ? 'Proprietária' : 'Proprietário'));
                                } else if (/^propriet[aá]ri[oa]$/i.test(respRole)) {
                                  // Mantém a escolha "Proprietário(a)", só ajusta o gênero
                                  setRespRole(fem ? 'Proprietária' : 'Proprietário');
                                } else {
                                  const adjusted = resolveResponsibleRole({
                                    businessRole: respRole,
                                    communityLabel: lbl,
                                    category,
                                  });
                                  setRespRole(adjusted);
                                }
                              }}
                              className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border transition-all cursor-pointer ${
                                respCommunityLabel === lbl
                                  ? 'bg-[#3B0B14] text-[#C9A227] border-[#C9A227]/40 font-bold'
                                  : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-300'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-stone-800 mb-1">WhatsApp direto do empresário(a)</label>
                      <input
                        type="tel"
                        value={respWhatsapp}
                        onChange={(e) => setRespWhatsapp(formatPhone(e.target.value))}
                        placeholder="Ex: (11) 99999-9999"
                        className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-white text-stone-900 text-xs outline-none focus:ring-2 focus:ring-[#3B0B14]"
                      />
                      <p className="text-[10px] text-stone-500 mt-1">Exibido no card público do empresário(a), separado do WhatsApp comercial da empresa.</p>
                    </div>

                    <div className="p-3 bg-white rounded-xl border border-stone-200 text-xs space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Building2 className="w-4 h-4 text-[#C9A227] shrink-0" />
                          <span className="truncate text-stone-700">
                            Loja Maçônica: <strong className="text-[#3B0B14] font-bold">{data.masonic_link_detail?.lodge_name || 'Não configurada'}</strong>
                          </span>
                        </div>
                        <span className="text-[10px] text-stone-500 font-medium bg-stone-100 px-2 py-0.5 rounded-md shrink-0">
                          {data.masonic_link_detail?.potency || 'Vínculo Oficial'}
                        </span>
                      </div>

                      {isFamilyOrSpouse && (
                        <div className="pt-2 border-t border-stone-100 space-y-1.5 text-[11px]">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="flex items-center gap-1.5 text-stone-700">
                              <UserCheck className="w-3.5 h-3.5 text-[#3B0B14]" />
                              <span>Vínculo Maçônico:</span>
                              <strong className="text-[#3B0B14] font-serif">
                                {isCunhada
                                  ? (data.masonic_link_detail?.reference_mason_name ? `Cônjuge do Ir∴ ${data.masonic_link_detail.reference_mason_name}` : 'Cônjuge de Irmão Maçom')
                                  : isSobrinho
                                    ? (data.masonic_link_detail?.reference_mason_name ? `${data.masonic_link_detail?.family_relationship || 'Filho(a)'} do Ir∴ ${data.masonic_link_detail.reference_mason_name}` : 'Familiar de Irmão Maçom')
                                    : 'Vínculo Familiar'}
                              </strong>
                            </span>
                            {data.masonic_link_detail?.reference_mason_cim && (
                              <span className="font-mono text-stone-500 font-bold bg-stone-100 px-1.5 py-0.5 rounded">
                                CIM: {data.masonic_link_detail.reference_mason_cim}
                              </span>
                            )}
                          </div>
                          {!data.masonic_link_detail?.reference_mason_name && (
                            <span className="text-[10px] text-amber-700 font-semibold block">
                              ⚠️ Nome do Irmão de referência ainda não preenchido. Use o botão "Cadastrar/Editar Vínculo" abaixo para informar.
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-200 flex justify-end">
              <button
                type="submit"
                disabled={savingForm}
                className="px-6 py-2.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {savingForm ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#C9A227]" />}
                <span>Salvar Alterações de Cadastro</span>
              </button>
            </div>
          </form>

          {/* VÍNCULO MAÇÔNICO - CARTÃO DE ANÁLISE DE SEGURANÇA */}
          <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#3B0B14]" />
                  <span>Análise de Vínculo Maçônico Institucional</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Verifique ou cadastre a declaração de pertencimento a uma Loja Maçônica antes de conceder selos institucionais.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={openMasonicUpsertModal}
                  className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#520f1c] text-[#C9A227] font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer border border-[#C9A227]/40 shadow-xs"
                >
                  <Plus className="w-4 h-4 text-[#C9A227]" />
                  <span>{data.masonic_link_detail ? 'Editar Vínculo' : 'Cadastrar Vínculo'}</span>
                </button>

                {data.masonic_link_detail && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetMasonicStatus('verified');
                        setShowMasonicModal(true);
                      }}
                      className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-4 h-4" /> Aprovar Vínculo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetMasonicStatus('rejected');
                        setShowMasonicModal(true);
                      }}
                      className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" /> Rejeitar Vínculo
                    </button>
                  </>
                )}
              </div>
            </div>

            {data.masonic_link_detail ? (
              <div className="space-y-4">
                {/* DESTAQUE PARA CUNHADA / SOBRINHO / VÍNCULO FAMILIAR DE MAÇOM */}
                {isFamilyOrSpouse && (
                  <div className="p-4 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50/90 via-stone-50 to-amber-50/50 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#3B0B14] text-[#C9A227]">
                          <UserCheck className="h-3.5 w-3.5" />
                        </span>
                        <span className="font-bold text-xs text-[#3B0B14] uppercase tracking-wide">
                          {isCunhada
                            ? 'Vínculo de Cunhada (Esposa de Maçom)'
                            : isSobrinho
                              ? 'Vínculo de Sobrinho(a) / Familiar de Maçom'
                              : 'Vínculo Maçônico por Referência Familiar'}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#3B0B14] text-[#C9A227] text-[10px] font-bold">
                        {isCunhada ? 'Esposa / Cunhada' : isSobrinho ? 'Sobrinho(a)' : 'Familiar'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                      <div className="p-2.5 bg-white/90 rounded-lg border border-amber-200/60">
                        <span className="text-stone-500 block text-[11px] font-medium">
                          {isCunhada
                            ? 'Nome do Cônjuge (Irmão Maçom):'
                            : isSobrinho
                              ? 'Nome do Pai / Parente (Irmão Maçom):'
                              : 'Irmão Maçom de Referência:'}
                        </span>
                        <strong className="text-stone-900 text-sm font-serif block mt-0.5">
                          {data.masonic_link_detail.reference_mason_name ? (
                            `Ir. ${data.masonic_link_detail.reference_mason_name}`
                          ) : (
                            <span className="text-rose-600 font-sans font-bold flex items-center gap-1 text-xs">
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              Pendente de cadastro
                            </span>
                          )}
                        </strong>
                      </div>

                      <div className="p-2.5 bg-white/90 rounded-lg border border-amber-200/60">
                        <span className="text-stone-500 block text-[11px] font-medium">CIM do Irmão Maçom:</span>
                        <strong className="text-stone-900 font-mono text-sm block mt-0.5">
                          {data.masonic_link_detail.reference_mason_cim || 'Não informado'}
                        </strong>
                      </div>

                      <div className="p-2.5 bg-white/90 rounded-lg border border-amber-200/60">
                        <span className="text-stone-500 block text-[11px] font-medium">Parentesco / Relação:</span>
                        <strong className="text-stone-900 text-xs block mt-0.5">
                          {data.masonic_link_detail.family_relationship || (isCunhada ? 'Cônjuge / Esposa' : isSobrinho ? 'Sobrinho(a)' : 'Familiar')}
                        </strong>
                      </div>
                    </div>

                    {!data.masonic_link_detail.reference_mason_name && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-900 text-xs flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>
                            <strong>Identificação Pendente:</strong> Por se tratar de {isCunhada ? 'Cunhada (esposa)' : 'Sobrinho(a)'}, é necessário registrar o nome e CIM do Irmão maçom para fundamentar a verificação institucional.
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={openMasonicUpsertModal}
                          className="px-3 py-1 bg-rose-700 hover:bg-rose-800 text-white rounded-lg font-bold text-xs cursor-pointer shrink-0"
                        >
                          Cadastrar Nome do Irmão
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl">
                    <span className="text-stone-500 block font-bold">Loja Declarada:</span>
                    <strong className="text-stone-900 font-serif font-bold text-sm block mt-0.5">
                      {data.masonic_link_detail.lodge_name}
                    </strong>
                    <span className="text-[11px] text-stone-500 font-mono">Potência: {data.masonic_link_detail.potency}</span>
                  </div>

                  <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl">
                    <span className="text-stone-500 block font-bold">Tipo de Relação:</span>
                    <strong className="text-stone-900 font-bold block mt-0.5">
                      {data.masonic_link_detail.link_type === 'owner'
                        ? 'Proprietário / Sócio Diretor'
                        : data.masonic_link_detail.link_type === 'equity_partner'
                          ? 'Sócio Cotista'
                          : data.masonic_link_detail.link_type === 'family_owner'
                            ? 'Empresa Familiar'
                            : data.masonic_link_detail.link_type === 'sales_representative'
                              ? 'Representante Comercial'
                              : data.masonic_link_detail.link_type === 'executive'
                                ? 'Diretor Executivo'
                                : data.masonic_link_detail.link_type === 'institutional_partner'
                                  ? 'Parceiro Institucional'
                                  : data.masonic_link_detail.link_type}
                    </strong>
                    <span className="text-[11px] text-stone-500 block mt-0.5">
                      Modalidade: {data.masonic_link_detail.eligibility_type === 'mason_spouse' ? 'Cunhada' : data.masonic_link_detail.eligibility_type === 'mason_family' ? 'Sobrinho(a)' : 'Irmão Maçom'}
                    </span>
                  </div>

                  <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl">
                    <span className="text-stone-500 block font-bold">Status Atual da Verificação:</span>
                    <span
                      className={`inline-block px-3 py-1 mt-1 rounded-full font-bold text-xs ${data.masonic_link_detail.status === 'verified'
                        ? 'bg-emerald-100 text-emerald-900'
                        : data.masonic_link_detail.status === 'rejected'
                          ? 'bg-rose-100 text-rose-900'
                          : 'bg-amber-100 text-amber-900'
                        }`}
                    >
                      {data.masonic_link_detail.status === 'verified'
                        ? '✓ Vínculo Verificado'
                        : data.masonic_link_detail.status === 'rejected'
                          ? '✕ Vínculo Rejeitado'
                          : '⏳ Aguardando Verificação'}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#3B0B14] shrink-0" />
                  <span>
                    <strong>Nenhuma declaração registrada:</strong> Caso a empresa possua pertencimento maçônico e não tenha preenchido no cadastro, você pode incluir o vínculo manualmente clicando no botão ao lado.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={openMasonicUpsertModal}
                  className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#520f1c] text-[#C9A227] font-bold text-xs rounded-xl shrink-0 cursor-pointer border border-[#C9A227]/40 shadow-xs"
                >
                  + Cadastrar Vínculo
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 3: CONTEÚDO E MÍDIAS DA EMPRESA (GERENCIAMENTO REAL DE CONTEÚDO) */}
      {activeTab === 'conteudo' && (
        <div className="space-y-6 text-left">
          {/* BARRA DE PRÉ-VISUALIZAÇÃO RÁPIDA NA ABA CONTEÚDO */}
          <div className="bg-amber-50/70 border border-amber-200/90 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
            <div>
              <h4 className="font-serif font-bold text-xs text-[#3B0B14] flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[#C9A227]" />
                <span>Visualização e Aprovação do Conteúdo</span>
              </h4>
              <p className="text-[11px] text-stone-600 mt-0.5">
                Conforme você edita a apresentação comercial, serviços e mídias, confira o resultado no Guia ou copie o link para o cliente.
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <Link
                href={`/guia/${data.business.slug || data.business.id}?preview=true`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-stone-300 hover:border-[#C9A227] px-3.5 py-2 text-xs font-bold text-stone-800 hover:bg-stone-50 shadow-xs transition-all cursor-pointer"
                title="Abrir pré-visualização do anúncio em nova aba"
              >
                <Eye className="h-3.5 w-3.5 text-[#C9A227]" />
                <span>Pré-visualizar para Aprovação</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-70" />
              </Link>
              <button
                type="button"
                onClick={handleCopyPreviewLink}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold shadow-xs transition-all cursor-pointer ${
                  copiedPreviewLink
                    ? 'bg-emerald-700 text-white'
                    : 'bg-[#3B0B14] hover:bg-[#520f1c] text-[#C9A227] border border-[#C9A227]/40'
                }`}
                title="Copiar link de pré-visualização para a área de transferência"
              >
                {copiedPreviewLink ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : <Copy className="h-3.5 w-3.5 text-[#C9A227]" />}
                <span>{copiedPreviewLink ? 'Link Copiado!' : 'Copiar Link de Aprovação'}</span>
              </button>
            </div>
          </div>

          {/* SEÇÃO 1: IDENTIDADE VISUAL (LOGO & CAPA) */}
          <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
            <h3 className="font-serif font-bold text-base text-stone-900 border-b border-stone-200 pb-3 flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-[#3B0B14]" />
              <span>Identidade Visual do Anúncio (Logo & Capa)</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
              {/* Logo Oficial - (businesses.logo_url)*/}
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-3">
                <div className="flex justify-between items-center">
                  <strong className="font-bold text-stone-900">Logo Oficial </strong>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaMode('update_logo');
                      setMediaUrlInput(data.business.logo_url || '');
                      setImageBackgroundColor(data.business.logo_background_color || '#ffffff');
                      setImageOffsetY(data.business.logo_offset_y ?? 50);
                      setImageZoom(data.business.logo_zoom ?? 1.0);
                      setImageFitMode(data.business.logo_fit_mode ?? 'contain');
                      setSelectedFileForCrop(null);
                      setShowMediaModal(true);
                    }}
                    className="px-2.5 py-1 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold rounded-lg flex items-center gap-1 text-[11px] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#C9A227]" /> Alterar/Editar Logo
                  </button>
                </div>

                <div className="flex items-center gap-4">
                  {data.business.logo_url ? (
                    <div
                      style={{ backgroundColor: data.business.logo_background_color || '#ffffff' }}
                      className="w-16 h-16 rounded-xl border border-stone-300 p-1 overflow-hidden shrink-0 flex items-center justify-center"
                    >
                      <img
                        src={data.business.logo_url}
                        alt="Logo Oficial"
                        style={{
                          transform: data.business.logo_zoom && data.business.logo_zoom !== 1 ? `scale(${data.business.logo_zoom})` : undefined,
                          transformOrigin: `center ${data.business.logo_offset_y ?? 50}%`,
                          objectPosition: `center ${data.business.logo_offset_y ?? 50}%`,
                          objectFit: data.business.logo_fit_mode || 'contain',
                        }}
                        className="w-full h-full"
                      />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl border border-dashed border-stone-400 bg-stone-200 flex items-center justify-center text-stone-500 font-bold text-[10px]">
                      Sem Logo
                    </div>
                  )}
                  <div className="space-y-1">
                    <span className="px-2.5 py-1 rounded-md bg-stone-100 border border-stone-200 text-stone-700 font-bold text-[11px] inline-block">
                      {data.business.logo_url ? '✓ Logotipo Cadastrado' : 'Sem Logotipo'}
                    </span>
                    <span className="text-[10px] text-stone-400 block">Exibido nos cartões de busca e no perfil público.</span>
                  </div>
                </div>
              </div>

              {/* Capa Oficial */}
              <div className="p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-3">
                <div className="flex justify-between items-center">
                  <strong className="font-bold text-stone-900">Imagem de Capa</strong>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaMode('update_cover');
                      setMediaUrlInput(data.cover_item?.url || data.business.cover_url || '');
                      setMediaTitleInput(data.cover_item?.title || 'Imagem de Capa');
                      setImageOffsetY(data.business.cover_offset_y ?? 50);
                      setImageZoom(data.business.cover_zoom ?? 1.0);
                      setImageFitMode(data.business.cover_fit_mode ?? 'cover');
                      setImageBackgroundColor(data.business.cover_background_color || '#ffffff');
                      setSelectedFileForCrop(null);
                      setShowMediaModal(true);
                    }}
                    className="px-2.5 py-1 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold rounded-lg flex items-center gap-1 text-[11px] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#C9A227]" /> Alterar/Editar Capa
                  </button>
                </div>

                <div className="flex items-center gap-4">
                  {data.cover_item?.url ? (
                    <div
                      className="w-28 h-16 rounded-xl border border-stone-300 overflow-hidden shrink-0"
                      style={{ backgroundColor: data.business.cover_background_color || '#ffffff' }}
                    >
                      <img
                        src={data.cover_item.url}
                        alt="Capa do Anúncio"
                        style={{
                          transform: `scale(${data.business.cover_zoom ?? 1})`,
                          transformOrigin: `center ${data.business.cover_offset_y ?? 50}%`,
                          objectPosition: `center ${data.business.cover_offset_y ?? 50}%`,
                          objectFit: data.business.cover_fit_mode || 'cover',
                        }}
                        className="w-full h-full"
                      />
                    </div>
                  ) : (
                    <div className="w-28 h-16 rounded-xl border border-dashed border-stone-400 bg-stone-200 flex items-center justify-center text-stone-500 font-bold text-[10px]">
                      Sem Capa
                    </div>
                  )}
                  <div className="space-y-1">
                    <span className="px-2.5 py-1 rounded-md bg-stone-100 border border-stone-200 text-stone-700 font-bold text-[11px] inline-block">
                      {data.cover_item?.url ? '✓ Imagem de Capa Cadastrada' : 'Sem Capa'}
                    </span>
                    <span className="text-[10px] text-stone-400 block">Exibida no topo do perfil da empresa.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <HeroImageCountControl
            businessId={data.business.id}
            initial={data.business.hero_image_count ?? 1}
            planCode={data.business.plan_code || data.subscription.plan_code}
          />

          {data.subscription.entitlements.video_limit > 0 && (
            <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="border-b border-stone-200 pb-3">
                <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <Video className="w-5 h-5 text-[#3B0B14]" />
                  <span>Vídeo institucional do Plano Acácia</span>
                </h3>
                <p className="text-xs text-stone-500 mt-1">Informe um link público HTTPS do vídeo, incluindo arquivos hospedados, YouTube ou Vimeo. Limite: 1 vídeo.</p>
              </div>
              <div className="flex flex-col md:flex-row gap-3">
                <input type="url" value={businessVideoUrl} onChange={(event) => setBusinessVideoUrl(event.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="flex-1 rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-[#3B0B14]" />
                <button type="button" onClick={() => handleBusinessVideo(false)} disabled={savingBusinessVideo || !businessVideoUrl.trim()}
                  className="rounded-xl bg-[#3B0B14] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
                  {savingBusinessVideo ? 'Salvando...' : 'Salvar vídeo'}
                </button>
                {data.business_video && (
                  <button type="button" onClick={() => handleBusinessVideo(true)} disabled={savingBusinessVideo}
                    className="rounded-xl border border-rose-300 px-4 py-2 text-xs font-bold text-rose-700 disabled:opacity-50">Remover</button>
                )}
              </div>
            </div>
          )}

          {/* SEÇÃO 2: GALERIA DE FOTOS (business_media) */}
          <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <ImageIcon className="w-5 h-5 text-[#3B0B14]" />
                  <span>Galeria de Fotos da Empresa ({data.gallery_items.length} / {data.content_summary.gallery_limit})</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Fotos cadastradas na tabela <code className="font-mono bg-stone-100 px-1">business_media</code>. Remoção física trata o Supabase Storage.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMediaMode('add_gallery');
                  setMediaUrlInput('');
                  setMediaTitleInput('');
                  setShowMediaModal(true);
                }}
                disabled={data.gallery_items.length >= data.content_summary.gallery_limit}
                className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4 text-[#C9A227]" /> Adicionar Foto
              </button>
            </div>

            {data.gallery_items.length === 0 ? (
              <div className="p-8 text-center bg-stone-50 border border-dashed border-stone-300 rounded-2xl text-xs text-stone-500">
                Nenhuma foto cadastrada na galeria deste anunciante.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {data.gallery_items.map((item, index) => (
                  <div key={item.id} className="bg-stone-50 border border-stone-200 rounded-2xl overflow-hidden shadow-xs space-y-2 p-2">
                    {item.url?.trim() ? (
                      <img
                        src={item.url}
                        alt={item.title || 'Foto da Galeria'}
                        className="w-full h-28 object-cover rounded-xl bg-stone-200"
                      />
                    ) : (
                      <div className="w-full h-28 rounded-xl bg-stone-200 flex items-center justify-center text-stone-400">
                        <ImageIcon className="w-7 h-7" aria-hidden="true" />
                        <span className="sr-only">Imagem indisponível</span>
                      </div>
                    )}
                    <div className="text-[11px] space-y-1">
                      <p className="font-bold text-stone-900 truncate">{item.title || `Foto ${item.display_order}`}</p>
                    </div>

                    <div className="flex justify-between items-center pt-1 border-t border-stone-200">
                      <div className="flex items-center gap-1" aria-label="Alterar ordem da foto">
                        <button
                          type="button"
                          onClick={() => handleReorderMedia(item.id, 'up')}
                          disabled={loading || index === 0}
                          className="p-1 rounded-lg text-stone-600 hover:bg-stone-200 hover:text-stone-900 disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Mover foto para cima"
                          aria-label="Mover foto para cima"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReorderMedia(item.id, 'down')}
                          disabled={loading || index === data.gallery_items.length - 1}
                          className="p-1 rounded-lg text-stone-600 hover:bg-stone-200 hover:text-stone-900 disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Mover foto para baixo"
                          aria-label="Mover foto para baixo"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMediaMode('update_gallery_title');
                          setEditingMediaId(item.id);
                          setMediaTitleInput(item.title || '');
                          setShowMediaModal(true);
                        }}
                        className="text-stone-600 hover:text-stone-900 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" /> Legenda
                      </button>

                      <button
                        type="button"
                        onClick={() => setPendingDelete({ kind: 'media', id: item.id, label: 'esta foto da galeria' })}
                        className="text-rose-700 hover:text-rose-900 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SEÇÃO 2B: CERTIFICAÇÕES DE MERCADO (ISO etc.) — exclusivo Plano Acácia */}
          {data.certifications_enabled && (
            <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
              <div className="flex justify-between items-center border-b border-stone-200 pb-3 gap-3">
                <div>
                  <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#3B0B14]" />
                    <span>Certificações de Mercado ({(data.certifications_items || []).length}/3)</span>
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Logos como ISO 9001 aparecem no cabeçalho (ao lado dos selos) e em um card de certificações na página da empresa (Web e App). Distintas dos selos institucionais.
                  </p>
                </div>
                <label
                  className={`px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer ${
                    loading || certDraftFile || (data.certifications_items || []).length >= 3 ? 'opacity-50 pointer-events-none' : ''
                  }`}
                >
                  <Upload className="w-4 h-4 text-[#C9A227]" /> Escolher logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      setCertDraftFile(e.target.files?.[0] ?? null);
                      setCertDraftZoom(100);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {certDraftFile && certDraftPreview && (
                <div className="p-4 rounded-2xl border border-[#C9A227]/50 bg-[#3B0B14]/5 flex flex-wrap items-center gap-5">
                  <CertificationLogo
                    url={certDraftPreview}
                    zoom={certDraftZoom}
                    alt="Pré-visualização da certificação"
                    className="h-32 w-32 rounded-2xl border border-[#C9A227]/40 shrink-0"
                  />
                  <div className="flex-1 min-w-[220px] space-y-2">
                    <p className="text-xs font-bold text-stone-800">Ajuste o zoom antes de salvar ({certDraftZoom}%)</p>
                    <input
                      type="range"
                      min={100}
                      max={300}
                      step={5}
                      value={certDraftZoom}
                      onChange={(e) => setCertDraftZoom(Number(e.target.value))}
                      className="w-full"
                      aria-label="Zoom da certificação"
                    />
                    <p className="text-[11px] text-stone-500">Aumente se a logo tem muita margem em volta. No cabeçalho o quadro é menor, com o mesmo enquadramento.</p>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleUploadCertification(certDraftFile, certDraftZoom)}
                        className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl cursor-pointer disabled:opacity-50"
                      >
                        Salvar certificação
                      </button>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => setCertDraftFile(null)}
                        className="px-3.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {(data.certifications_items || []).length === 0 && !certDraftFile ? (
                <div className="p-6 text-center bg-stone-50 border border-dashed border-stone-300 rounded-2xl text-xs text-stone-500">
                  Nenhuma certificação cadastrada. Escolha a logo (PNG, JPG ou WebP, até 2 MB; fundo transparente recomendado).
                </div>
              ) : (
                <div className="flex flex-wrap gap-5">
                  {(data.certifications_items || []).map((cert) => (
                    <div key={cert.id} className="w-36 space-y-2">
                      <div className="relative">
                        {/* Prévia no fundo bordô do cabeçalho: sem caixa branca; o zoom aumenta o TAMANHO do selo (como na página pública). */}
                        <div className="flex min-h-32 items-center justify-center rounded-2xl border border-stone-300 bg-[#4B161B] p-3">
                          <CertificationLogo
                            url={cert.url}
                            zoom={cert.zoom_percent}
                            alt="Certificação da empresa"
                            className="h-[calc(3.5rem*var(--z))] !max-w-full"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteCertification(cert.id)}
                          disabled={loading}
                          title="Remover certificação"
                          aria-label="Remover certificação"
                          className="absolute -top-2 right-0 p-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white shadow cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <label className="block text-[11px] font-semibold text-stone-600">
                        Tamanho do selo (zoom) {cert.zoom_percent ?? 100}%
                        <input
                          type="range"
                          min={100}
                          max={300}
                          step={5}
                          value={cert.zoom_percent ?? 100}
                          onChange={(e) => {
                            const zoom = Number(e.target.value);
                            setData((prev) => ({
                              ...prev,
                              certifications_items: (prev.certifications_items || []).map((c) =>
                                c.id === cert.id ? { ...c, zoom_percent: zoom } : c
                              ),
                            }));
                          }}
                          onPointerUp={(e) => void handleSaveCertificationZoom(cert.id, Number((e.target as HTMLInputElement).value))}
                          onKeyUp={(e) => void handleSaveCertificationZoom(cert.id, Number((e.target as HTMLInputElement).value))}
                          className="w-full"
                          aria-label="Zoom da certificação"
                        />
                      </label>
                      <label
                        className={`block w-full text-center px-2.5 py-1 rounded-lg border border-stone-300 bg-stone-50 hover:bg-stone-100 text-[11px] font-semibold text-stone-700 cursor-pointer ${
                          loading ? 'opacity-50 pointer-events-none' : ''
                        }`}
                      >
                        Trocar logo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const nextFile = e.target.files?.[0] ?? null;
                            e.target.value = '';
                            void handleReplaceCertification(cert.id, nextFile);
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SEÇÃO 3: SERVIÇOS OFERECIDOS (business_services) */}
          <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <Briefcase className="w-5 h-5 text-[#3B0B14]" />
                  <span>Serviços da Empresa ({data.services_items.filter(s => s.is_active).length} ativos / {data.content_summary.services_limit} cota)</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Gerencie ou inative serviços da tabela <code className="font-mono bg-stone-100 px-1">business_services</code>.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setServiceMode('create');
                  setServiceName('');
                  setServiceDesc('');
                  setServicePrice('');
                  setServiceImageUrl('');
                  setShowServiceModal(true);
                }}
                disabled={data.services_items.length >= data.content_summary.services_limit}
                className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4 text-[#C9A227]" /> Adicionar Serviço
              </button>
            </div>

            {data.services_items.length === 0 ? (
              <div className="p-8 text-center bg-stone-50 border border-dashed border-stone-300 rounded-2xl text-xs text-stone-500">
                Nenhum serviço cadastrado para este anunciante.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {data.services_items.map((svc, svcIndex) => (
                  <div
                    key={svc.id}
                    className={`p-4 rounded-2xl border text-xs space-y-2 shadow-xs transition-colors ${svc.is_active ? 'bg-white border-stone-300' : 'bg-stone-100 border-stone-300 opacity-75'
                      }`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <strong className="font-serif font-bold text-sm text-stone-900 block">{svc.name}</strong>
                        {svc.price_info && (
                          <span className="text-[11px] font-mono font-bold text-amber-900 block mt-0.5">{svc.price_info}</span>
                        )}
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${svc.is_active ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-300 text-stone-700'
                          }`}
                      >
                        {svc.is_active ? 'Ativo (Visível)' : 'Inativo (Oculto)'}
                      </span>
                    </div>

                    {svc.description && (
                      <FormattedText
                        content={svc.description}
                        className="text-stone-600 text-[11px] leading-relaxed"
                        collapsible
                        maxCollapsedLength={160}
                      />
                    )}

                    {svc.image_url && (
                      <button
                        type="button"
                        onClick={() => setPreviewServiceImage({ url: svc.image_url!, title: svc.name })}
                        className="group relative w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-50 cursor-pointer flex items-center justify-center p-1"
                        title="Clique para ampliar a imagem do serviço"
                      >
                        <img
                          src={svc.image_url}
                          alt={svc.name}
                          className="w-full h-auto max-h-80 object-contain rounded-lg transition-transform duration-300 group-hover:scale-[1.01]"
                        />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-bold text-white shadow-sm opacity-90 group-hover:opacity-100">
                          <ZoomIn className="w-3 h-3" /> Ampliar
                        </span>
                      </button>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          title="Mover para cima"
                          aria-label="Mover serviço para cima"
                          disabled={loading || svcIndex === 0}
                          onClick={() => handleMoveService(svc.id, 'up')}
                          className="px-1.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Mover para baixo"
                          aria-label="Mover serviço para baixo"
                          disabled={loading || svcIndex === data.services_items.length - 1}
                          onClick={() => handleMoveService(svc.id, 'down')}
                          className="px-1.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleServiceActive(svc.id, svc.is_active)}
                          className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${svc.is_active ? 'bg-stone-200 hover:bg-stone-300 text-stone-800' : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            }`}
                        >
                          {svc.is_active ? 'Inativar' : 'Ativar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setServiceMode('edit');
                            setEditingServiceId(svc.id);
                            setServiceName(svc.name);
                            setServiceDesc(svc.description || '');
                            setServicePrice(svc.price_info || '');
                            setServiceImageUrl(svc.image_url || '');
                            setShowServiceModal(true);
                          }}
                          className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-lg flex items-center gap-1 text-[11px] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Editar
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPendingDelete({ kind: 'service', id: svc.id, label: 'este serviço' })}
                        className="text-rose-700 hover:text-rose-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SEÇÃO 4: BENEFÍCIOS FRATERNOS (business_benefits) */}
          <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <Tag className="w-5 h-5 text-[#3B0B14]" />
                  <span>Benefícios Fraternos ({data.benefits_items.filter(b => b.is_active).length} ativos / {data.content_summary.benefits_limit} cota)</span>
                </h3>
                <p className="text-xs text-stone-500 mt-0.5">
                  Gerencie condições exclusivas para Irmãos na tabela <code className="font-mono bg-stone-100 px-1">business_benefits</code>.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setBenefitMode('create');
                  setBenefitTitle('');
                  setBenefitDesc('');
                  setBenefitDiscount('');
                  setBenefitExternalUrl('');
                  setShowBenefitModal(true);
                }}
                disabled={data.benefits_items.length >= data.content_summary.benefits_limit}
                className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4 text-[#C9A227]" /> Adicionar Benefício
              </button>
            </div>

            {data.benefits_items.length === 0 ? (
              <div className="p-8 text-center bg-stone-50 border border-dashed border-stone-300 rounded-2xl text-xs text-stone-500">
                Nenhum benefício fraterno cadastrado para este anunciante.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.benefits_items.map((ben) => (
                  <div
                    key={ben.id}
                    className={`p-4 rounded-2xl border text-xs space-y-2 shadow-xs transition-colors ${ben.is_active ? 'bg-white border-amber-300/80' : 'bg-stone-100 border-stone-300 opacity-75'
                      }`}
                  >
                    <div className="flex justify-between items-start">
                      <div>
                        <strong className="font-serif font-bold text-sm text-stone-900 block">{ben.title}</strong>
                        {ben.discount_percentage && (
                          <span className="px-2 py-0.5 bg-amber-100 text-amber-900 rounded-full font-bold text-[10px] inline-block mt-1">
                            {ben.discount_percentage}% Desconto
                          </span>
                        )}
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${ben.is_active ? 'bg-emerald-100 text-emerald-900' : 'bg-stone-300 text-stone-700'
                          }`}
                      >
                        {ben.is_active ? 'Ativo (Visível)' : 'Inativo (Oculto)'}
                      </span>
                    </div>

                    <p className="text-stone-600 text-[11px] leading-relaxed">{ben.description}</p>
                    {ben.external_url && (
                      <a
                        href={/^https?:\/\//i.test(ben.external_url) ? ben.external_url : `https://${ben.external_url}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-bold text-[#3B0B14] underline underline-offset-2 inline-block truncate max-w-full"
                      >
                        🔗 {ben.external_url}
                      </a>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleBenefitActive(ben.id, ben.is_active)}
                          className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${ben.is_active ? 'bg-stone-200 hover:bg-stone-300 text-stone-800' : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            }`}
                        >
                          {ben.is_active ? 'Inativar' : 'Ativar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBenefitMode('edit');
                            setEditingBenefitId(ben.id);
                            setBenefitTitle(ben.title);
                            setBenefitDesc(ben.description || '');
                            setBenefitDiscount(ben.discount_percentage && ben.discount_percentage > 0 ? ben.discount_percentage : '');
                            setBenefitExternalUrl(ben.external_url || '');
                            setShowBenefitModal(true);
                          }}
                          className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-lg flex items-center gap-1 text-[11px] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Editar
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPendingDelete({ kind: 'benefit', id: ben.id, label: 'este benefício fraterno' })}
                        className="text-rose-700 hover:text-rose-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SESSÃO DE EVENTOS DA EMPRESA */}
          <div className="space-y-4 pt-4 border-t border-stone-200">
            <div className="flex justify-between items-center">
              <div>
                <h4 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <Calendar className="w-5 h-5 text-[#3B0B14]" /> Eventos da Empresa ({data.events_items?.length || 0})
                </h4>
                <p className="text-xs text-stone-500 mt-0.5">
                  Agendamento de feiras, palestras, lançamentos e encontros da empresa.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setEventMode('create');
                  setEditingEventId(null);
                  setEventTitle('');
                  setEventDesc('');
                  setEventStartsAt('');
                  setEventEndsAt('');
                  setEventLocation('');
                  setEventCoverUrl('');
                  setEventStatus('published');
                  setShowEventModal(true);
                }}
                className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs font-serif"
              >
                <Plus className="w-4 h-4 text-[#C9A227]" /> + Novo Evento
              </button>
            </div>

            {data.events_items && data.events_items.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.events_items.map((ev) => (
                  <div key={ev.id} className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-2 text-xs font-serif">
                    {ev.cover_image_url && (
                      <div className="w-full h-28 rounded-xl overflow-hidden bg-stone-200 mb-2 border border-stone-300">
                        <img src={ev.cover_image_url} alt={ev.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="flex justify-between items-start">
                      <strong className="text-stone-900 text-sm font-bold">{ev.title}</strong>
                      <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${ev.publication_status === 'published' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
                        }`}>
                        {ev.publication_status === 'published' ? 'Publicado' : 'Rascunho'}
                      </span>
                    </div>

                    <div className="text-stone-600 text-[11px] space-y-1">
                      <div>📅 <strong>Início:</strong> <span suppressHydrationWarning>{formatDateTimeBR(ev.starts_at)}</span></div>
                      {ev.ends_at && <div>🏁 <strong>Término:</strong> <span suppressHydrationWarning>{formatDateTimeBR(ev.ends_at)}</span></div>}
                      {ev.location_name && <div>📍 <strong>Local:</strong> {ev.location_name}</div>}
                      {ev.description && <p className="text-stone-700 mt-1 italic">{ev.description}</p>}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                      <button
                        type="button"
                        onClick={() => {
                          setEventMode('edit');
                          setEditingEventId(ev.id);
                          setEventTitle(ev.title);
                          setEventDesc(ev.description || '');
                          setEventStartsAt(ev.starts_at ? new Date(ev.starts_at).toISOString().slice(0, 16) : '');
                          setEventEndsAt(ev.ends_at ? new Date(ev.ends_at).toISOString().slice(0, 16) : '');
                          setEventLocation(ev.location_name || '');
                          setEventCoverUrl(ev.cover_image_url || '');
                          setEventStatus(ev.publication_status as any);
                          setShowEventModal(true);
                        }}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-lg flex items-center gap-1 text-[11px] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete({ kind: 'event', id: ev.id, label: 'este evento' })}
                        className="text-rose-700 hover:text-rose-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 bg-stone-50 border border-stone-200 rounded-2xl text-center text-xs text-stone-500 font-serif">
                Nenhum evento cadastrado para esta empresa.
              </div>
            )}
          </div>

          {/* SESSÃO DE POSTS & NOVIDADES */}
          <div className="space-y-4 pt-4 border-t border-stone-200">
            <div className="flex justify-between items-center">
              <div>
                <h4 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                  <Newspaper className="w-5 h-5 text-[#3B0B14]" /> Publicações &amp; Novidades ({data.posts_items?.length || 0})
                </h4>
                <p className="text-xs text-stone-500 mt-0.5">
                  Notícias, comunicados, artigos e atualizações divulgadas pela empresa.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setPostMode('create');
                  setEditingPostId(null);
                  setPostTitle('');
                  setPostSummary('');
                  setPostContent('');
                  setPostStatus('published');
                  setShowPostModal(true);
                }}
                className="px-3.5 py-1.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs font-serif"
              >
                <Plus className="w-4 h-4 text-[#C9A227]" /> + Nova Publicação
              </button>
            </div>

            {data.posts_items && data.posts_items.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.posts_items.map((post) => (
                  <div key={post.id} className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-2 text-xs font-serif">
                    <div className="flex justify-between items-start">
                      <strong className="text-stone-900 text-sm font-bold">{post.title}</strong>
                      <span className={`px-2.5 py-0.5 rounded-full font-bold text-[10px] ${post.publication_status === 'published' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
                        }`}>
                        {post.publication_status === 'published' ? 'Publicado' : 'Rascunho'}
                      </span>
                    </div>

                    {post.summary && <p className="text-stone-700 font-semibold text-[11px]">{post.summary}</p>}
                    <p className="text-stone-600 text-[11px] line-clamp-3">{post.content}</p>
                    <span className="text-[10px] text-stone-400 block" suppressHydrationWarning>Publicado em: {formatDateBR(post.created_at)}</span>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
                      <button
                        type="button"
                        onClick={() => {
                          setPostMode('edit');
                          setEditingPostId(post.id);
                          setPostTitle(post.title);
                          setPostSummary(post.summary || '');
                          setPostContent(post.content);
                          setPostStatus(post.publication_status as any);
                          setShowPostModal(true);
                        }}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold rounded-lg flex items-center gap-1 text-[11px] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDelete({ kind: 'post', id: post.id, label: 'esta publicação' })}
                        className="text-rose-700 hover:text-rose-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Excluir
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 bg-stone-50 border border-stone-200 rounded-2xl text-center text-xs text-stone-500 font-serif">
                Nenhuma publicação cadastrada para esta empresa.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ABA 4: PLANO & COTAS */}
      {activeTab === 'plano' && (
        <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-6">
          <div className="flex justify-between items-center border-b border-stone-200 pb-3">
            <div>
              <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                <Layers className="w-5 h-5 text-[#3B0B14]" /> Cotas e Direitos do Plano {getCommercialPlanName(data.subscription.plan_name)}
              </h3>
              <p className="text-xs text-stone-500">
                Acompanhe as cotas cadastradas e gerencie upgrades ou downgrades comerciais do anunciante.
              </p>
            </div>
            <span className="px-3 py-1 bg-[#3B0B14] text-[#C9A227] font-bold text-xs rounded-full uppercase tracking-wider">
              Plano Atual: {getCommercialPlanName(data.business.plan_code)}
            </span>
          </div>

          {/* SUMMARY CARDS DE COTAS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl">
              <span className="text-stone-500 block font-bold">Galeria de Fotos:</span>
              <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                {data.content_summary.gallery_count} / {data.content_summary.gallery_limit}
              </p>
            </div>
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl">
              <span className="text-stone-500 block font-bold">Serviços:</span>
              <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                {data.content_summary.services_count} / {data.content_summary.services_limit}
              </p>
            </div>
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl">
              <span className="text-stone-500 block font-bold">Benefícios:</span>
              <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                {data.content_summary.benefits_count} / {data.content_summary.benefits_limit}
              </p>
            </div>
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl">
              <span className="text-stone-500 block font-bold">Eventos & Posts:</span>
              <p className="text-2xl font-serif font-bold text-stone-900 mt-1">
                {data.content_summary.events_count} / {data.content_summary.events_limit}
              </p>
            </div>
          </div>

          {/* PAINEL DE GESTÃO DE UPGRADE / DOWNGRADE DE PLANO */}
          <form onSubmit={handleUpdatePlan} className="p-5 bg-stone-50 border border-stone-300 rounded-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-2">
              <h4 className="font-serif font-bold text-sm text-stone-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#C9A227]" /> Alterar Plano Comercial (Upgrade / Downgrade)
              </h4>
              <span className="text-[11px] text-stone-500">Alteração auditada no sistema</span>
            </div>

            {planMessage && (
              <div
                className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${planMessage.type === 'success'
                  ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                  : 'bg-red-100 text-red-900 border border-red-300'
                  }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{planMessage.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {data.available_plans.map((p) => {
                const isCurrent = data.business.plan_code === p.code;
                const isSelected = selectedPlanCode === p.code;
                return (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => setSelectedPlanCode(p.code as any)}
                    className={`p-4 rounded-xl border text-left transition-all cursor-pointer relative ${isSelected
                      ? 'bg-[#3B0B14] text-white border-[#C9A227] shadow-md ring-2 ring-[#C9A227]/40'
                      : 'bg-white text-stone-900 border-stone-300 hover:border-stone-400'
                      }`}
                  >
                    {isCurrent && (
                      <span className="absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                        Atual
                      </span>
                    )}
                    <span className={`text-[10px] font-bold uppercase tracking-wider block ${isSelected ? 'text-[#C9A227]' : 'text-stone-500'}`}>
                      {p.amount_brl === 0 ? 'Gratuito' : `R$ ${p.amount_brl.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} / ano`}
                    </span>
                    <h5 className="font-serif font-bold text-sm mt-1">{getCommercialPlanName(p.code || p.title)}</h5>
                    <p className={`text-xs mt-1 ${isSelected ? 'text-stone-300' : 'text-stone-500'}`}>{p.description || `Parcelamento em até ${p.installments_max}x.`}</p>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-bold text-stone-800">
                Justificativa Operacional da Alteração de Plano *
              </label>
              <textarea
                rows={2}
                value={planJustification}
                onChange={(e) => setPlanJustification(e.target.value)}
                placeholder="Ex: Upgrade solicitado via atendimento comercial ou ajuste de cota contratual."
                className="w-full p-2.5 bg-white border border-stone-300 rounded-xl text-xs text-stone-900 outline-none focus:border-[#3B0B14]"
                required
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={updatingPlan || selectedPlanCode === data.business.plan_code}
                className="px-5 py-2.5 bg-[#3B0B14] hover:bg-[#4B161B] disabled:opacity-50 text-[#C9A227] font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer"
              >
                {updatingPlan ? <Loader2 className="w-4 h-4 animate-spin text-[#C9A227]" /> : <Save className="w-4 h-4" />}
                <span>Confirmar Upgrade / Downgrade de Plano</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ABA 5: CONTRATO */}
      {activeTab === 'contrato' && !data.contract && (
        <div className="bg-white border border-stone-300 rounded-2xl p-8 shadow-xs text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-500">
            <FileText className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-serif font-bold text-lg text-stone-900">Contrato ainda não gerado</h3>
            <p className="mt-1 text-sm text-stone-500">
              Esta empresa não possui contrato, snapshot ou aceite registrados.
            </p>
          </div>
          <Link
            href={`/admin/empresas/${data.business.id}/contratacao`}
            className="inline-flex items-center gap-2 rounded-xl bg-[#3B0B14] px-5 py-2.5 text-xs font-bold text-[#C9A227] hover:bg-[#4B161B]"
          >
            Iniciar contratação
            <ExternalLink className="h-4 w-4" />
          </Link>
        </div>
      )}
      {activeTab === 'contrato' && data.contract && (
        <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-stone-200 pb-4">
            <div>
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#3B0B14]" />
                <span>Contrato Digital de Adesão Comercial</span>
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Instrumento formal homologado por aceite eletrônico com chancela de integridade criptográfica SHA-256.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleCopyContractText}
                className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs rounded-xl border border-stone-300 transition-all flex items-center gap-1.5 cursor-pointer"
                title="Copiar texto para área de transferência"
              >
                <FileText className="w-4 h-4 text-stone-600" /> Copiar Texto
              </button>

              <button
                type="button"
                onClick={() => setShowContractModal(true)}
                className="px-3.5 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 font-bold text-xs rounded-xl border border-stone-300 transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4 text-stone-600" /> Tela Cheia
              </button>

              <button
                type="button"
                onClick={handlePrintContractPDF}
                className="px-4 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Save className="w-4 h-4 text-[#C9A227]" /> Salvar em PDF / Imprimir
              </button>
            </div>
          </div>

          {/* Dossiê de Integridade do Contrato */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-1">
              <span className="text-stone-500 font-bold block">Status Jurídico:</span>
              <span className={`inline-block px-3 py-1 font-bold rounded-full ${contractSigned ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
                {contractSigned ? '✓ Assinado e válido' : 'Assinatura pendente'}
              </span>
            </div>
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-1">
              <span className="text-stone-500 font-bold block">Data e Hora da Assinatura:</span>
              <strong className="text-stone-900 font-mono text-xs block" suppressHydrationWarning>
                {data.contract?.signed_at
                  ? formatDateTimeBR(data.contract.signed_at)
                  : 'Ainda não assinado'}
              </strong>
            </div>
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-1">
              <span className="text-stone-500 font-bold block">Assinatura SHA-256:</span>
              <strong className="text-stone-800 font-mono text-[11px] block truncate" title={data.contract?.sha256_hash}>
                {data.contract.sha256_hash}
              </strong>
            </div>
          </div>

          {/* Visualizador do Papel Timbrado Oficial do Contrato */}
          <div className="space-y-2">
            <div className="flex justify-between items-center text-xs font-bold text-stone-700">
              <span>Papel Timbrado Oficial — Cópia Registrada</span>
              <span className="text-stone-400 font-mono">Versão: {data.contract?.version || 'v1.0'}</span>
            </div>

            {/* Documento Timbrado */}
            <div className="p-8 bg-[#FAF8F5] border-2 border-[#3B0B14] rounded-3xl shadow-md space-y-6 relative overflow-hidden">
              {/* Borda interna decorativa em tom dourado */}
              <div className="absolute inset-2 border border-[#C9A227]/40 rounded-2xl pointer-events-none" />

              {/* Barra Bordô Institucional com Logo na Esquerda (Sem Fundo Branco) e Título Centralizado */}
              <div className="bg-[#3B0B14] -mx-8 -mt-8 p-5 rounded-t-3xl border-b-2 border-[#C9A227] grid grid-cols-[80px_1fr_80px] items-center shadow-md">
                <img
                  src="/logoconexao_red.png"
                  alt="Conexão Maçônica Logo"
                  className="h-14 object-contain"
                />
                <div className="text-center space-y-0.5">
                  <h4 className="font-serif font-extrabold text-xl text-[#C9A227] tracking-wider uppercase drop-shadow-sm">
                    CONEXÃO MAÇÔNICA
                  </h4>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-stone-200">
                    GUIA DE EMPRESAS E SERVIÇOS MAÇÔNICOS
                  </p>
                </div>
                <div className="w-[80px]" />
              </div>

              {/* Faixa de Destaque do Título do Contrato */}
              <div className="text-center py-2.5 px-4 bg-[#3B0B14]/5 border-y-2 border-[#3B0B14]/20 rounded-xl my-3">
                <h5 className="font-serif font-extrabold text-sm sm:text-base text-[#3B0B14] uppercase tracking-wide">
                  Contrato de Prestação de Serviços de Publicidade e Presença Comercial Digital
                </h5>
              </div>

              {/* Corpo do Texto Contratual */}
              <div className="font-serif text-xs text-stone-900 leading-relaxed whitespace-pre-wrap max-h-[450px] overflow-y-auto select-text pr-2 text-justify">
                {contractTextForPlainDisplay(data.contract?.rendered_text) || 'Carregando termo contratual...'}
              </div>

              {data.contract.signature_image_data && (
                <div className="mx-auto w-full max-w-md space-y-2 border-t border-stone-300 pt-6 text-center">
                  <p className="font-serif text-xs font-bold uppercase tracking-wider text-[#3B0B14]">
                    Assinatura eletrônica do representante legal
                  </p>
                  <div className="flex min-h-28 items-center justify-center rounded-xl bg-white p-3">
                    <img
                      src={data.contract.signature_image_data}
                      alt={`Assinatura de ${data.contract.signer_name || data.business.name}`}
                      className="max-h-28 max-w-full object-contain"
                    />
                  </div>
                  <div className="border-t border-stone-700 pt-1.5 text-xs font-semibold text-stone-900">
                    {data.contract.signer_name || data.business.name}
                  </div>
                  <p className="text-[10px] text-stone-500" suppressHydrationWarning>
                    Registrada em {data.contract.signed_at ? formatDateTimeBR(data.contract.signed_at) : 'data não disponível'}
                  </p>
                </div>
              )}

              {/* Dossiê de Assinatura Eletrônica e Timbre de Segurança */}
              <div className="p-4 bg-white border border-[#C9A227]/60 rounded-xl space-y-1.5 font-serif text-[11px] text-stone-800 shadow-xs">
                <div className="font-serif font-bold text-xs text-[#3B0B14] border-b border-stone-200 pb-1 uppercase tracking-wider">
                  📜 Dossiê de Autenticidade e Assinatura Eletrônica (MP 2.200-2/2001)
                </div>
                <div>• <strong>Empresa Signatária:</strong> {data.business.name} ({data.business.legal_name || data.business.name})</div>
                <div>• <strong>Documento CNPJ/CPF:</strong> {data.business.cnpj_cpf || 'Registrado na Plataforma'}</div>
                <div>• <strong>Status Jurídico:</strong> {contractSigned ? 'CONTRATO ASSINADO E HOMOLOGADO' : 'AGUARDANDO ASSINATURA'}</div>
                <div suppressHydrationWarning>• <strong>Data/Hora de Aceite:</strong> {data.contract.signed_at ? formatDateTimeBR(data.contract.signed_at) : 'Ainda não assinado'}</div>
                <div className="truncate" title={data.contract.sha256_hash}>• <strong>Hash SHA-256:</strong> {data.contract.sha256_hash}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABA 6: PAGAMENTOS & COBRANÇA */}
      {activeTab === 'pagamentos' && (
        <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-6 font-serif">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-stone-200 pb-4">
            <div>
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-[#3B0B14]" />
                <span>Histórico de Pagamentos &amp; Cobrança</span>
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Acompanhamento detalhado das faturas, datas de pagamento, meio de pagamento e vigência da assinatura.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-3 py-1 font-bold text-xs rounded-full flex items-center gap-1.5 border shadow-xs ${data.subscription.status === 'active' ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-amber-100 text-amber-900 border-amber-300'}`}>
                {data.subscription.status === 'active' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <History className="w-4 h-4 text-amber-700" />}
                <span>{{ active: 'Assinatura ativa', pending: 'Assinatura pendente', past_due: 'Assinatura em atraso', canceled: 'Assinatura cancelada', expired: 'Assinatura expirada', not_found: 'Sem assinatura registrada' }[data.subscription.status]} ({getCommercialPlanName(data.subscription.plan_name)})</span>
              </span>
              <button
                type="button"
                onClick={() => openBillingCorrectionModal()}
                className="px-3 py-1.5 rounded-xl bg-[#3B0B14] hover:bg-[#4B161B] text-[#C9A227] font-bold text-xs flex items-center gap-1.5 border border-[#C9A227]/40 cursor-pointer shadow-xs"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Corrigir Plano / Cobrança</span>
              </button>
            </div>
          </div>

          {/* Cards de Resumo da Assinatura Atual */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-1">
              <span className="text-stone-500 font-bold block">Plano Contratado:</span>
              <strong className="text-base font-serif font-bold text-[#3B0B14] block">
                {getCommercialPlanName(data.subscription.plan_name)}
              </strong>
              <span className="text-stone-500 block">
                {data.subscription.amount_brl !== null
                  ? `R$ ${data.subscription.amount_brl.toLocaleString('pt-BR', { minimumFractionDigits: 2 })} / ${data.commercial_terms?.billing_cycle === 'biennial' ? '2 anos' : 'ano'}`
                  : 'Valor contratado não disponível'}
              </span>
              {data.commercial_terms?.payment_method && ['permuta_100', 'parceria', 'permuta_50'].includes(data.commercial_terms.payment_method) && (
                <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 border border-purple-300 font-bold text-[10px]">
                  {data.commercial_terms.payment_method === 'permuta_100'
                    ? 'Permuta 100%'
                    : data.commercial_terms.payment_method === 'parceria'
                      ? 'Parceria 100%'
                      : 'Permuta 50%'}
                </span>
              )}
            </div>

            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-1">
              <span className="text-stone-500 font-bold block">Início da vigência:</span>
              <strong className="text-stone-900 font-serif text-sm block" suppressHydrationWarning>
                {data.subscription.start_date ? formatDateTimeBR(data.subscription.start_date) : 'Não disponível'}
              </strong>
              <span className="text-stone-500 text-[11px] block">Período registrado na assinatura</span>
            </div>

            <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl space-y-1">
              <span className="text-stone-500 font-bold block">Próximo Vencimento / Renovação:</span>
              <strong className="text-stone-900 font-serif text-sm block" suppressHydrationWarning>
                {data.subscription.next_billing_date ? formatDateBR(data.subscription.next_billing_date) : 'Não disponível'}
              </strong>
              <span className="text-stone-500 text-[11px] block">Fim do período vigente</span>
            </div>
          </div>

          {/* Tabela Detalhada do Histórico de Faturas / Pagamentos */}
          <div className="space-y-3">
            <h4 className="font-serif font-bold text-sm text-stone-900 flex items-center gap-2">
              <History className="w-4 h-4 text-[#3B0B14]" />
              <span>Faturas e Transações Registradas</span>
            </h4>

            {data.payments_history && data.payments_history.length > 0 ? (
              <div className="overflow-x-auto border border-stone-200 rounded-2xl">
                <table className="w-full text-left text-xs text-stone-800">
                  <thead className="bg-stone-100 text-stone-700 uppercase font-serif text-[10px] tracking-wider border-b border-stone-200">
                    <tr>
                      <th className="py-3 px-4">Fatura</th>
                      <th className="py-3 px-4">Data do Pagamento</th>
                      <th className="py-3 px-4">Forma de Pagamento</th>
                      <th className="py-3 px-4">Valor</th>
                      <th className="py-3 px-4 text-right">Status da Fatura</th>
                      <th className="py-3 px-4 text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200 bg-white font-serif">
                    {data.payments_history.map((pay) => (
                      <tr key={pay.id} className="hover:bg-stone-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-stone-900">
                          {pay.invoice_number}
                        </td>
                        <td className="py-3.5 px-4 text-stone-700" suppressHydrationWarning>
                          {pay.date ? formatDateTimeBR(pay.date) : `Sem pagamento (vence em ${formatDateBR(pay.due_date ? `${pay.due_date}T12:00:00` : null)})`}
                        </td>
                        <td className="py-3.5 px-4">
                          {pay.payment_method ? (
                            <span className="px-2.5 py-1 bg-stone-100 text-stone-800 font-bold rounded-lg border border-stone-300 inline-flex items-center gap-1.5 text-[11px]">
                              <CreditCard className="w-3.5 h-3.5 text-stone-600" />
                              {{ pix: 'PIX', credit_card: 'Cartão de crédito', bank_slip: 'Boleto', manual_transfer: 'Transferência manual' }[pay.payment_method] || pay.payment_method}
                              {pay.provider_code ? ` · ${pay.provider_code}` : ''}
                            </span>
                          ) : <span className="text-stone-500">Não informado</span>}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-[#3B0B14]">
                          R$ {pay.amount_brl.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <span className={`px-2.5 py-1 font-bold rounded-full text-[11px] inline-flex items-center gap-1 border ${pay.status === 'paid' ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : pay.status === 'overdue' || pay.status === 'uncollectible' ? 'bg-rose-100 text-rose-900 border-rose-300' : 'bg-amber-100 text-amber-900 border-amber-300'}`}>
                            {pay.status === 'paid' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                            {pay.status_label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => openBillingCorrectionModal(pay)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-300 text-[11px] font-bold cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Editar
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 bg-stone-50 border border-stone-200 rounded-2xl text-center text-xs text-stone-500">
                Nenhuma fatura ou transação financeira registrada para esta empresa.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Correção Unificada de Plano, Assinatura e Fatura */}
      {billingEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/70 p-4 backdrop-blur-xs">
          <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-2xl border border-stone-300 bg-white p-6 shadow-2xl text-left space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <span className="px-2.5 py-0.5 rounded-full bg-[#3B0B14] text-[#C9A227] font-bold text-[10px] uppercase">
                  Sincronização Financeira 360º
                </span>
                <h3 className="font-serif font-bold text-lg text-stone-900 mt-1">
                  Corrigir Plano, Assinatura &amp; Pagamento
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBillingEditModalOpen(false)}
                className="text-stone-400 hover:text-stone-700 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveBillingCorrection} className="space-y-4 text-xs">
              {billingCorrectionError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                  {billingCorrectionError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Plano Comercial</label>
                  <select
                    value={billingEditPlanCode}
                    onChange={(e) => setBillingEditPlanCode(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-semibold"
                  >
                    <option value="esquadro">Plano Esquadro</option>
                    <option value="compasso">Plano Compasso</option>
                    <option value="acacia">Plano Acácia</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">Condição / Modalidade</label>
                  <select
                    value={billingEditModality}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setBillingEditModality(val);
                      if (val === 'permuta_100' || val === 'parceria') {
                        setBillingEditAmountBrl('0.00');
                      }
                    }}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-semibold"
                  >
                    <option value="padrao">Cobrança Padrão / Com Desconto</option>
                    <option value="permuta_100">Permuta 100% (Sem Cobrança)</option>
                    <option value="parceria">Parceria 100% / Cortesia</option>
                    <option value="permuta_50">Permuta 50% + Saldo</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">Status da Assinatura</label>
                  <select
                    value={billingEditSubStatus}
                    onChange={(e) => setBillingEditSubStatus(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-semibold"
                  >
                    <option value="pending">Pendente (Não pago)</option>
                    <option value="active">Assinatura Ativa</option>
                    <option value="past_due">Em Atraso</option>
                    <option value="canceled">Cancelada</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">Status da Fatura</label>
                  <select
                    value={billingEditInvoiceStatus}
                    onChange={(e) => setBillingEditInvoiceStatus(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-semibold"
                  >
                    <option value="open">Em aberto (Não paga)</option>
                    <option value="paid">Paga / Confirmada</option>
                    <option value="overdue">Vencida / Em atraso</option>
                    <option value="void">Cancelada / Anulada</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">Valor Negociado (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={billingEditModality === 'permuta_100' || billingEditModality === 'parceria'}
                    value={billingEditAmountBrl}
                    onChange={(e) => setBillingEditAmountBrl(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">Parcelas</label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    disabled={billingEditModality === 'permuta_100' || billingEditModality === 'parceria'}
                    value={billingEditInstallments}
                    onChange={(e) => setBillingEditInstallments(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-bold"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={billingEditSyncCommercial}
                  onChange={(e) => setBillingEditSyncCommercial(e.target.checked)}
                  className="mt-0.5 rounded border-stone-300 text-[#3B0B14]"
                />
                <span className="text-[11px] text-stone-700">
                  Sincronizar etapa comercial automaticamente (ex: voltar de <strong>Pagamento confirmado</strong> para <strong>Aguardando pagamento</strong> se marcado como não pago).
                </span>
              </label>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Justificativa de Auditoria *</label>
                <input
                  type="text"
                  required
                  value={billingEditJustification}
                  onChange={(e) => setBillingEditJustification(e.target.value)}
                  placeholder="Ex: Correção de plano após upgrade para Acácia; cobrança marcada incorretamente no início."
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setBillingEditModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingBillingCorrection}
                  className="px-4 py-2 rounded-xl bg-[#3B0B14] hover:bg-[#4B161B] text-[#C9A227] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {savingBillingCorrection ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Salvar & Sincronizar nas 3 Telas</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ABA 7: ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
            <h3 className="font-serif font-bold text-base text-stone-900 border-b border-stone-200 pb-3 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#3B0B14]" /> Performance & Interações (Últimos 30 dias)
            </h3>

            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
              <div className="p-3.5 bg-amber-50/70 border border-amber-300/80 rounded-2xl">
                <span className="text-amber-950 block font-bold">Visualizações Totais (Oficial):</span>
                <p className="text-2xl font-serif font-bold text-[#3B0B14] mt-1">
                  {((data.analytics_summary as any).total_views ?? data.analytics_summary.views_30d).toLocaleString('pt-BR')}
                </p>
              </div>
              <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl">
                <span className="text-stone-500 block font-bold">Visualizações (30 dias):</span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{data.analytics_summary.views_30d.toLocaleString('pt-BR')}</p>
              </div>
              <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl">
                <span className="text-stone-500 block font-bold">Interações:</span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{data.analytics_summary.interactions_30d}</p>
              </div>
              <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl">
                <span className="text-stone-500 block font-bold">Cliques WhatsApp:</span>
                <p className="text-2xl font-serif font-bold text-emerald-800 mt-1">{data.analytics_summary.whatsapp_clicks_30d}</p>
              </div>
              <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl">
                <span className="text-stone-500 block font-bold">Solicitações Rota GPS:</span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{data.analytics_summary.route_clicks_30d}</p>
              </div>
              <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl">
                <span className="text-stone-500 block font-bold">Visitas ao Website:</span>
                <p className="text-2xl font-serif font-bold text-stone-900 mt-1">{data.analytics_summary.website_clicks_30d}</p>
              </div>
            </div>
          </div>
          <ConnectionMetricsCard businessId={data.business.id} />
        </div>
      )}

      {/* ABA 8: RECONHECIMENTOS & SELOS INSTITUCIONAIS */}
      {activeTab === 'reconhecimentos' && (
        <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-6 text-left">
          <div className="flex justify-between items-center border-b border-stone-200 pb-3">
            <div>
              <h3 className="font-serif font-bold text-base text-stone-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#C9A227]" /> Gestão de Reconhecimentos Institucionais
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Plano Atual da Empresa: <strong className="text-stone-900">{getCommercialPlanName(data.business.plan_code)}</strong>
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowRecognitionModal(true)}
              className="px-4 py-2 bg-[#3B0B14] hover:bg-[#4B161B] text-[#C9A227] text-xs font-bold rounded-xl border border-[#C9A227]/40 shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-[#C9A227]" />
              <span>Gerenciar Selos</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              {
                key: 'pedra_fundamental',
                title: 'Pedra Fundamental',
                active: data.business.is_pedra_fundamental,
                subtitle: data.business.is_pedra_fundamental ? '✓ Ativo no Perfil Público' : 'Não Concedido',
              },
              {
                key: 'empresa_verificada',
                title: 'Empresa Verificada',
                active: Boolean(data.business.is_verified || data.masonic_link_detail?.status === 'verified'),
                subtitle: (data.business.is_verified || data.masonic_link_detail?.status === 'verified')
                  ? '✓ Ativo (Vínculo Cadastral Aprovado)'
                  : 'Inativo (Pendente de Validação Cadastral)',
              },
            ].map((seal) => (
              <div
                key={seal.key}
                className={`p-4 rounded-xl border flex items-center justify-between text-xs font-semibold ${seal.active
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-stone-50 border-stone-200 text-stone-500'
                  }`}
              >
                <div>
                  <span className="font-serif font-bold text-sm block">{seal.title}</span>
                  <span className="text-[11px] font-mono">{seal.subtitle}</span>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${seal.active
                    ? 'bg-emerald-200 text-emerald-900'
                    : 'bg-stone-200 text-stone-600'
                    }`}
                >
                  {seal.active ? 'Ativo' : 'Inativo'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}


      {/* ABA 9: NOTIFICAÇÕES */}
      {activeTab === 'notificacoes' && (
        <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
          <h3 className="font-serif font-bold text-base text-stone-900 border-b border-stone-200 pb-3 flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#3B0B14]" /> Central de Notificações enviadas ao Anunciante
          </h3>
          <p className="text-xs text-stone-500">Nenhuma notificação crítica pendente para este anunciante.</p>
        </div>
      )}

      {/* ABA 10: TIMELINE ÚNICA & AUDITORIA */}
      {(activeTab === 'auditoria' || activeTab === 'resumo') && (
        <div className="bg-white border border-stone-300 rounded-2xl p-6 shadow-xs space-y-4">
          <h3 className="font-serif font-bold text-base text-stone-900 border-b border-stone-200 pb-3 flex items-center gap-2">
            <History className="w-5 h-5 text-[#3B0B14]" /> Timeline Operacional & Audit Trail
          </h3>

          <div className="space-y-3">
            {data.audit_timeline.map((log) => (
              <div key={log.id} className="p-3.5 bg-stone-50 border border-stone-200 rounded-xl text-xs flex items-start gap-3">
                <Clock className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" />
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-stone-900 font-bold">{log.action}</strong>
                    <span className="text-[10px] text-stone-400 font-mono" suppressHydrationWarning>
                      {formatDateTimeBR(log.date)}
                    </span>
                  </div>
                  <p className="text-stone-600 mt-0.5">{log.description}</p>
                  <span className="text-[10px] text-stone-400 block mt-1">Por: {log.performed_by}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL: SUSPENDER / REATIVAR COM JUSTIFICATIVA MANDATÓRIA */}
      {pendingDelete && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-stone-950/75 p-4 backdrop-blur-sm">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-confirmation-title"
            className="w-full max-w-md rounded-2xl border border-stone-300 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-rose-100 p-2 text-rose-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h2 id="delete-confirmation-title" className="font-serif text-lg font-bold text-stone-900">Confirmar exclusão</h2>
                <p className="text-sm leading-relaxed text-stone-600">
                  Deseja realmente excluir {pendingDelete.label}? Esta ação não poderá ser desfeita.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-100"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmPendingDelete}
                className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800"
              >
                Excluir definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {showStatusModal && (
        <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border border-stone-300 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl text-left">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-600" />
                <span>{targetStatus === 'suspended' ? 'Suspender Anúncio' : 'Reativar Anúncio'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              Esta ação alterará a visibilidade do anúncio no Guia Maçônico. Informe a justificativa obrigatória para o registro de auditoria.
            </p>

            <div className="space-y-1 text-xs">
              <label className="block font-bold text-stone-800">Justificativa Operacional:</label>
              <textarea
                rows={3}
                placeholder="Ex: Suspensão temporária a pedido do anunciante ou pendência financeira."
                value={statusJustification}
                onChange={(e) => setStatusJustification(e.target.value)}
                className="w-full p-3 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900 outline-none focus:border-rose-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowStatusModal(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleToggleStatus}
                disabled={loading}
                className={`px-5 py-2 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md ${targetStatus === 'suspended'
                  ? 'bg-rose-700 hover:bg-rose-800 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Save className="w-4 h-4" />}
                <span>Confirmar & Registrar Auditoria</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GERENCIAR RECONHECIMENTOS FRATERNOS */}
      {showRecognitionModal && (
        <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border border-stone-300 rounded-2xl p-6 max-w-lg w-full space-y-4 shadow-2xl text-left">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#C9A227]" /> Gerenciar Reconhecimentos Fraternos
              </h3>
              <button
                type="button"
                onClick={() => setShowRecognitionModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block font-bold text-stone-800">Selecione o Selo:</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { key: 'is_pedra_fundamental', label: 'Pedra Fundamental' },
                  { key: 'is_verified', label: 'Selo de Verificação' },
                ].map((rec) => (
                  <button
                    key={rec.key}
                    type="button"
                    onClick={() => setTargetRecognitionKey(rec.key as any)}
                    className={`p-2.5 rounded-xl text-xs font-bold border text-left cursor-pointer ${targetRecognitionKey === rec.key
                      ? 'bg-[#3B0B14] text-[#C9A227] border-[#C9A227]'
                      : 'bg-stone-50 text-stone-700 border-stone-300'
                      }`}
                  >
                    {rec.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-4 pt-2">
                <label className="font-bold text-stone-800">Ação:</label>
                <button
                  type="button"
                  onClick={() => setTargetRecognitionValue(true)}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer ${targetRecognitionValue ? 'bg-emerald-700 text-white' : 'bg-stone-100 text-stone-700'
                    }`}
                >
                  Conceder Selo
                </button>
                <button
                  type="button"
                  onClick={() => setTargetRecognitionValue(false)}
                  className={`px-3 py-1.5 rounded-xl font-bold text-xs cursor-pointer ${!targetRecognitionValue ? 'bg-rose-700 text-white' : 'bg-stone-100 text-stone-700'
                    }`}
                >
                  Revogar Selo
                </button>
              </div>

              <div className="space-y-1">
                <label className="block font-bold text-stone-800">Justificativa Operacional:</label>
                <textarea
                  rows={3}
                  placeholder="Ex: Empresa participante da Pedra Fundamental pioneira do ecossistema."
                  value={recognitionJustification}
                  onChange={(e) => setRecognitionJustification(e.target.value)}
                  className="w-full p-3 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900 outline-none focus:border-[#3B0B14]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRecognitionModal(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleToggleRecognition}
                disabled={loading}
                className="px-5 py-2 bg-[#3B0B14] hover:bg-[#4B161B] text-[#C9A227] font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Salvar Reconhecimento</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL: VERIFICAÇÃO DE VÍNCULO MAÇÔNICO */}
      {showMasonicModal && (
        <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border border-stone-300 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl text-left">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-amber-800" />
                <span>{targetMasonicStatus === 'verified' ? 'Aprovar Vínculo Maçônico' : 'Rejeitar Vínculo Maçônico'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowMasonicModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* AUDITORIA DO VÍNCULO */}
            <div className="p-3 bg-stone-50 border border-stone-200 rounded-xl space-y-2 text-xs">
              <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                <span className="text-stone-500 font-semibold">Anunciante / Titular:</span>
                <strong className="text-stone-900">{data.owner?.full_name || data.business.name}</strong>
              </div>
              <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                <span className="text-stone-500 font-semibold">Loja / Potência:</span>
                <strong className="text-stone-900">{data.masonic_link_detail?.lodge_name || 'Não informada'} ({data.masonic_link_detail?.potency || 'Potência não informada'})</strong>
              </div>
              <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                <span className="text-stone-500 font-semibold">Modalidade:</span>
                <span className="font-bold text-[#3B0B14]">
                  {isCunhada
                    ? '👑 Cunhada (Esposa de Maçom)'
                    : isSobrinho
                      ? '🏛️ Sobrinho(a) / Familiar de Maçom'
                      : '📐 Irmão Maçom'}
                </span>
              </div>
              {isFamilyOrSpouse && (
                <>
                  <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                    <span className="text-stone-500 font-semibold">
                      {isCunhada ? 'Irmão Cônjuge:' : 'Irmão Pai/Parente:'}
                    </span>
                    <strong className="text-[#3B0B14] font-serif">
                      {data.masonic_link_detail?.reference_mason_name
                        ? `Ir. ${data.masonic_link_detail.reference_mason_name}`
                        : '⚠️ Não informado'}
                    </strong>
                  </div>
                  {data.masonic_link_detail?.reference_mason_cim && (
                    <div className="flex items-center justify-between border-b border-stone-200 pb-1.5">
                      <span className="text-stone-500 font-semibold">CIM do Irmão:</span>
                      <strong className="font-mono text-stone-900">{data.masonic_link_detail.reference_mason_cim}</strong>
                    </div>
                  )}
                  {data.masonic_link_detail?.family_relationship && (
                    <div className="flex items-center justify-between">
                      <span className="text-stone-500 font-semibold">Parentesco:</span>
                      <span className="text-stone-800">{data.masonic_link_detail.family_relationship}</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {isFamilyOrSpouse && !data.masonic_link_detail?.reference_mason_name && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Aviso Importante:</strong> O nome do irmão ({isCunhada ? 'cônjuge' : 'pai'}) não está registrado. Recomendamos fechar este modal, clicar em &quot;Editar Vínculo&quot; e registrar o nome e CIM antes de aprovar.
                </span>
              </div>
            )}

            <p className="text-xs text-stone-600 leading-relaxed">
              Informe a justificativa ou nota de auditoria para {targetMasonicStatus === 'verified' ? 'verificar' : 'rejeitar'} este vínculo.
            </p>

            <div className="space-y-1 text-xs">
              <label className="block font-bold text-stone-800">Justificativa de Auditoria:</label>
              <textarea
                rows={3}
                placeholder="Ex: Documento de pertencimento verificado junto à Secretaria da Loja."
                value={masonicJustification}
                onChange={(e) => setMasonicJustification(e.target.value)}
                className="w-full p-3 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900 outline-none focus:border-[#3B0B14]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowMasonicModal(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => handleVerifyMasonicLink(targetMasonicStatus)}
                disabled={loading}
                className={`px-5 py-2 font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer text-white ${targetMasonicStatus === 'verified' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-rose-700 hover:bg-rose-800'
                  }`}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Check className="w-4 h-4" />}
                <span>Confirmar Decisão</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: GERENCIAR SERVIÇO */}
      {showServiceModal && (
        <div
          className="fixed inset-0 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto overscroll-contain"
          onWheel={(e) => e.stopPropagation()}
        >
          <form
            onSubmit={handleSaveService}
            onWheel={(e) => e.stopPropagation()}
            className="bg-white border border-stone-300 rounded-2xl p-6 max-w-xl w-full space-y-4 shadow-2xl text-left max-h-[90vh] overflow-y-auto overscroll-contain"
          >
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <Briefcase className="w-5 h-5 text-[#3B0B14]" />
                <span>{serviceMode === 'create' ? 'Adicionar Serviço' : 'Editar Serviço'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowServiceModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-stone-800 mb-1">Nome do Serviço *</label>
                <input
                  type="text"
                  value={serviceName}
                  onChange={(e) => setServiceName(e.target.value)}
                  placeholder="Ex: Consultoria Jurídica"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-bold outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Preço / Condição de Preço (Opcional)</label>
                <input
                  type="text"
                  value={servicePrice}
                  onChange={(e) => setServicePrice(e.target.value)}
                  placeholder="Ex: R$ 150,00 ou deixe em branco para NÃO exibir badge"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
                <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                  <span className="text-[10px] text-stone-500 font-medium">Atalhos rápidos:</span>
                  <button
                    type="button"
                    onClick={() => setServicePrice('')}
                    className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border transition-all cursor-pointer ${
                      !servicePrice ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-300'
                    }`}
                  >
                    {!servicePrice ? '✓ Sem Preço (Sem Badge)' : 'Remover Badge (Deixar em branco)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setServicePrice('Sob Consulta')}
                    className="text-[10px] px-2 py-0.5 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold border border-amber-300 cursor-pointer"
                  >
                    + "Sob Consulta"
                  </button>
                  <button
                    type="button"
                    onClick={() => setServicePrice('A partir de R$ ')}
                    className="text-[10px] px-2 py-0.5 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 font-semibold border border-stone-300 cursor-pointer"
                  >
                    + "A partir de..."
                  </button>
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">
                  Banner ou Imagem do Serviço (Opcional — pode substituir ou complementar o texto)
                </label>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#3B0B14] px-3 py-2 text-xs font-bold text-[#3B0B14] hover:bg-[#3B0B14] hover:text-[#C9A227] cursor-pointer shrink-0">
                      {uploadingServiceImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{uploadingServiceImage ? 'Enviando...' : 'Enviar Imagem'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        disabled={uploadingServiceImage}
                        onChange={async (e) => {
                          const rawFile = e.target.files?.[0];
                          e.target.value = '';
                          if (!rawFile) return;
                          setUploadingServiceImage(true);
                          setMessage(null);
                          try {
                            const optimized = await compressImageOnClient(rawFile, 1400, 0.86);
                            const fd = new FormData();
                            fd.append('businessId', data.business.id);
                            fd.append('file', optimized);
                            const res = await uploadAdminServiceImageAction(fd);
                            if (res.success && res.url) {
                              setServiceImageUrl(res.url);
                            } else {
                              setMessage({ type: 'error', text: res.error || 'Falha ao enviar imagem do serviço.' });
                            }
                          } catch (err: any) {
                            setMessage({ type: 'error', text: err?.message || 'Erro ao processar imagem.' });
                          } finally {
                            setUploadingServiceImage(false);
                          }
                        }}
                      />
                    </label>
                    <input
                      type="url"
                      value={serviceImageUrl}
                      onChange={(e) => setServiceImageUrl(e.target.value)}
                      placeholder="Ou cole a URL da imagem/banner (https://...)"
                      className="min-w-0 flex-1 px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                    />
                    {serviceImageUrl && (
                      <button
                        type="button"
                        onClick={() => setServiceImageUrl('')}
                        className="px-2.5 py-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 font-bold text-xs cursor-pointer"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                  {serviceImageUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewServiceImage({ url: serviceImageUrl, title: serviceName || 'Imagem do Serviço' })}
                      className="group relative w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-50 cursor-pointer flex items-center justify-center p-1"
                      title="Clique para ampliar a imagem"
                    >
                      <img src={serviceImageUrl} alt="Preview do serviço" className="w-full h-auto max-h-72 object-contain rounded-lg" />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-black/70 px-2 py-1 text-[10px] font-bold text-white shadow-sm">
                        <ZoomIn className="w-3 h-3" /> Ampliar
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Descrição em Texto (Opcional se enviar banner/imagem)</label>
                <RichTextEditor
                  value={serviceDesc}
                  onChange={setServiceDesc}
                  placeholder="Descrição detalhada do serviço prestado, diferenciais e tópicos..."
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowServiceModal(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Save className="w-4 h-4 text-[#C9A227]" />}
                <span>Salvar Serviço</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: GERENCIAR BENEFÍCIO FRATERNO */}
      {showBenefitModal && (
        <div className="fixed inset-0 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <form onSubmit={handleSaveBenefit} className="bg-white border border-stone-300 rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl text-left">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <Tag className="w-5 h-5 text-[#3B0B14]" />
                <span>{benefitMode === 'create' ? 'Adicionar Benefício Fraterno' : 'Editar Benefício Fraterno'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowBenefitModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-stone-800 mb-1">Título do Benefício *</label>
                <input
                  type="text"
                  value={benefitTitle}
                  onChange={(e) => setBenefitTitle(e.target.value)}
                  placeholder="Ex: 15% de desconto para Irmãos"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-bold outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">% de Desconto (Opcional — deixe em branco quando não houver % de desconto)</label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={benefitDiscount}
                  onChange={(e) => setBenefitDiscount(e.target.value === '' ? '' : Number(e.target.value))}
                  placeholder="Deixe vazio se for condição especial, brinde ou palestra"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 font-mono outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Link Clicável do Benefício (Opcional)</label>
                <input
                  type="url"
                  value={benefitExternalUrl}
                  onChange={(e) => setBenefitExternalUrl(e.target.value)}
                  placeholder="https://suaempresa.com.br/oferta-ou-agendamento"
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Regras e Instruções *</label>
                <textarea
                  rows={3}
                  value={benefitDesc}
                  onChange={(e) => setBenefitDesc(e.target.value)}
                  placeholder="Ex: Apresentar identificação de pertencimento na contratação."
                  className="w-full p-3 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBenefitModal(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Save className="w-4 h-4 text-[#C9A227]" />}
                <span>Salvar Benefício</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: GERENCIAR MÍDIA (LOGO, CAPA E GALERIA) */}
      {showMediaModal && (
        <div className="fixed inset-0 bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 z-50 overflow-y-auto">
          <form
            onSubmit={handleSaveMedia}
            className="bg-white border border-stone-300 rounded-3xl p-5 md:p-6 max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl text-left"
          >
            {/* Header Fixo */}
            <div className="flex justify-between items-center border-b border-stone-200 pb-3 shrink-0">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <ImageIcon className="w-5 h-5 text-[#3B0B14]" />
                <span>
                  {mediaMode === 'update_logo'
                    ? 'Alterar/Editar Logo Oficial'
                    : mediaMode === 'update_cover'
                      ? 'Alterar/Editar Imagem de Capa'
                      : mediaMode === 'update_gallery_title'
                        ? 'Editar Legenda da Foto'
                        : 'Adicionar Foto à Galeria'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setShowMediaModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Conteúdo Rolável (Com Layout Responsivo Horizontal de 2 Colunas no Desktop) */}
            <div className="flex-1 overflow-y-auto space-y-4 py-3 pr-1 text-xs">
              {/* Barra de Progresso Visual de Upload */}
              {uploadProgress && (
                <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-2xl space-y-2 shadow-xs">
                  <div className="flex justify-between items-center text-xs font-bold text-amber-950">
                    <span className="flex items-center gap-1.5">
                      <Loader2 className="w-4 h-4 animate-spin text-[#3B0B14]" />
                      {uploadProgress.stepLabel}
                    </span>
                    <span className="font-mono text-xs text-[#3B0B14]">
                      {uploadProgress.percentage}%
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-amber-200/80 rounded-full overflow-hidden p-0.5">
                    <div
                      className="h-full bg-gradient-to-r from-[#3B0B14] to-[#C9A227] transition-all duration-300 rounded-full"
                      style={{ width: `${uploadProgress.percentage}%` }}
                    />
                  </div>
                </div>
              )}

              {mediaMode !== 'update_gallery_title' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {/* Coluna da Esquerda: Pré-visualização & Controles de Zoom/Enquadramento */}
                  <div className="space-y-3">
                    <label className="block font-bold text-stone-800">
                      {mediaMode === 'update_logo'
                        ? 'Logotipo Oficial'
                        : mediaMode === 'update_cover'
                          ? 'Imagem de Capa'
                          : 'Foto da Galeria'}
                    </label>

                    {mediaUrlInput && mediaMode === 'update_cover' && (
                      <div className="space-y-2">
                        <CoverPreviewFrame label="Desktop (largura total)" aspect="aspect-[29/10]" url={mediaUrlInput} zoom={imageZoom} offsetY={imageOffsetY} fit={imageFitMode} background={imageBackgroundColor} draft={Boolean(selectedFileForCrop)} />
                        <CoverPreviewFrame label="Celular (faixa)" aspect="aspect-[2/1]" className="mx-auto w-[72%]" url={mediaUrlInput} zoom={imageZoom} offsetY={imageOffsetY} fit={imageFitMode} background={imageBackgroundColor} draft={Boolean(selectedFileForCrop)} />
                      </div>
                    )}

                    {mediaUrlInput && mediaMode !== 'update_cover' && (
                      <div
                        className="relative w-full h-44 rounded-2xl border border-stone-300 overflow-hidden flex items-center justify-center shadow-inner group"
                        style={{ backgroundColor: ['update_logo', 'update_cover'].includes(mediaMode) ? imageBackgroundColor : '#e7e5e4' }}
                      >
                        <img
                          src={mediaUrlInput}
                          alt="Pré-visualização do Enquadramento"
                          style={{
                            transform: `scale(${imageZoom})`,
                            transformOrigin: `center ${imageOffsetY}%`,
                            objectPosition: `center ${imageOffsetY}%`,
                            objectFit: imageFitMode,
                          }}
                          className="w-full h-full transition-all duration-150"
                        />
                        <div className="absolute top-2 right-2 bg-stone-950/75 text-white text-[10px] px-2 py-0.5 rounded-md font-mono font-bold backdrop-blur-xs">
                          ✓ Pré-visualização Real
                        </div>
                      </div>
                    )}

                    {/* Controles de Zoom e Posição para Capa e Logo */}
                    {mediaMode !== 'add_gallery' && (
                      <div className="p-3.5 bg-stone-50 border border-stone-200 rounded-2xl space-y-3">
                        <div className="flex justify-between items-center text-xs font-bold text-stone-900">
                          <span>🔍 Zoom (Ampliação/Redução) & Posição</span>
                          <span className="font-mono text-[10px] text-stone-600">
                            {imageZoom.toFixed(2)}x | Y: {imageOffsetY}%
                          </span>
                        </div>

                        <div className="space-y-2.5 text-[11px]">
                          {/* Controle de Zoom (0.5x até 3.0x) */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-stone-700">Zoom ({imageZoom.toFixed(2)}x):</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImageZoom(0.7);
                                    if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any, undefined, 0.7);
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageZoom === 0.7 ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  0.7x (Reduzir)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImageZoom(1.0);
                                    if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any, undefined, 1.0);
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageZoom === 1.0 ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  1.0x (Original)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImageZoom(1.5);
                                    if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any, undefined, 1.5);
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageZoom === 1.5 ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  1.5x (Ampliar)
                                </button>
                              </div>
                            </div>
                            <input
                              type="range"
                              min="0.5"
                              max="3.0"
                              step="0.05"
                              value={imageZoom}
                              onChange={(e) => setImageZoom(Number(e.target.value))}
                              onMouseUp={() => {
                                if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any);
                              }}
                              onTouchEnd={() => {
                                if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any);
                              }}
                              className="w-full h-1.5 bg-stone-300 rounded-lg appearance-none cursor-pointer accent-[#3B0B14]"
                            />
                          </div>

                          {/* Controle de Posição Vertical */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-stone-700">Posição Vertical (Y):</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImageOffsetY(0);
                                    if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any, 0);
                                  }}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageOffsetY === 0 ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  Topo
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImageOffsetY(50);
                                    if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any, 50);
                                  }}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageOffsetY === 50 ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  Centro
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setImageOffsetY(100);
                                    if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any, 100);
                                  }}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageOffsetY === 100 ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  Base
                                </button>
                              </div>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="100"
                              value={imageOffsetY}
                              onChange={(e) => setImageOffsetY(Number(e.target.value))}
                              onMouseUp={() => {
                                if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any);
                              }}
                              onTouchEnd={() => {
                                if (selectedFileForCrop && mediaMode !== 'update_cover') handleAdminFileUpload({ target: { files: [selectedFileForCrop] } } as any);
                              }}
                              className="w-full h-1.5 bg-stone-300 rounded-lg appearance-none cursor-pointer accent-[#3B0B14]"
                            />
                          </div>

                          {(mediaMode === 'update_logo' || mediaMode === 'update_cover') && (
                            <div className="flex items-center justify-between pt-1.5 border-t border-stone-200">
                              <span className="font-bold text-stone-700">
                                {mediaMode === 'update_logo' ? 'Enquadramento Logo:' : 'Enquadramento Banner:'}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setImageFitMode('contain')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageFitMode === 'contain' ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  {mediaMode === 'update_logo' ? 'Contido' : 'Banner inteiro'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setImageFitMode('cover')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${imageFitMode === 'cover' ? 'bg-[#3B0B14] text-[#C9A227]' : 'bg-stone-200 hover:bg-stone-300 text-stone-800'
                                    }`}
                                >
                                  Preencher área
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Coluna da Direita: Seleção de Arquivo e Legenda */}
                  <div className="space-y-4">
                    <div>
                      <label className="block font-bold text-stone-800 mb-2">Enviar Nova Imagem</label>
                      <div className="flex flex-col gap-2">
                        <label className="px-4 py-3 bg-[#3B0B14] hover:bg-[#520f1c] text-[#C9A227] text-xs font-bold rounded-2xl border border-[#C9A227]/40 cursor-pointer transition-colors flex items-center justify-center gap-2 shadow-sm">
                          {uploadingFile ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#C9A227]" />
                          ) : (
                            <Upload className="w-4 h-4 text-[#C9A227]" />
                          )}
                          <span>
                            {uploadingFile
                              ? 'Processando...'
                              : mediaMode === 'add_gallery'
                                ? 'Selecionar Fotos (Múltiplas)'
                                : mediaUrlInput
                                  ? 'Substituir Arquivo de Imagem'
                                  : 'Selecionar Imagem do Computador'}
                          </span>
                          <input
                            type="file"
                            multiple={mediaMode === 'add_gallery'}
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => (mediaMode === 'update_cover' ? handleSelectCoverFile(e) : handleAdminFileUpload(e))}
                            disabled={uploadingFile}
                          />
                        </label>

                        <p className="text-[11px] text-stone-500 font-mono">
                          {mediaMode === 'add_gallery'
                            ? 'Selecione 1 ou mais fotos (PNG, JPG, WebP - Máx 15MB cada)'
                            : 'PNG, JPG ou WebP (Máx 15MB). O arquivo será otimizado e recortado automaticamente.'}
                        </p>
                      </div>
                    </div>

                    {(mediaMode === 'update_logo' || mediaMode === 'update_cover') && (
                      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3.5 space-y-2.5">
                        <div>
                          <label className="block font-bold text-stone-800">
                            {mediaMode === 'update_logo' ? 'Cor de fundo da logomarca' : 'Cor de fundo do banner'}
                          </label>
                          <p className="mt-0.5 text-[10px] text-stone-500">
                            {mediaMode === 'update_cover'
                              ? 'Preenche as áreas livres quando o banner é exibido inteiro. Padrão: branco. Só é gravada ao clicar em "Salvar Mídia".'
                              : 'A cor será incorporada à imagem otimizada e preencherá as áreas livres do enquadramento.'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={imageBackgroundColor}
                            onChange={(event) => setImageBackgroundColor(event.target.value)}
                            aria-label="Selecionar cor de fundo da imagem"
                            className="h-10 w-12 cursor-pointer rounded-lg border border-stone-300 bg-white p-1"
                          />
                          <input
                            type="text"
                            value={imageBackgroundColor.toUpperCase()}
                            onChange={(event) => {
                              const value = event.target.value.trim();
                              if (/^#[0-9a-f]{6}$/i.test(value)) setImageBackgroundColor(value.toLowerCase());
                            }}
                            aria-label="Cor hexadecimal do fundo da logomarca"
                            className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2 font-mono text-xs font-bold uppercase text-stone-800"
                          />
                          <button
                            type="button"
                            onClick={handlePickImageBackground}
                            title="Selecionar uma cor diretamente da tela"
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#3B0B14]/30 bg-white px-3 text-[11px] font-bold text-[#3B0B14] hover:bg-amber-50"
                          >
                            <Pipette className="h-4 w-4" /> Conta-gotas
                          </button>
                        </div>
                        {selectedFileForCrop && mediaMode === 'update_logo' && (
                          <button
                            type="button"
                            disabled={uploadingFile}
                            onClick={() => reprocessSelectedImage(imageBackgroundColor)}
                            className="w-full rounded-xl bg-stone-800 px-3 py-2 text-[11px] font-bold text-white hover:bg-stone-900 disabled:opacity-50"
                          >
                            Aplicar cor ao arquivo selecionado
                          </button>
                        )}
                      </div>
                    )}

                    {mediaMode !== 'update_logo' && (
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label className="block font-bold text-stone-800">Legenda / Título da Foto (Opcional)</label>
                          {mediaTitleInput && (
                            <button
                              type="button"
                              onClick={() => setMediaTitleInput('')}
                              className="text-[11px] font-semibold text-stone-500 hover:text-red-700 underline cursor-pointer"
                            >
                              Ocultar / limpar legenda
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={mediaTitleInput}
                          onChange={(e) => setMediaTitleInput(e.target.value)}
                          placeholder="Deixe em branco para exibir sem legenda"
                          className="w-full px-3.5 py-2.5 border border-stone-300 rounded-2xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Edição apenas de Legenda */
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block font-bold text-stone-800">Legenda / Título da Foto (Opcional)</label>
                    {mediaTitleInput && (
                      <button
                        type="button"
                        onClick={() => setMediaTitleInput('')}
                        className="text-[11px] font-semibold text-stone-500 hover:text-red-700 underline cursor-pointer"
                      >
                        Ocultar / limpar legenda
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={mediaTitleInput}
                    onChange={(e) => setMediaTitleInput(e.target.value)}
                    placeholder="Deixe em branco para exibir sem legenda"
                    className="w-full px-3.5 py-2.5 border border-stone-300 rounded-2xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  />
                </div>
              )}
            </div>

            {/* Rodapé Fixo (Garante que os botões Cancelar e Salvar fiquem SEMPRE VISÍVEIS) */}
            <div className="border-t border-stone-200 pt-3 flex justify-end gap-2 shrink-0 bg-white">
              <button
                type="button"
                onClick={() => setShowMediaModal(false)}
                className="px-4 py-2.5 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading || uploadingFile}
                className="px-5 py-2.5 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                {loading || uploadingFile ? (
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                ) : (
                  <Save className="w-4 h-4 text-[#C9A227]" />
                )}
                <span>Salvar Mídia</span>
              </button>
            </div>
          </form>
        </div>
      )}
      {/* MODAL: CADASTRO / EDIÇÃO DE VÍNCULO MAÇÔNICO */}
      {showMasonicUpsertModal && (
        <div className="fixed inset-0 bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
          <form onSubmit={handleSaveMasonicLink} className="bg-white border border-stone-300 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl text-left">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#3B0B14]" />
                <span>{data.masonic_link_detail ? 'Editar Vínculo Maçônico' : 'Cadastrar Vínculo Maçônico'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowMasonicUpsertModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-stone-800 mb-1">Vínculo com a Comunidade Maçônica *</label>
                <select
                  value={masonicEligibilityTypeInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setMasonicEligibilityTypeInput(val);
                    if (val === 'mason_spouse' && !masonicFamilyRelationshipInput) {
                      setMasonicFamilyRelationshipInput('Cônjuge / Esposa');
                    } else if (val === 'mason_family' && !masonicFamilyRelationshipInput) {
                      setMasonicFamilyRelationshipInput('Sobrinho(a)');
                    }
                  }}
                  className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] font-bold"
                >
                  <option value="mason">📐 Irmão Maçom (Membro Regular da Loja)</option>
                  <option value="mason_spouse">👑 Cunhada (Esposa / Cônjuge de Maçom)</option>
                  <option value="mason_family">🏛️ Sobrinho(a) / Familiar de Maçom</option>
                </select>
              </div>

              {(masonicEligibilityTypeInput === 'mason_spouse' || masonicEligibilityTypeInput === 'mason_family') && (
                <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-2xl space-y-3">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#3B0B14]" />
                    <span className="font-bold text-xs text-[#3B0B14]">
                      {masonicEligibilityTypeInput === 'mason_spouse'
                        ? 'Identificação do Cônjuge Maçom (Irmão)'
                        : 'Identificação do Maçom de Referência (Pai / Familiar)'}
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-stone-800 mb-1">
                      {masonicEligibilityTypeInput === 'mason_spouse'
                        ? 'Nome do Marido / Cônjuge Maçom *'
                        : 'Nome do Pai / Parente Maçom *'}
                    </label>
                    <input
                      type="text"
                      value={masonicReferenceMasonNameInput}
                      onChange={(e) => setMasonicReferenceMasonNameInput(e.target.value)}
                      placeholder="Nome completo do Irmão maçom"
                      className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-white text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-stone-800 mb-1">CIM do Irmão</label>
                      <input
                        type="text"
                        value={masonicReferenceMasonCimInput}
                        onChange={(e) => setMasonicReferenceMasonCimInput(e.target.value)}
                        placeholder="Ex: 123456"
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-white text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-stone-800 mb-1">Grau de Parentesco / Relação</label>
                      <input
                        type="text"
                        value={masonicFamilyRelationshipInput}
                        onChange={(e) => setMasonicFamilyRelationshipInput(e.target.value)}
                        placeholder={masonicEligibilityTypeInput === 'mason_spouse' ? 'Ex: Esposa / Cônjuge' : 'Ex: Sobrinho, Filho...'}
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-white text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {masonicEligibilityTypeInput === 'mason' && (
                <div>
                  <label className="block font-bold text-stone-800 mb-1">CIM do Irmão Titular (Opcional)</label>
                  <input
                    type="text"
                    value={masonicReferenceMasonCimInput}
                    onChange={(e) => setMasonicReferenceMasonCimInput(e.target.value)}
                    placeholder="Ex: 123456"
                    className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-stone-800 mb-1">Nome da Loja Maçônica *</label>
                <AdminLodgeNameCombobox
                  value={masonicLodgeInput}
                  onChange={setMasonicLodgeInput}
                  placeholder="Busque uma Loja cadastrada ou informe uma nova"
                  className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Potência / Obediência Maçônica</label>
                <input
                  type="text"
                  value={masonicPotencyInput}
                  onChange={(e) => setMasonicPotencyInput(e.target.value)}
                  placeholder="Ex: GOB, GLMMG, COMAB, etc."
                  className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Tipo de Relação / Vínculo *</label>
                <select
                  value={masonicLinkTypeInput}
                  onChange={(e) => setMasonicLinkTypeInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] font-semibold"
                >
                  <option value="owner">Proprietário / Sócio Diretor</option>
                  <option value="equity_partner">Sócio Cotista</option>
                  <option value="family_owner">Empresa Familiar</option>
                  <option value="sales_representative">Representante Comercial</option>
                  <option value="executive">Diretor / Executivo</option>
                  <option value="institutional_partner">Parceiro Institucional</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Status do Vínculo *</label>
                <select
                  value={masonicStatusInput}
                  onChange={(e) => setMasonicStatusInput(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl bg-stone-50 text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14] font-bold"
                >
                  <option value="verified">✓ Verificado (Aprovado)</option>
                  <option value="pending">⏳ Aguardando Verificação</option>
                  <option value="rejected">✕ Rejeitado</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-800 mb-1">Observações / Justificativa Auditada (Opcional)</label>
                <textarea
                  rows={2}
                  value={masonicJustificationInput}
                  onChange={(e) => setMasonicJustificationInput(e.target.value)}
                  placeholder="Ex: Cadastro realizado pelo administrador referente a atestado de pertencimento apresentado."
                  className="w-full p-3 bg-stone-50 border border-stone-300 rounded-xl text-xs text-stone-900 outline-none focus:ring-2 focus:ring-[#3B0B14]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-200">
              <button
                type="button"
                onClick={() => setShowMasonicUpsertModal(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin text-white" /> : <Save className="w-4 h-4 text-[#C9A227]" />}
                <span>Salvar Vínculo</span>
              </button>
            </div>
          </form>
        </div>
      )}
      {/* MODAL: VISUALIZAÇÃO INTEGRAL DO CONTRATO DE ADESÃO */}
      {showContractModal && (
        <div className="fixed inset-0 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white border border-stone-300 rounded-3xl p-6 max-w-4xl w-full space-y-4 shadow-2xl text-left my-8">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <FileText className="w-5 h-5 text-[#3B0B14]" />
                <span>Cópia do Contrato Eletrônico Assinado — {data.business.name}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowContractModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 bg-stone-50 border border-stone-300 rounded-2xl font-mono text-xs text-stone-900 leading-relaxed whitespace-pre-wrap max-h-[65vh] overflow-y-auto select-text">
              {contractTextForPlainDisplay(data.contract?.rendered_text) || 'Sem texto de contrato disponível.'}
            </div>

            <div className="flex justify-between items-center pt-3 border-t border-stone-200 flex-wrap gap-2">
              <div className="text-[11px] text-stone-500 font-serif truncate max-w-md">
                Hash SHA-256: <span className="text-stone-800 font-bold">{data.contract?.sha256_hash}</span>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowContractModal(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer border border-stone-300"
                >
                  Fechar
                </button>
                <button
                  type="button"
                  onClick={handlePrintContractPDF}
                  className="px-5 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Save className="w-4 h-4 text-[#C9A227]" /> Salvar em PDF / Imprimir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CRIAR / EDITAR EVENTO DA EMPRESA */}
      {showEventModal && (
        <div className="fixed inset-0 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white border border-stone-300 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl text-left font-serif">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-[#3B0B14]" />
                <span>{eventMode === 'create' ? 'Cadastrar Novo Evento' : 'Editar Evento'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowEventModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEvent} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Título do Evento *</label>
                <input
                  type="text"
                  required
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  placeholder="Ex: Feira de Negócios / Lançamento Oficial"
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-bold text-stone-700 block">Data e Hora de Início *</label>
                  <input
                    type="datetime-local"
                    required
                    value={eventStartsAt}
                    onChange={(e) => setEventStartsAt(e.target.value)}
                    className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-stone-700 block">Data e Hora de Término</label>
                  <input
                    type="datetime-local"
                    value={eventEndsAt}
                    onChange={(e) => setEventEndsAt(e.target.value)}
                    className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Localização do Evento</label>
                <input
                  type="text"
                  value={eventLocation}
                  onChange={(e) => setEventLocation(e.target.value)}
                  placeholder="Ex: Centro de Convenções / Sede da Empresa"
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Banner / Imagem de Capa do Evento (URL)</label>
                <input
                  type="url"
                  value={eventCoverUrl}
                  onChange={(e) => setEventCoverUrl(e.target.value)}
                  placeholder="https://exemplo.com/banner-evento.jpg"
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                />
                {eventCoverUrl && (
                  <div className="mt-1.5 w-full h-24 rounded-lg overflow-hidden border border-stone-300 bg-stone-100">
                    <img src={eventCoverUrl} alt="Preview Banner" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Descrição do Evento</label>
                <textarea
                  rows={3}
                  value={eventDesc}
                  onChange={(e) => setEventDesc(e.target.value)}
                  placeholder="Detalhes, programação e diferenciais do evento..."
                  className="w-full p-3.5 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Status de Publicação</label>
                <select
                  value={eventStatus}
                  onChange={(e) => setEventStatus(e.target.value as any)}
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none cursor-pointer"
                >
                  <option value="published">Publicado (Visível no perfil)</option>
                  <option value="draft">Rascunho / Oculto</option>
                  <option value="archived">Arquivado</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Save className="w-4 h-4 text-[#C9A227]" />
                  <span>{loading ? 'Salvando...' : 'Salvar Evento'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CRIAR / EDITAR PUBLICAÇÃO & NOVIDADE (POST) */}
      {showPostModal && (
        <div className="fixed inset-0 bg-stone-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
          <div className="bg-white border border-stone-300 rounded-3xl p-6 max-w-lg w-full space-y-4 shadow-2xl text-left font-serif">
            <div className="flex justify-between items-center border-b border-stone-200 pb-3">
              <h3 className="font-serif font-bold text-lg text-stone-900 flex items-center gap-2">
                <Newspaper className="w-5 h-5 text-[#3B0B14]" />
                <span>{postMode === 'create' ? 'Criar Nova Publicação' : 'Editar Publicação'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowPostModal(false)}
                className="text-stone-400 hover:text-stone-600 font-bold text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePost} className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Título da Publicação *</label>
                <input
                  type="text"
                  required
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="Ex: Nova linha de produtos / Comunicado ao Mercado"
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Resumo / Subtítulo</label>
                <input
                  type="text"
                  value={postSummary}
                  onChange={(e) => setPostSummary(e.target.value)}
                  placeholder="Breve resumo em poucas palavras..."
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Conteúdo Completo *</label>
                <textarea
                  rows={6}
                  required
                  value={postContent}
                  onChange={(e) => setPostContent(e.target.value)}
                  placeholder="Escreva aqui o artigo, notícia ou novidade..."
                  className="w-full p-3.5 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-stone-700 block">Status de Publicação</label>
                <select
                  value={postStatus}
                  onChange={(e) => setPostStatus(e.target.value as any)}
                  className="w-full px-3.5 py-2 bg-stone-50 border border-stone-300 rounded-xl font-serif text-xs text-stone-900 focus:ring-2 focus:ring-[#3B0B14] outline-none cursor-pointer"
                >
                  <option value="published">Publicado (Visível no perfil)</option>
                  <option value="draft">Rascunho / Oculto</option>
                  <option value="archived">Arquivado</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setShowPostModal(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-xs rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2 bg-[#3B0B14] hover:bg-[#5d1523] text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer shadow-md"
                >
                  <Save className="w-4 h-4 text-[#C9A227]" />
                  <span>{loading ? 'Salvando...' : 'Salvar Publicação'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ImageZoomModal
        isOpen={Boolean(previewServiceImage)}
        onClose={() => setPreviewServiceImage(null)}
        imageUrl={previewServiceImage?.url || ''}
        altText={previewServiceImage?.title || 'Imagem do serviço'}
        title={previewServiceImage?.title || 'Serviço'}
        badge="Banner / Imagem do Serviço"
      />
    </div>
  );
}
