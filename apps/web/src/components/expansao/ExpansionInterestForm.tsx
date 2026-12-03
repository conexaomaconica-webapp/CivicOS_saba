'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, CheckCircle2, AlertCircle, Send } from 'lucide-react';
import { formatPhone } from '@/lib/onboarding/onboarding-validation';
import { validateEmail, validateName } from '@/lib/auth/validation';
import type { ExpansionRegionConfig } from '@/lib/expansion/expansion-config';
import { trackExpansionEvent } from '@/lib/expansion/expansion-analytics';
import { EXPANSION_SELECT_INTEREST_EVENT } from './expansion-interest-events';

export type ExpansionInterestType =
  | 'manager'
  | 'presentation'
  | 'advertiser'
  | 'partnership'
  | 'info';

export const INTEREST_OPTIONS: Array<{ value: ExpansionInterestType; label: string }> = [
  { value: 'manager', label: 'Quero ser gestor regional' },
  { value: 'presentation', label: 'Quero apresentar a plataforma em minha Loja' },
  { value: 'advertiser', label: 'Quero anunciar minha empresa' },
  { value: 'partnership', label: 'Quero estabelecer uma parceria' },
  { value: 'info', label: 'Quero receber mais informações' },
];

export interface ExpansionInterestFormProps {
  config: ExpansionRegionConfig;
  selectedInterest?: ExpansionInterestType;
  onChangeInterest?: (value: ExpansionInterestType) => void;
  persistenceEnabled?: boolean;
}

export function ExpansionInterestForm({
  config,
  selectedInterest: controlledInterest,
  onChangeInterest,
  persistenceEnabled = false,
}: ExpansionInterestFormProps) {
  const [internalInterest, setInternalInterest] = useState<ExpansionInterestType>('manager');
  const selectedInterest = controlledInterest ?? internalInterest;
  const setInterest = (next: ExpansionInterestType) => {
    setInternalInterest(next);
    onChangeInterest?.(next);
  };

  useEffect(() => {
    const handler = (e: Event) => {
      const custom = e as CustomEvent<ExpansionInterestType>;
      if (custom.detail) {
        setInternalInterest(custom.detail);
        onChangeInterest?.(custom.detail);
        setFieldErrors({});
      }
    };
    window.addEventListener(EXPANSION_SELECT_INTEREST_EVENT, handler);
    return () => window.removeEventListener(EXPANSION_SELECT_INTEREST_EVENT, handler);
  }, [onChangeInterest]);
  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [state, setState] = useState(config.stateCode);
  const [city, setCity] = useState('');

  // Campos condicionais — Gestor regional
  const [lodgeName, setLodgeName] = useState('');
  const [potency, setPotency] = useState('');
  const [targetRegion, setTargetRegion] = useState('');
  const [commercialExperience, setCommercialExperience] = useState('');
  const [leadershipExperience, setLeadershipExperience] = useState('');
  const [motivation, setMotivation] = useState('');

  // Campos condicionais — Apresentação institucional
  const [roleInLodge, setRoleInLodge] = useState('');
  const [formatPref, setFormatPref] = useState<'presencial' | 'online'>('online');

  // Campos condicionais — Anunciante
  const [companyName, setCompanyName] = useState('');
  const [segment, setSegment] = useState('');
  const [notes, setNotes] = useState('');

  const [consent, setConsent] = useState(false);
  const [websiteHp, setWebsiteHp] = useState('');
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `exp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );
  const [started, setStarted] = useState(false);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'error' | 'preview_success'>('idle');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);

  const markStarted = () => {
    if (!started) {
      setStarted(true);
      trackExpansionEvent('expansion_form_start', { interest: selectedInterest });
    }
  };

  const validate = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    const nameErr = validateName(fullName);
    if (nameErr) errs.fullName = nameErr;

    const cleanWa = whatsapp.replace(/\D/g, '');
    if (cleanWa.length < 10 || cleanWa.length > 11) {
      errs.whatsapp = 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos).';
    }

    const emailErr = validateEmail(email);
    if (emailErr) errs.email = emailErr;

    if (!state.trim()) errs.state = 'Informe o estado.';
    if (!city.trim()) errs.city = 'Informe a cidade.';

    if (selectedInterest === 'manager') {
      if (!targetRegion.trim()) errs.targetRegion = 'Informe a cidade ou região pretendida.';
      if (!motivation.trim()) errs.motivation = 'Conte brevemente sua motivação ou apresentação.';
    }

    if (selectedInterest === 'presentation' && !lodgeName.trim()) {
      errs.lodgeName = 'Informe o nome da Loja.';
    }

    if (selectedInterest === 'advertiser') {
      if (!companyName.trim()) errs.companyName = 'Informe o nome da empresa.';
      if (!segment.trim()) errs.segment = 'Informe o segmento de atuação.';
    }

    if (!consent) {
      errs.consent = 'É necessário autorizar o contato para prosseguir.';
    }

    return errs;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneralError(null);
    const errs = validate();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      setStatus('error');
      setGeneralError('Revise os campos destacados antes de enviar.');
      return;
    }

    if (!persistenceEnabled) {
      // Homologação visual sem persistência remota
      setStatus('submitting');
      setTimeout(() => {
        setStatus('preview_success');
      }, 350);
      return;
    }

    setStatus('submitting');
    try {
      const sp =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const res = await fetch('/api/expansion/interest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          regionSlug: config.slug,
          interestType: selectedInterest,
          fullName,
          whatsapp,
          email,
          state,
          city,
          lodgeName,
          potency,
          targetRegion,
          commercialExperience,
          leadershipExperience,
          motivation,
          roleInLodge,
          presentationFormat: formatPref,
          companyName,
          segment,
          notes,
          consentAccepted: consent,
          idempotencyKey,
          sourceLodgeCode: sp?.get('loja') || sp?.get('lodge') || undefined,
          utmSource: sp?.get('utm_source') || undefined,
          utmMedium: sp?.get('utm_medium') || undefined,
          utmCampaign: sp?.get('utm_campaign') || undefined,
          websiteHp,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        errors?: Record<string, string>;
        message?: string;
      };
      if (!res.ok || !json.ok) {
        if (json.errors) setFieldErrors(json.errors);
        setStatus('error');
        setGeneralError(json.message || 'Não foi possível enviar sua manifestação.');
        return;
      }
      setStatus('preview_success');
    } catch {
      setStatus('error');
      setGeneralError('Erro de conexão ao registrar seu interesse. Tente novamente.');
    }
  };

  const inputCls =
    'w-full rounded-xl border border-[#DED5C7] bg-white px-3.5 py-2.5 text-sm text-[#301015] placeholder-[#8A817A] outline-none focus:border-[#4B161B] focus:ring-1 focus:ring-[#4B161B]';

  return (
    <section
      id="interesse"
      className="scroll-mt-20 bg-[#F8F5EF] text-[#301015] px-4 sm:px-6 py-16 sm:py-24 border-b border-[#DED5C7]"
    >
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="text-center space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#96751E]">
            Manifestação de Interesse
          </p>
          <h2 className="font-serif text-3xl sm:text-4xl font-bold text-[#4B161B]">
            Conecte sua cidade ou sua Loja ao projeto.
          </h2>
          <p className="text-sm sm:text-base text-[#625B55] max-w-2xl mx-auto">
            Preencha os dados abaixo para solicitar uma apresentação institucional, manifestar interesse como gestor regional ou saber mais sobre a plataforma.
          </p>
        </div>

        <div className="rounded-2xl border border-dashed border-[#96751E]/60 bg-[#F0EBE2] px-4 py-3 text-xs text-[#4B161B] font-medium">
          <strong>Modo de homologação visual (EXP-1):</strong> nesta etapa de validação, o formulário verifica os campos e exibe os estados visuais sem gravar ou transmitir dados pessoais ao servidor (a persistência segura entra no EXP-3).
        </div>

        {status === 'preview_success' ? (
          <div
            role="status"
            className="rounded-3xl border border-emerald-700/30 bg-white p-8 text-center space-y-4 shadow-sm"
          >
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="font-serif text-2xl font-bold text-[#4B161B]">
              Validação visual concluída (Homologação EXP-1)
            </h3>
            <p className="text-sm text-[#625B55] max-w-lg mx-auto leading-relaxed">
              No ambiente definitivo (EXP-3), após confirmação do backend será exibida a mensagem oficial: &ldquo;Obrigado pelo seu interesse! Recebemos suas informações. Nossa equipe entrará em contato para conhecer melhor seu perfil e apresentar os próximos passos.&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setStatus('idle')}
              className="inline-flex items-center justify-center rounded-full border border-[#4B161B]/30 px-5 py-2.5 text-xs font-bold text-[#4B161B] hover:bg-[#F0EBE2] cursor-pointer"
            >
              Testar outro preenchimento
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => void handleSubmit(e)}
            onFocus={markStarted}
            noValidate
            className="rounded-3xl border border-[#DED5C7] bg-white p-6 sm:p-8 shadow-sm space-y-6"
          >
            {/* Campo honeypot anti-bot invisível */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="exp-website-hp">Website</label>
              <input
                id="exp-website-hp"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteHp}
                onChange={(e) => setWebsiteHp(e.target.value)}
              />
            </div>
            {generalError && status === 'error' && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{generalError}</span>
              </div>
            )}

            {/* Tipo de interesse */}
            <div className="space-y-1.5">
              <label htmlFor="exp-interest" className="block text-xs font-bold text-[#4B161B]">
                Tipo de interesse *
              </label>
              <select
                id="exp-interest"
                value={selectedInterest}
                onChange={(e) => {
                  setInterest(e.target.value as ExpansionInterestType);
                  setFieldErrors({});
                }}
                className={inputCls}
              >
                {INTEREST_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Campos base */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="exp-name" className="block text-xs font-bold text-[#4B161B]">
                  Nome completo *
                </label>
                <input
                  id="exp-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Seu nome completo"
                  className={inputCls}
                />
                {fieldErrors.fullName && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.fullName}</span>}
              </div>

              <div className="space-y-1">
                <label htmlFor="exp-whatsapp" className="block text-xs font-bold text-[#4B161B]">
                  WhatsApp *
                </label>
                <input
                  id="exp-whatsapp"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(formatPhone(e.target.value))}
                  placeholder="(75) 99999-0000"
                  className={inputCls}
                />
                {fieldErrors.whatsapp && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.whatsapp}</span>}
              </div>

              <div className="space-y-1">
                <label htmlFor="exp-email" className="block text-xs font-bold text-[#4B161B]">
                  E-mail *
                </label>
                <input
                  id="exp-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@exemplo.com.br"
                  className={inputCls}
                />
                {fieldErrors.email && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.email}</span>}
              </div>

              <div className="space-y-1">
                <label htmlFor="exp-state" className="block text-xs font-bold text-[#4B161B]">
                  Estado *
                </label>
                <input
                  id="exp-state"
                  type="text"
                  maxLength={2}
                  value={state}
                  onChange={(e) => setState(e.target.value.toUpperCase())}
                  placeholder="BA"
                  className={inputCls}
                />
                {fieldErrors.state && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.state}</span>}
              </div>

              <div className="space-y-1">
                <label htmlFor="exp-city" className="block text-xs font-bold text-[#4B161B]">
                  Cidade *
                </label>
                <input
                  id="exp-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Ex.: Feira de Santana"
                  className={inputCls}
                />
                {fieldErrors.city && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.city}</span>}
              </div>
            </div>

            {/* Campos condicionais: Gestor Regional */}
            {selectedInterest === 'manager' && (
              <div className="pt-4 border-t border-[#DED5C7] grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="exp-lodge" className="block text-xs font-bold text-[#4B161B]">
                    Nome da Loja (opcional)
                  </label>
                  <input
                    id="exp-lodge"
                    type="text"
                    value={lodgeName}
                    onChange={(e) => setLodgeName(e.target.value)}
                    placeholder="ARLS..."
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="exp-potency" className="block text-xs font-bold text-[#4B161B]">
                    Potência ou Obediência (opcional)
                  </label>
                  <input
                    id="exp-potency"
                    type="text"
                    value={potency}
                    onChange={(e) => setPotency(e.target.value)}
                    placeholder="Ex.: GLEB, GOB-BA, COMAB..."
                    className={inputCls}
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="exp-region" className="block text-xs font-bold text-[#4B161B]">
                    Cidade ou região pretendida *
                  </label>
                  <input
                    id="exp-region"
                    type="text"
                    value={targetRegion}
                    onChange={(e) => setTargetRegion(e.target.value)}
                    placeholder="Ex.: Região Sudoeste / Vitória da Conquista"
                    className={inputCls}
                  />
                  {fieldErrors.targetRegion && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.targetRegion}</span>}
                </div>

                <div className="space-y-1">
                  <label htmlFor="exp-comm-exp" className="block text-xs font-bold text-[#4B161B]">
                    Experiência profissional ou comercial
                  </label>
                  <input
                    id="exp-comm-exp"
                    type="text"
                    value={commercialExperience}
                    onChange={(e) => setCommercialExperience(e.target.value)}
                    placeholder="Resumo da sua trajetória"
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="exp-lead-exp" className="block text-xs font-bold text-[#4B161B]">
                    Experiência com liderança e gestão
                  </label>
                  <input
                    id="exp-lead-exp"
                    type="text"
                    value={leadershipExperience}
                    onChange={(e) => setLeadershipExperience(e.target.value)}
                    placeholder="Ex.: Gestão de equipes, projetos..."
                    className={inputCls}
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label htmlFor="exp-motivation" className="block text-xs font-bold text-[#4B161B]">
                    Breve apresentação ou motivação *
                  </label>
                  <textarea
                    id="exp-motivation"
                    rows={3}
                    value={motivation}
                    onChange={(e) => setMotivation(e.target.value)}
                    placeholder="Por que deseja representar a Conexão Maçônica na sua região?"
                    className={inputCls}
                  />
                  {fieldErrors.motivation && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.motivation}</span>}
                </div>
              </div>
            )}

            {/* Campos condicionais: Apresentação institucional */}
            {selectedInterest === 'presentation' && (
              <div className="pt-4 border-t border-[#DED5C7] grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="exp-pres-lodge" className="block text-xs font-bold text-[#4B161B]">
                    Nome da Loja *
                  </label>
                  <input
                    id="exp-pres-lodge"
                    type="text"
                    value={lodgeName}
                    onChange={(e) => setLodgeName(e.target.value)}
                    placeholder="ARLS..."
                    className={inputCls}
                  />
                  {fieldErrors.lodgeName && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.lodgeName}</span>}
                </div>

                <div className="space-y-1">
                  <label htmlFor="exp-role" className="block text-xs font-bold text-[#4B161B]">
                    Cargo ou função (opcional)
                  </label>
                  <input
                    id="exp-role"
                    type="text"
                    value={roleInLodge}
                    onChange={(e) => setRoleInLodge(e.target.value)}
                    placeholder="Ex.: Venerável Mestre, Secretário..."
                    className={inputCls}
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <span className="block text-xs font-bold text-[#4B161B]">Preferência de formato</span>
                  <div className="flex flex-wrap gap-4 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="exp-format"
                        checked={formatPref === 'online'}
                        onChange={() => setFormatPref('online')}
                      />
                      <span>Online (videoconferência)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="exp-format"
                        checked={formatPref === 'presencial'}
                        onChange={() => setFormatPref('presencial')}
                      />
                      <span>Presencial</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* Campos condicionais: Anunciante */}
            {selectedInterest === 'advertiser' && (
              <div className="pt-4 border-t border-[#DED5C7] grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label htmlFor="exp-company" className="block text-xs font-bold text-[#4B161B]">
                    Nome da empresa *
                  </label>
                  <input
                    id="exp-company"
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Nome fantasia"
                    className={inputCls}
                  />
                  {fieldErrors.companyName && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.companyName}</span>}
                </div>

                <div className="space-y-1">
                  <label htmlFor="exp-segment" className="block text-xs font-bold text-[#4B161B]">
                    Segmento *
                  </label>
                  <input
                    id="exp-segment"
                    type="text"
                    value={segment}
                    onChange={(e) => setSegment(e.target.value)}
                    placeholder="Ex.: Saúde, Advocacia, Engenharia..."
                    className={inputCls}
                  />
                  {fieldErrors.segment && <span className="text-[11px] font-semibold text-red-700">{fieldErrors.segment}</span>}
                </div>
              </div>
            )}

            {/* Observações gerais */}
            {(selectedInterest === 'presentation' ||
              selectedInterest === 'advertiser' ||
              selectedInterest === 'partnership' ||
              selectedInterest === 'info') && (
              <div className="space-y-1">
                <label htmlFor="exp-notes" className="block text-xs font-bold text-[#4B161B]">
                  Observações
                </label>
                <textarea
                  id="exp-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Detalhes adicionais sobre o seu contato"
                  className={inputCls}
                />
              </div>
            )}

            {/* Consentimento LGPD */}
            <div className="space-y-1.5 pt-2 border-t border-[#DED5C7]">
              <label className="flex items-start gap-2.5 cursor-pointer text-xs text-[#625B55] leading-relaxed">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 rounded border-[#DED5C7] text-[#4B161B] focus:ring-[#4B161B]"
                />
                <span>
                  Autorizo o uso dos dados informados exclusivamente para que a equipe da Conexão Maçônica entre em contato sobre esta manifestação de interesse, conforme a{' '}
                  <Link href="/privacidade" target="_blank" className="text-[#4B161B] font-bold underline">
                    Política de Privacidade
                  </Link>. Eventuais informações sobre filiação maçônica têm acesso restrito à avaliação institucional.
                </span>
              </label>
              {fieldErrors.consent && <span className="block text-[11px] font-semibold text-red-700">{fieldErrors.consent}</span>}
            </div>

            <button
              type="submit"
              disabled={status === 'submitting'}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#4B161B] hover:bg-[#301015] px-6 py-3.5 text-sm font-extrabold text-white shadow-md transition-colors cursor-pointer disabled:opacity-60"
            >
              {status === 'submitting' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[#C9A227]" />
                  <span>Validando formulário...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4 text-[#C9A227]" />
                  <span>Enviar manifestação de interesse (Homologação)</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

