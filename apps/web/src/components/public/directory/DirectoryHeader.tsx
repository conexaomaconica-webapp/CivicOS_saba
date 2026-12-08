'use client';

import { guiaHomePath, isGuiaHomePathname } from '@/lib/site/home-switch';
import { useHomeSwitchActive } from '@/components/public/home-switch-context';
import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { Heart, MapPin, User, Menu, X, Search, PlusCircle, LogOut, UserPlus, Landmark, ShieldCheck, Compass, Scale, Calendar, Store, Award, ChevronDown, Check } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { useFavorites } from '@/lib/directory/favorites-context';
import { CategoryIcon, APP_CATEGORIES } from '@/components/landing/LandingMobileTopBar';
import { DirectoryLiveSearchBox } from './DirectoryLiveSearchBox';
import { canonicalPotencyCode } from '@/lib/lodges/potency';
import { useTenantBrand } from '@/app/Providers';
import { BRAZIL_STATES, buildCitiesByState, filterBrazilLocations } from '@/lib/geo/brazil-states';

type DirectoryHeaderProps = {
  appName?: string;
  logoUrl?: string | null;
  selectedCity?: string | null;
  availableCities?: string[];
  citiesByState?: Record<string, string[]>;
  onCityChange?: (city: string) => void;
  categories?: Array<{ id?: string; slug: string; name: string; icon_name?: string | null; business_count?: number }>;
  potencies?: Array<{ id?: string; slug: string; name: string; abbreviation?: string }>;
  hideMobileSearchAndCategories?: boolean;
};

const DEFAULT_HEADER_POTENCIES = [
  { key: '', label: 'Todas', code: '' },
  { key: 'GOB', label: 'GOB', code: 'GOB' },
  { key: 'CMSB', label: 'CMSB', code: 'CMSB' },
  { key: 'COMAB', label: 'COMAB', code: 'COMAB' },
  { key: 'GOSP', label: 'GOSP', code: 'GOSP' },
];

const EVENT_HEADER_FILTERS = [
  { key: 'all', label: 'Todos', type: 'all' },
  { key: 'empresas', label: 'Empresas', type: 'empresas' },
  { key: 'lojas', label: 'Lojas Maçônicas', type: 'lojas' },
] as const;

function EventHeaderIcon({ type }: { type: string }) {
  if (type === 'empresas') return <Store className="h-5 w-5" />;
  if (type === 'lojas') return <Landmark className="h-5 w-5" />;
  return <Calendar className="h-5 w-5" />;
}

function PotencyHeaderIcon({ code }: { code: string }) {
  const upper = code.toUpperCase();
  if (!upper) return <Landmark className="h-5 w-5" />;
  if (upper.includes('GOB')) return <ShieldCheck className="h-5 w-5" />;
  if (upper.includes('CMSB')) return <Compass className="h-5 w-5" />;
  if (upper.includes('COMAB')) return <Scale className="h-5 w-5" />;
  if (upper.includes('GOSP')) return <Award className="h-5 w-5" />;
  return <Landmark className="h-5 w-5" />;
}

export function DirectoryHeader({
  appName = 'Conexão Maçônica',
  logoUrl,
  selectedCity,
  availableCities = [],
  citiesByState,
  onCityChange,
  categories = [],
  potencies = [],
  hideMobileSearchAndCategories = false,
}: DirectoryHeaderProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const homeSwitchActive = useHomeSwitchActive();
  const { favoritesCount, setIsModalOpen } = useFavorites();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Sessão: undefined = ainda verificando, null = visitante, objeto = pessoa logada.
  const [viewer, setViewer] = useState<{ name: string; href: string } | null | undefined>(undefined);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    const resolveViewer = async (user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> } | null) => {
      if (!active) return;
      if (!user) {
        setViewer(null);
        return;
      }
      const meta = user.user_metadata || {};
      const metaName = [meta.full_name, meta.name].find((v): v is string => typeof v === 'string' && v.trim().length > 0);
      let name = metaName || (user.email ? user.email.split('@')[0]! : 'Minha conta');
      let href = '/minha-conta';
      try {
        const { data: profile } = await (supabase as any).from('profiles').select('name, role').eq('id', user.id).maybeSingle();
        if (profile?.name) name = profile.name;
        // Membros vão para a própria conta; demais perfis (anunciante, admin) para a Central de Acessos.
        if (profile?.role && profile.role !== 'member') href = '/login';
      } catch { }
      if (active) setViewer({ name: String(name).trim().split(/\s+/)[0] || 'Minha conta', href });
    };

    supabase.auth.getUser().then(({ data }) => void resolveViewer(data.user as any)).catch(() => active && setViewer(null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => void resolveViewer((session?.user as any) ?? null));
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleLogout = async () => {
    await createClient().auth.signOut();
    setViewer(null);
    setMobileMenuOpen(false);
    router.refresh();
  };

  // Depois de entrar (ou criar a conta), a pessoa volta para esta mesma página.
  const currentSearch = searchParams ? searchParams.toString() : '';
  const returnTo = `${pathname || guiaHomePath(homeSwitchActive)}${currentSearch ? `?${currentSearch}` : ''}`;
  const loginHref = `/login?redirect=${encodeURIComponent(returnTo)}`;
  const registerHref = `/register?redirect=${encodeURIComponent(returnTo)}`;

  const brand = useTenantBrand();
  const currentParamCity = searchParams ? (searchParams.get('city') || searchParams.get('cidade') || '') : '';
  const activeCity = selectedCity !== undefined && selectedCity !== null ? selectedCity : currentParamCity;
  const logoSrc = logoUrl || brand.logoUrl || '/logoconexao_red_vert.png';

  const handleCityChange = (city: string) => {
    if (onCityChange) {
      onCityChange(city);
    } else {
      const currentParams = searchParams ? searchParams.toString() : '';
      const params = new URLSearchParams(currentParams);
      if (city) {
        params.set('city', city);
      } else {
        params.delete('city');
        params.delete('cidade');
      }
      params.delete('page');
      const queryString = params.toString();
      router.push(`${pathname}${queryString ? `?${queryString}` : ''}`);
    }
  };

  const currentCat = searchParams ? (searchParams.get('cat') || searchParams.get('category') || '') : '';
  const currentPotency = searchParams ? (searchParams.get('potency') || '') : '';
  const currentEventType = searchParams ? (searchParams.get('type') || 'all') : 'all';
  const isLodgesSection = Boolean(pathname?.startsWith('/guia/lojas'));
  const isBenefitsSection = Boolean(pathname?.startsWith('/guia/beneficios'));
  const isEventsSection = Boolean(pathname?.startsWith('/guia/eventos') || pathname?.startsWith('/eventos'));
  const isEmpresasListing = Boolean(pathname === '/guia/empresas' || pathname?.startsWith('/guia/empresas/'));
  const isGuiaHome = isGuiaHomePathname(pathname, homeSwitchActive);
  const isBusinessProfilePage = Boolean(
    hideMobileSearchAndCategories ||
    (pathname?.startsWith('/guia/') &&
      !isGuiaHome &&
      !isEmpresasListing &&
      !isLodgesSection &&
      !isBenefitsSection &&
      !isEventsSection)
  );

  const headerSearchMode: 'businesses' | 'lodges' | 'benefits' | 'events' = isLodgesSection
    ? 'lodges'
    : isBenefitsSection
      ? 'benefits'
      : isEventsSection
        ? 'events'
        : 'businesses';

  const headerPlaceholder = isLodgesSection
    ? 'Buscar por cidade, potência, dia da reunião ou nome da loja...'
    : isBenefitsSection
      ? 'Buscar benefícios, descontos ou empresas...'
      : isEventsSection
        ? 'Buscar eventos, palestras ou comunicados...'
        : 'Buscar empresas ou serviços...';

  const headerActionUrl = isLodgesSection
    ? '/guia/lojas'
    : isBenefitsSection
      ? '/guia/beneficios'
      : isEventsSection
        ? '/guia/eventos'
        : '/guia/empresas';

  const headerPotencies = React.useMemo(() => {
    const base = [...DEFAULT_HEADER_POTENCIES];
    const seen = new Set(base.map((p) => p.code.toUpperCase()));
    for (const p of potencies || []) {
      const canonical = canonicalPotencyCode(p.abbreviation || p.slug || p.name || '').trim();
      const upper = canonical.toUpperCase();
      if (!canonical || seen.has(upper)) continue;
      seen.add(upper);
      base.push({
        key: canonical,
        label: p.abbreviation || p.name || canonical,
        code: canonical,
      });
    }
    return base;
  }, [potencies]);

  const handlePotencyClick = (potencyCode: string) => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : '');
    const canonicalCurrent = canonicalPotencyCode(currentPotency);
    const canonicalNew = canonicalPotencyCode(potencyCode);
    const isSame =
      (!canonicalNew && !canonicalCurrent) ||
      (canonicalNew && canonicalCurrent.toUpperCase() === canonicalNew.toUpperCase());

    if (!canonicalNew || isSame) {
      params.delete('potency');
    } else {
      params.set('potency', canonicalNew);
    }
    params.delete('page');
    const qs = params.toString();
    router.push(`/guia/lojas${qs ? `?${qs}` : ''}`);
  };

  const handleEventTypeClick = (eventType: string) => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : '');
    if (!eventType || eventType === 'all' || currentEventType === eventType) {
      params.delete('type');
    } else {
      params.set('type', eventType);
    }
    params.delete('page');
    const qs = params.toString();
    router.push(`/guia/eventos${qs ? `?${qs}` : ''}`);
  };

  const headerCategories = React.useMemo(() => {
    if (categories && categories.length > 0) {
      // Prioriza categorias que têm empresas no catálogo
      const withBiz = categories.filter((c) => (c.business_count ?? 0) > 0);
      const withoutBiz = categories.filter((c) => !(c.business_count && c.business_count > 0));
      return [...withBiz, ...withoutBiz];
    }
    return APP_CATEGORIES;
  }, [categories]);

  const handleCategoryClick = (catSlug: string) => {
    const params = new URLSearchParams(searchParams ? searchParams.toString() : '');
    if (currentCat === catSlug) {
      params.delete('cat');
      params.delete('category');
    } else {
      params.set('cat', catSlug);
      params.delete('category');
    }
    params.delete('page');

    // Se o usuário está na página inicial do Guia (/guia), permanece em /guia e rola até a listagem #todas
    // Se está em /guia/empresas, permanece em /guia/empresas
    const isGuiaHome = isGuiaHomePathname(pathname, homeSwitchActive);
    const targetPath = isGuiaHome ? guiaHomePath(homeSwitchActive) : (pathname || '/guia/empresas');
    const hash = isGuiaHome ? '#todas' : '';
    router.push(`${targetPath}?${params.toString()}${hash}`);
  };

  const citiesToDisplay = Array.from(new Set(
    (availableCities || []).filter((city): city is string => typeof city === 'string' && city.trim().length > 0)
  )).sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const resolvedCitiesByState = React.useMemo(() => {
    if (citiesByState && Object.keys(citiesByState).length > 0) return citiesByState;
    return buildCitiesByState([], citiesToDisplay);
  }, [citiesByState, citiesToDisplay]);

  const [cityPickerOpen, setCityPickerOpen] = useState<'desktop' | 'mobile' | null>(null);
  const [selectedStateUf, setSelectedStateUf] = useState<string>('');
  const [locationQuery, setLocationQuery] = useState<string>('');
  const desktopPickerRef = useRef<HTMLDivElement>(null);
  const mobilePickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!cityPickerOpen) {
      setLocationQuery('');
      return;
    }
    const onOutside = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        desktopPickerRef.current?.contains(target) ||
        mobilePickerRef.current?.contains(target)
      ) {
        return;
      }
      setCityPickerOpen(null);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setCityPickerOpen(null);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [cityPickerOpen]);

  const selectCityAndClose = (cityValue: string) => {
    setLocationQuery('');
    setCityPickerOpen(null);
    handleCityChange(cityValue);
  };

  const renderLocationPopover = (align: 'right' | 'left') => {
    const stateInfo = BRAZIL_STATES.find((s) => s.uf === selectedStateUf);
    const stateCities = selectedStateUf ? resolvedCitiesByState[selectedStateUf] || [] : [];
    const trimmedLocationQuery = locationQuery.trim();
    const quickLocations = trimmedLocationQuery
      ? filterBrazilLocations(trimmedLocationQuery, resolvedCitiesByState)
      : null;

    return (
      <div
        role="dialog"
        aria-label="Selecionar localização"
        className={`absolute top-full mt-2 ${align === 'right' ? 'right-0' : 'left-0'
          } z-[1300] w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-[#C9A227]/40 bg-white p-3.5 text-stone-900 shadow-2xl space-y-3`}
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={locationQuery}
            onChange={(e) => setLocationQuery(e.target.value)}
            placeholder="Buscar estado ou cidade..."
            aria-label="Buscar estado ou cidade"
            className="w-full rounded-xl border border-stone-300 bg-stone-50 py-2 pl-8 pr-8 text-xs font-medium text-stone-800 outline-none focus:border-[#4B161B] focus:bg-white"
          />
          {locationQuery && (
            <button
              type="button"
              onClick={() => setLocationQuery('')}
              aria-label="Limpar busca de localização"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {quickLocations ? (
          <div className="max-h-64 space-y-2 overflow-y-auto pr-0.5">
            {quickLocations.matchesBrazil && (
              <button
                type="button"
                onClick={() => {
                  setSelectedStateUf('');
                  selectCityAndClose('');
                }}
                className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${!activeCity
                    ? 'bg-[#4B161B] text-white'
                    : 'bg-stone-100 text-[#4B161B] hover:bg-stone-200'
                  }`}
              >
                <span>Todo o Brasil (Todas as cidades)</span>
                {!activeCity && <Check className="w-3.5 h-3.5 text-[#C9A227]" />}
              </button>
            )}

            {quickLocations.matchedCities.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Cidades cadastradas
                </p>
                {quickLocations.matchedCities.map((item) => (
                  <button
                    key={`${item.uf}-${item.city}`}
                    type="button"
                    onClick={() => selectCityAndClose(item.city)}
                    className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${activeCity === item.city
                        ? 'bg-[#4B161B]/10 text-[#4B161B]'
                        : 'text-stone-700 hover:bg-stone-100'
                      }`}
                  >
                    <span className="truncate">{item.city}</span>
                    <span className="ml-2 shrink-0 rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold text-stone-600">
                      {item.uf}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {quickLocations.matchedStates.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                  Estados
                </p>
                {quickLocations.matchedStates.map((st) => (
                  <button
                    key={st.uf}
                    type="button"
                    onClick={() => {
                      setSelectedStateUf(st.uf);
                      setLocationQuery('');
                    }}
                    className="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer"
                  >
                    <span>{st.name} ({st.uf})</span>
                    <span className="text-[10px] text-stone-500">
                      {st.cityCount > 0 ? `${st.cityCount} cidade${st.cityCount > 1 ? 's' : ''}` : 'Ver estado'}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {!quickLocations.matchesBrazil &&
              quickLocations.matchedCities.length === 0 &&
              quickLocations.matchedStates.length === 0 && (
                <p className="rounded-xl bg-stone-50 px-3 py-2 text-center text-[11px] text-stone-600">
                  Nenhuma localidade encontrada para &quot;{trimmedLocationQuery}&quot;.
                </p>
              )}
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setSelectedStateUf('');
                selectCityAndClose('');
              }}
              className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${!activeCity
                  ? 'bg-[#4B161B] text-white'
                  : 'bg-stone-100 text-[#4B161B] hover:bg-stone-200'
                }`}
            >
              <span>Todo o Brasil (Todas as cidades)</span>
              {!activeCity && <Check className="w-3.5 h-3.5 text-[#C9A227]" />}
            </button>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-500">
                Escolher Estado
              </label>
              <select
                aria-label="Escolher Estado"
                value={selectedStateUf}
                onChange={(e) => setSelectedStateUf(e.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-2.5 py-2 text-xs font-semibold text-stone-800 outline-none focus:border-[#4B161B]"
              >
                <option value="">Selecione um estado...</option>
                {BRAZIL_STATES.map((st) => {
                  const count = (resolvedCitiesByState[st.uf] || []).length;
                  return (
                    <option key={st.uf} value={st.uf}>
                      {st.name} ({st.uf}){count > 0 ? ` • ${count} ${count === 1 ? 'cidade' : 'cidades'}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedStateUf && (
              <div className="space-y-1.5 border-t border-stone-200 pt-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  Cidades cadastradas em {stateInfo?.name || selectedStateUf}
                </p>
                {stateCities.length > 0 ? (
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {stateCities.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => selectCityAndClose(c)}
                        className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${activeCity === c
                            ? 'bg-[#4B161B]/10 text-[#4B161B]'
                            : 'text-stone-700 hover:bg-stone-100'
                          }`}
                      >
                        <span>{c}</span>
                        {activeCity === c && <Check className="w-3.5 h-3.5 text-[#4B161B]" />}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="whitespace-normal break-words rounded-xl bg-stone-50 px-3 py-2 text-[11px] text-stone-600 leading-relaxed">
                    Ainda não há empresas cadastradas em {stateInfo?.name || selectedStateUf}. Em breve novas cidades!
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const navLinks = [
    { href: '/guia', label: 'Início', exact: true, icon: Compass },
    { href: '/guia/empresas', label: 'Empresas', icon: Store },
    { href: '/guia/lojas', label: 'Lojas Maçônicas', icon: Landmark },
    { href: '/guia/beneficios', label: 'Benefícios', icon: Award },
    { href: '/guia/eventos', label: 'Eventos', icon: Calendar },
  ];

  const isLinkActive = (href: string, exact = false) => {
    if (!pathname) return false;
    if (exact) return pathname === href;
    return pathname.startsWith(href);
  };

  return (
    <>
      <header className="dh-header sticky top-0 z-[1100]">
        <div className="dh-container dh-header__inner hidden md:flex">
          {/* Brand / Logo */}
          <Link href="/guia" className="dh-header__brand">
            <Image
              src={logoSrc}
              alt={appName}
              width={160}
              height={56}
              className="h-12 w-auto object-contain py-1"
              priority
              unoptimized
            />
          </Link>

          {/* Navigation Links (Desktop) */}
          <nav className="dh-header__nav hidden md:flex" aria-label="Navegação do Guia">
            {navLinks.map((link) => {
              const active = isLinkActive(link.href, link.exact);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`dh-header__link ${active ? 'dh-header__link--active' : ''}`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {/* Desktop Actions & City Selector */}
          <div className="dh-header__actions hidden md:flex items-center gap-3">
            {/* Seletor de Cidade / Estado (Todo o Brasil) */}
            <div ref={desktopPickerRef} className="relative">
              <button
                type="button"
                onClick={() => setCityPickerOpen((prev) => (prev === 'desktop' ? null : 'desktop'))}
                aria-expanded={cityPickerOpen === 'desktop'}
                aria-label="Filtrar por cidade ou estado"
                className="dh-city-dropdown inline-flex items-center gap-1.5 text-white font-semibold text-xs cursor-pointer"
              >
                <MapPin className="w-4 h-4 text-[#C9A227] shrink-0" />
                <span className="max-w-[140px] truncate">{activeCity || 'Todo o Brasil'}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#C9A227] shrink-0" />
              </button>
              {cityPickerOpen === 'desktop' && renderLocationPopover('right')}
            </div>

            {/* Botão de Favoritos com Badge */}
            <button
              onClick={() => setIsModalOpen(true)}
              className="dh-header__icon-btn relative"
              title="Ver meus favoritos"
              aria-label="Favoritos"
            >
              <Heart className={`w-5 h-5 ${favoritesCount > 0 ? 'fill-red-500 text-red-500' : ''}`} />
              {favoritesCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center border border-[#2b060d] animate-pulse">
                  {favoritesCount}
                </span>
              )}
            </button>

            {/* Botão Anunciar Empresa */}
            <Link
              href="/anunciar"
              className="hidden lg:flex items-center gap-1.5 bg-[#C9A227]/15 hover:bg-[#C9A227]/25 text-[#f3cf68] hover:text-white text-xs font-semibold px-3.5 py-1.5 rounded-full border border-[#C9A227]/50 shadow-sm transition-all"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Anunciar</span>
            </Link>

            {/* Sessão: Entrar / Cadastrar (visitante) ou Minha conta + Sair (logado) */}
            {viewer === undefined ? (
              <span className="h-8 w-24" aria-hidden="true" />
            ) : viewer ? (
              <div className="flex items-center gap-2">
                <Link
                  href={viewer.href}
                  className="flex items-center gap-2 bg-[#C9A227] hover:bg-[#b89320] text-[#2b060d] text-xs font-bold px-4 py-1.5 rounded-full shadow-md hover:shadow-lg transition-all border border-[#ffd866]/30"
                  title="Ir para minha conta"
                >
                  <User className="w-4 h-4 text-[#2b060d]" />
                  <span className="max-w-[64px] truncate lg:max-w-[110px]">Olá, {viewer.name}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="dh-header__icon-btn"
                  title="Sair"
                  aria-label="Sair da conta"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <Link href={registerHref} className="hidden 2xl:inline whitespace-nowrap text-xs font-semibold text-[#f3cf68] hover:text-white transition-colors">
                  Cadastre-se grátis
                </Link>
                <Link
                  href={loginHref}
                  className="flex items-center gap-2 bg-[#C9A227] hover:bg-[#b89320] text-[#2b060d] text-xs font-bold px-4 py-1.5 rounded-full shadow-md hover:shadow-lg transition-all border border-[#ffd866]/30"
                >
                  <User className="w-4 h-4 text-[#2b060d]" />
                  <span>Entrar</span>
                </Link>
              </>
            )}
          </div>

        </div>

        {/* Topo Mobile (< md) — Formato idêntico ao App nativo da Conexão Maçônica */}
        <div className="flex flex-col gap-2 px-3 pt-2 pb-2 md:hidden bg-[#4b161b] text-white border-b border-[#c9a227]/40 shadow-md">
          {/* Linha 1: Marca + Seletor de Cidades ao lado da Logo + Ações */}
          <div className="flex items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Link href="/guia" className="inline-flex shrink-0 items-center" aria-label="Conexão Maçônica — início">
                <Image
                  src={logoSrc}
                  alt={appName}
                  width={160}
                  height={56}
                  className="h-8 w-auto object-contain brightness-110"
                  priority
                  unoptimized
                />
              </Link>

              {/* Seletor de Cidades/Estados no topo ao lado da logo (Web Mobile) */}
              <div ref={mobilePickerRef} className="relative">
                <button
                  type="button"
                  onClick={() => setCityPickerOpen((prev) => (prev === 'mobile' ? null : 'mobile'))}
                  aria-expanded={cityPickerOpen === 'mobile'}
                  aria-label="Filtrar por cidade ou estado"
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full border border-[#c9a227]/50 bg-white/10 text-xs font-semibold text-[#f3eedd] max-w-[170px] hover:bg-white/15 transition-colors cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#c9a227] shrink-0" />
                  <span className="truncate">{activeCity || 'Todo o Brasil'}</span>
                  <span className="text-[#dfbd58] text-[10px] shrink-0">▾</span>
                </button>
                {cityPickerOpen === 'mobile' && renderLocationPopover('left')}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {/* Favoritos */}
              <button
                onClick={() => setIsModalOpen(true)}
                className="dh-header__icon-btn relative p-1.5"
                aria-label="Favoritos"
              >
                <Heart className={`w-4 h-4 ${favoritesCount > 0 ? 'fill-red-500 text-red-500' : ''}`} />
                {favoritesCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[9px] font-bold w-3.5 h-3.5 rounded-full flex items-center justify-center">
                    {favoritesCount}
                  </span>
                )}
              </button>

              {/* Menu */}
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="dh-header__icon-btn p-1.5 text-white"
                aria-label="Abrir menu de navegação"
              >
                {mobileMenuOpen ? <X className="w-5 h-5 text-[#c9a227]" /> : <Menu className="w-5 h-5 text-white" />}
              </button>
            </div>
          </div>

          {!isBusinessProfilePage && (
            <>
              {/* Linha 2: Campo Buscar contextual conforme a página atual */}
              <DirectoryLiveSearchBox
                variant="header"
                searchMode={headerSearchMode}
                placeholder={headerPlaceholder}
                selectedCity={activeCity}
                selectedPotency={isLodgesSection ? currentPotency : undefined}
                availableCities={citiesToDisplay}
                categories={headerCategories.map((c) => ({ id: 'id' in c ? c.id : undefined, slug: c.slug, name: c.name }))}
                initialQuery={searchParams ? (searchParams.get('q') || '') : ''}
                actionUrl={headerActionUrl}
              />

              {/* Linha de Navegação Rápida no Mobile: Empresas | Lojas Maçônicas | Benefícios | Eventos */}
              <nav className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1 pb-0.5 md:hidden" aria-label="Navegação do Guia">
                {navLinks.map((link) => {
                  const active = isLinkActive(link.href, link.exact);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition-all ${active
                          ? 'bg-[#c9a227] text-[#2b060d] shadow-sm'
                          : 'bg-white/10 text-white/90 hover:bg-white/15'
                        }`}
                    >
                      <link.icon className={`w-3.5 h-3.5 ${active ? 'text-[#2b060d]' : 'text-[#c9a227]'}`} />
                      <span>{link.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </>
          )}
        </div>

        {/* Mobile Drawer Menu Overlay */}
        {mobileMenuOpen && (
          <div className="animate-fadeIn border-b border-[#c9a227]/40 bg-[#4b161b] px-4 py-5 shadow-2xl transition-all md:hidden">
            <nav className="flex flex-col gap-3 mb-5">
              {navLinks.map((link) => {
                const active = isLinkActive(link.href, link.exact);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`text-sm font-semibold py-2 px-3 rounded-lg transition-colors flex items-center justify-between ${active
                        ? 'bg-[#C9A227]/20 text-[#f3cf68] border-l-4 border-[#C9A227]'
                        : 'text-white/80 hover:bg-white/5 hover:text-white'
                      }`}
                  >
                    <span>{link.label}</span>
                  </Link>
                );
              })}
            </nav>

            <div className="pt-3 border-t border-white/10 flex flex-col gap-2.5">
              <Link
                href="/anunciar"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-center gap-2 bg-[#C9A227]/15 hover:bg-[#C9A227]/25 text-[#f3cf68] text-xs font-semibold py-2.5 rounded-xl border border-[#C9A227]/50 w-full shadow-sm transition-all"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Anunciar Empresa</span>
              </Link>

              {viewer ? (
                <>
                  <Link
                    href={viewer.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 bg-[#C9A227] hover:bg-[#b89320] text-[#2b060d] text-xs font-bold py-2.5 rounded-xl shadow-md w-full transition-all border border-[#ffd866]/30"
                  >
                    <User className="w-4 h-4 text-[#2b060d]" />
                    <span>Olá, {viewer.name} — minha conta</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex items-center justify-center gap-2 text-white/80 hover:text-white text-xs font-semibold py-2 w-full"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sair</span>
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href={loginHref}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 bg-[#C9A227] hover:bg-[#b89320] text-[#2b060d] text-xs font-bold py-2.5 rounded-xl shadow-md w-full transition-all border border-[#ffd866]/30"
                  >
                    <User className="w-4 h-4 text-[#2b060d]" />
                    <span>Entrar no Portal</span>
                  </Link>
                  <Link
                    href={registerHref}
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex items-center justify-center gap-2 text-[#f3cf68] hover:text-white text-xs font-semibold py-2 w-full"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Cadastre-se grátis como membro</span>
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Linha 3: Slider Horizontal de Ícones (Carrossel não-fixo: rola livremente abaixo da barra de busca) */}
      {!isBusinessProfilePage && (
        <div
          className="w-full px-3 overflow-x-auto scrollbar-none py-1.5 bg-[#4b161b] border-b border-[#c9a227]/30 md:hidden"
          role="region"
          aria-label={
            isLodgesSection
              ? 'Potências Maçônicas'
              : isEventsSection
                ? 'Filtrar eventos por origem'
                : 'Categorias em destaque'
          }
        >
          <div className="flex gap-2.5 w-max">
            {isLodgesSection
              ? headerPotencies.map((pot) => {
                const canonicalCurrent = canonicalPotencyCode(currentPotency);
                const isActive =
                  (!pot.code && !canonicalCurrent) ||
                  Boolean(pot.code && canonicalCurrent.toUpperCase() === pot.code.toUpperCase());
                return (
                  <button
                    key={pot.key || 'all-potencies'}
                    type="button"
                    onClick={() => handlePotencyClick(pot.code)}
                    className={`flex flex-col items-center gap-1 w-[64px] shrink-0 text-center transition-all ${isActive ? 'scale-105' : 'opacity-90 hover:opacity-100'
                      }`}
                  >
                    <div
                      className={`relative flex h-11 w-11 items-center justify-center rounded-2xl shadow-sm transition-all ${isActive
                          ? 'bg-[#c9a227] text-[#2a0a10] ring-2 ring-white shadow-md'
                          : 'bg-[#fffdfa] text-[#4b161b] border border-[#e2d1bd] hover:border-[#c9a227]'
                        }`}
                    >
                      <PotencyHeaderIcon code={pot.code} />
                      {pot.code && (
                        <span
                          className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#c9a227] border-2 border-[#4b161b]"
                          title={`Filtrar por ${pot.label}`}
                        />
                      )}
                    </div>
                    <span
                      className={`text-[10px] font-bold leading-tight line-clamp-1 w-full ${isActive ? 'text-[#dfbd58]' : 'text-[#f3eedd]'
                        }`}
                    >
                      {pot.label}
                    </span>
                  </button>
                );
              })
              : isEventsSection
                ? EVENT_HEADER_FILTERS.map((evFilter) => {
                  const isActive =
                    (evFilter.type === 'all' && (!currentEventType || currentEventType === 'all')) ||
                    currentEventType === evFilter.type;
                  return (
                    <button
                      key={evFilter.key}
                      type="button"
                      onClick={() => handleEventTypeClick(evFilter.type)}
                      className={`flex flex-col items-center gap-1 w-[76px] shrink-0 text-center transition-all ${isActive ? 'scale-105' : 'opacity-90 hover:opacity-100'
                        }`}
                    >
                      <div
                        className={`relative flex h-11 w-11 items-center justify-center rounded-2xl shadow-sm transition-all ${isActive
                            ? 'bg-[#c9a227] text-[#2a0a10] ring-2 ring-white shadow-md'
                            : 'bg-[#fffdfa] text-[#4b161b] border border-[#e2d1bd] hover:border-[#c9a227]'
                          }`}
                      >
                        <EventHeaderIcon type={evFilter.type} />
                        {evFilter.type !== 'all' && (
                          <span
                            className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#c9a227] border-2 border-[#4b161b]"
                            title={`Eventos de ${evFilter.label}`}
                          />
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-bold leading-tight line-clamp-1 w-full ${isActive ? 'text-[#dfbd58]' : 'text-[#f3eedd]'
                          }`}
                      >
                        {evFilter.label}
                      </span>
                    </button>
                  );
                })
                : headerCategories.map((cat) => {
                  const isActive = currentCat === cat.slug;
                  const hasCount = ('business_count' in cat && (cat.business_count ?? 0) > 0) || Boolean((cat as any).isCatalog);
                  return (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => handleCategoryClick(cat.slug)}
                      className={`flex flex-col items-center gap-1 w-[60px] shrink-0 text-center transition-all ${isActive ? 'scale-105' : 'opacity-90 hover:opacity-100'
                        }`}
                    >
                      <div
                        className={`relative flex h-11 w-11 items-center justify-center rounded-2xl shadow-sm transition-all ${isActive
                            ? 'bg-[#c9a227] text-[#2a0a10] ring-2 ring-white shadow-md'
                            : 'bg-[#fffdfa] text-[#4b161b] border border-[#e2d1bd] hover:border-[#c9a227]'
                          }`}
                      >
                        <CategoryIcon slug={cat.slug} name={cat.name} />
                        {hasCount && (
                          <span
                            className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#c9a227] border-2 border-[#4b161b]"
                            title="Ativo no Catálogo"
                          />
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-bold leading-tight line-clamp-1 w-full ${isActive ? 'text-[#dfbd58]' : 'text-[#f3eedd]'
                          }`}
                      >
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
          </div>
        </div>
      )}
    </>
  );
}

