'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, Search } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { recordPasso2LgpdConsentAction } from './actions';
import {
  validateBusinessStep,
  hasBusinessStepErrors,
  formatCpfCnpj,
  formatPhone,
  type BusinessStepErrors,
} from '@/lib/onboarding/onboarding-validation';
import { createBusinessDraft, type BusinessCategoryOption } from '@/lib/business/business-registration-service';
import { loadResponsibleDraft, clearResponsibleDraft } from '@/lib/onboarding/responsible-flow';
import { upsertMasonicAffiliation } from '@/lib/masonic/masonic-affiliation-service';
import { MASONIC_STATUS_LABELS } from '@/lib/masonic/masonic-affiliation';
import { MasonicLinkAuthorizationModal } from '@/components/onboarding/MasonicLinkAuthorizationModal';
import { trackGa } from '@/lib/analytics/ga';
import { claimCommercialReferralAction } from '@/lib/commercial/referral-claim-service';

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <span className="text-[11px] font-bold text-red-400 mt-1 block">{message}</span>;
}

export interface BusinessFormProps {
  categories: BusinessCategoryOption[];
  tenantId: string | null;
  /** Gate 1C.1: só é true quando a chave do módulo comercial está ligada no servidor. */
  referralClaimEnabled?: boolean;
}

export default function BusinessForm({ categories, tenantId, referralClaimEnabled = false }: BusinessFormProps) {
  const router = useRouter();
  const supabase = createClient();
  const responsibleDraft = loadResponsibleDraft();

  const [cnpj, setCnpj] = useState('');
  const [legalName, setLegalName] = useState('');
  const [tradingName, setTradingName] = useState('');
  // O telefone informado no passo 1 já vale como contato da empresa (pode ser trocado aqui).
  const [phone, setPhone] = useState(responsibleDraft?.phone || '');
  const [categoryId, setCategoryId] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [otherCategory, setOtherCategory] = useState(false);
  const [categoryOther, setCategoryOther] = useState('');
  const [isMasonicConnectionPublic, setIsMasonicConnectionPublic] = useState(true);
  const [errors, setErrors] = useState<BusinessStepErrors>({});
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal State para Autorização Empresarial (ADV-007b)
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authorizationData, setAuthorizationData] = useState<{
    authorizationTermAccepted: boolean;
    representationScope: string;
    termHash: string;
  } | null>(null);

  const isRepresentativeRole = responsibleDraft?.relationship === 'representative';

  const filteredCategories = useMemo(() => {
    const q = categorySearch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
    if (!q) return categories;
    return categories.filter((c) =>
      c.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes(q),
    );
  }, [categories, categorySearch]);

  const updateField = (field: keyof BusinessStepErrors, value: string) => {
    const next = {
      cnpj,
      legalName,
      tradingName,
      phone,
      categoryId: otherCategory ? '' : categoryId,
      categoryOther: otherCategory ? categoryOther : '',
    };
    next[field] = value;

    if (field === 'cnpj') {
      const formatted = formatCpfCnpj(value);
      next.cnpj = formatted;
      setCnpj(formatted);
    }
    if (field === 'legalName') setLegalName(value);
    if (field === 'tradingName') setTradingName(value);
    if (field === 'phone') {
      const formatted = formatPhone(value);
      next.phone = formatted;
      setPhone(formatted);
    }
    if (field === 'categoryId') setCategoryId(value);

    const nextErrors = validateBusinessStep(next);
    setErrors((prev) => ({ ...prev, [field]: nextErrors[field] }));
  };

  const processSubmission = async (authData = authorizationData) => {
    setLoading(true);
    setErrorMsg(null);

    const effectiveCategoryId = otherCategory ? '' : categoryId;
    const effectiveCategoryOther = otherCategory ? categoryOther.trim() : '';

    const nextErrors = validateBusinessStep({
      cnpj,
      legalName,
      tradingName,
      phone,
      categoryId: effectiveCategoryId,
      categoryOther: effectiveCategoryOther,
    });
    setErrors(nextErrors);
    if (hasBusinessStepErrors(nextErrors)) {
      setLoading(false);
      return;
    }
    if (!tenantId) {
      setErrorMsg('Identificador do tenant não resolvido. Entre em contato com o administrador.');
      setLoading(false);
      return;
    }

    // Gate: Se for representante/procurador e ainda não preencheu autorização, abre o modal ADV-007b
    if (isRepresentativeRole && !authData?.authorizationTermAccepted) {
      setIsAuthModalOpen(true);
      setLoading(false);
      return;
    }

    // LGPD (CRIT-TRN-012): registra consentimento para dados sensíveis via Server Action (com fallback de tenant)
    const hasMasonicDeclaration =
      responsibleDraft?.masonic && responsibleDraft.masonic.status !== 'none';
    if (hasMasonicDeclaration) {
      const lgpdResult = await recordPasso2LgpdConsentAction();
      if (!lgpdResult.success) {
        setErrorMsg(
          lgpdResult.error || 'Não foi possível registrar o consentimento LGPD. Nenhum dado foi salvo.',
        );
        setLoading(false);
        return;
      }
    }

    const result = await createBusinessDraft(supabase, {
      tenantId,
      cnpj,
      legalName,
      tradingName,
      phone,
      categoryId: effectiveCategoryId,
      categoryOther: effectiveCategoryOther,
    });

    if (result.ok) {
      if (hasMasonicDeclaration && responsibleDraft?.masonic) {
        await upsertMasonicAffiliation(supabase, {
          ...responsibleDraft.masonic,
          masonicConsent: isMasonicConnectionPublic,
        });
      }
      if (referralClaimEnabled && result.businessId) {
        // Gate 1C.1: atribuição pendente da indicação por link. Nunca bloqueia o cadastro: falhas e demora são ignoradas.
        try {
          await Promise.race([
            claimCommercialReferralAction(result.businessId),
            new Promise((resolve) => setTimeout(resolve, 3000)),
          ]);
        } catch {
          // o cadastro segue normalmente
        }
      }
      clearResponsibleDraft();
      trackGa('complete_advertiser_signup', { source_page: 'anunciar_passo_2' });
      router.push('/anunciar/passo-3');
    } else {
      setErrorMsg(result.error ?? 'Erro ao salvar a empresa.');
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await processSubmission();
  };

  return (
    <form
      onSubmit={(e) => {
        void handleSubmit(e);
      }}
      className="space-y-4 text-left"
    >
      {responsibleDraft && (
        <div className="p-3 bg-[#1f0509]/80 border border-[#C9A227]/25 rounded-2xl text-xs text-stone-300 flex flex-col gap-1">
          <span>
            Responsável: <strong className="text-white">{responsibleDraft.name}</strong> ·{' '}
            {responsibleDraft.relationship === 'owner' ? 'Proprietário / Sócio Diretor' : 'Representante / Procurador'}
          </span>
          {responsibleDraft.masonic && (
            <span>
              Vínculo maçônico:{' '}
              <strong className="text-[#C9A227]">
                {MASONIC_STATUS_LABELS[responsibleDraft.masonic.status]}
                {responsibleDraft.masonic.status === 'mason' &&
                  ` · ${responsibleDraft.masonic.isActive ? 'Ativo' : 'Inativo / pendente'}`}
              </strong>
            </span>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3 bg-red-950/80 border border-red-500/50 rounded-xl text-red-200 text-xs font-semibold"
        >
          {errorMsg}
        </div>
      )}

      <div className="space-y-1">
        <label htmlFor="cnpj" className="block text-xs font-bold text-stone-200">
          CNPJ ou CPF
        </label>
        <input
          id="cnpj"
          type="text"
          inputMode="numeric"
          value={cnpj}
          onChange={(e) => updateField('cnpj', e.target.value)}
          placeholder="000.000.000-00 ou 00.000.000/0000-00"
          className="w-full px-3.5 py-2.5 bg-[#1f0509]/80 border border-stone-700 rounded-xl text-xs text-white placeholder-stone-500 outline-none focus:border-[#C9A227]"
        />
        <FieldError message={errors.cnpj} />
      </div>

      <div className="space-y-1">
        <label htmlFor="legal-name" className="block text-xs font-bold text-stone-200">
          Razão Social (ou Nome Completo para CPF)
        </label>
        <input
          id="legal-name"
          type="text"
          value={legalName}
          onChange={(e) => updateField('legalName', e.target.value)}
          placeholder="Razão social da empresa"
          className="w-full px-3.5 py-2.5 bg-[#1f0509]/80 border border-stone-700 rounded-xl text-xs text-white placeholder-stone-500 outline-none focus:border-[#C9A227]"
        />
        <FieldError message={errors.legalName} />
      </div>

      <div className="space-y-1">
        <label htmlFor="trading-name" className="block text-xs font-bold text-stone-200">
          Nome Fantasia
        </label>
        <input
          id="trading-name"
          type="text"
          value={tradingName}
          onChange={(e) => updateField('tradingName', e.target.value)}
          placeholder="Nome comumente usado pelos clientes"
          className="w-full px-3.5 py-2.5 bg-[#1f0509]/80 border border-stone-700 rounded-xl text-xs text-white placeholder-stone-500 outline-none focus:border-[#C9A227]"
        />
        <FieldError message={errors.tradingName} />
      </div>

      <div className="space-y-1">
        <label htmlFor="phone" className="block text-xs font-bold text-stone-200">
          WhatsApp
        </label>
        <input
          id="phone"
          type="tel"
          value={phone}
          onChange={(e) => updateField('phone', e.target.value)}
          placeholder="(00) 00000-0000"
          className="w-full px-3.5 py-2.5 bg-[#1f0509]/80 border border-stone-700 rounded-xl text-xs text-white placeholder-stone-500 outline-none focus:border-[#C9A227]"
        />
        <FieldError message={errors.phone} />
      </div>

      <div className="space-y-2">
        <label htmlFor="category" className="block text-xs font-bold text-stone-200">
          Categoria
        </label>
        {!otherCategory ? (
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={categorySearch}
                onChange={(e) => setCategorySearch(e.target.value)}
                placeholder="Buscar categoria (ex.: Advocacia, Saúde, Construção...)"
                aria-label="Buscar categoria"
                className="w-full pl-8 pr-3.5 py-2 bg-[#1f0509]/80 border border-stone-700 rounded-xl text-xs text-white placeholder-stone-500 outline-none focus:border-[#C9A227]"
              />
            </div>
            <select
              id="category"
              value={categoryId}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__NEW_CATEGORY__') {
                  setOtherCategory(true);
                  setCategoryId('');
                  setErrors((prev) => ({ ...prev, categoryId: undefined }));
                } else {
                  setOtherCategory(false);
                  setCategoryOther('');
                  updateField('categoryId', val);
                }
              }}
              className="w-full px-3.5 py-2.5 bg-[#1f0509] border border-stone-700 rounded-xl text-xs text-white outline-none focus:border-[#C9A227]"
            >
              <option value="">
                {categorySearch.trim()
                  ? `Selecione (${filteredCategories.length} encontrada${filteredCategories.length === 1 ? '' : 's'})`
                  : 'Selecione uma categoria'}
              </option>
              <option value="__NEW_CATEGORY__">✨ Não encontrei minha categoria (informar outra)</option>
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="p-3.5 bg-stone-950/70 border border-[#C9A227]/40 rounded-2xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#C9A227]">Informar categoria personalizada</span>
              <button
                type="button"
                onClick={() => {
                  setOtherCategory(false);
                  setCategoryOther('');
                  setErrors((prev) => ({ ...prev, categoryId: undefined }));
                }}
                className="text-[11px] text-stone-300 hover:text-white underline cursor-pointer"
              >
                Voltar para a lista
              </button>
            </div>
            <input
              id="category-other"
              type="text"
              maxLength={80}
              value={categoryOther}
              onChange={(e) => {
                const val = e.target.value;
                setCategoryOther(val);
                const nextErrors = validateBusinessStep({
                  cnpj,
                  legalName,
                  tradingName,
                  phone,
                  categoryId: '',
                  categoryOther: val,
                });
                setErrors((prev) => ({ ...prev, categoryId: nextErrors.categoryId }));
              }}
              placeholder="Ex.: Advocacia Tributária, Clínica Veterinária, Mecânica..."
              className="w-full px-3.5 py-2.5 bg-[#1f0509] border border-stone-700 rounded-xl text-xs text-white placeholder-stone-500 outline-none focus:border-[#C9A227]"
            />
          </div>
        )}
        <FieldError message={errors.categoryId} />
      </div>

      {responsibleDraft?.masonic && responsibleDraft.masonic.status !== 'none' && (
        <div className="flex items-start gap-2.5 pt-1">
          <input
            id="masonic-public-consent"
            type="checkbox"
            checked={isMasonicConnectionPublic}
            onChange={(e) => setIsMasonicConnectionPublic(e.target.checked)}
            className="mt-0.5 rounded border-stone-600 bg-[#1f0509] text-[#C9A227] focus:ring-[#C9A227] cursor-pointer"
          />
          <label htmlFor="masonic-public-consent" className="text-[11px] text-stone-300 leading-relaxed cursor-pointer">
            Autorizo exibir publicamente o vínculo fraterno no perfil do Guia (ex: &quot;Empresa de Irmão/Cunhada&quot;).
          </label>
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-gradient-to-r from-[#3B0B14] to-[#4B161B] hover:from-[#4B161B] text-[#C9A227] font-bold text-xs rounded-xl border border-[#C9A227]/60 shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
      >
        {loading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin text-[#C9A227]" />
            <span>Salvando...</span>
          </>
        ) : (
          <>
            <span>{isRepresentativeRole ? 'Autorizar & Continuar · Seleção do Plano' : 'Continuar · Seleção do Plano'}</span>
            <ArrowRight className="w-4 h-4" />
          </>
        )}
      </button>

      <MasonicLinkAuthorizationModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        companyName={tradingName || legalName || 'Sua Empresa'}
        applicantName={responsibleDraft?.name || 'Solicitante'}
        businessRole={responsibleDraft?.relationship === 'representative' ? 'authorized_representative' : 'owner'}
        onConfirmAuthorization={(data) => {
          setAuthorizationData(data);
          setIsAuthModalOpen(false);
          void processSubmission(data);
        }}
      />
    </form>
  );
}