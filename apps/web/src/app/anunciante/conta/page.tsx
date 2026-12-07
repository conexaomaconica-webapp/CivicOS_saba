import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { getSignedMemberAvatarUrl } from '@/lib/member/member-profile-service';
import ProfileTabs from '@/app/minha-conta/perfil/profile-tabs';
import { getOwnProfileDTO } from '@/lib/member/profile-access-service';
import { resolveAdvertiserPortalContext } from '@/lib/advertiser/advertiser-access';
import { getPublicSupportContact } from '@/lib/directory/support-contact-server';
import { ShieldAlert, UserCircle2, Mail, Phone, Building2, MessageCircle } from 'lucide-react';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Dados e Suporte · Portal do Anunciante | Conexão Maçônica',
  robots: { index: false, follow: false },
};

function formatSupportWhatsapp(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return raw;
}

/**
 * Dados pessoais e senha do operador da conta + canais de suporte.
 * Em pré-visualização administrativa, exibe os dados do anunciante titular da empresa
 * (nunca os dados pessoais do administrador autenticado) em modo somente leitura.
 */
export default async function AdvertiserAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; businessId?: string }>;
}) {
  const { aba, businessId } = await searchParams;
  const supabase = await createServerSideClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=%2Fanunciante%2Fconta');

  const ctx = await resolveAdvertiserPortalContext(supabase, user.id, businessId);
  const support = await getPublicSupportContact(ctx.business?.tenant_id ?? null);
  const supportWhatsappDisplay = formatSupportWhatsapp(support.whatsapp);

  const avatarReader = ctx.isAdminPreview ? (createServiceRoleClient() ?? supabase) : supabase;

  if (ctx.isAdminPreview) {
    const advertiserAvatarUrl = await getSignedMemberAvatarUrl(ctx.advertiserAccount.avatarUrl, avatarReader);
    return (
      <div className="mx-auto max-w-3xl space-y-6 text-left">
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-bold">Modo de pré-visualização administrativa</p>
            <p>
              Você está autenticado como administrador ({ctx.sessionActor.email}). Para proteger a segurança e a titularidade,
              esta tela exibe apenas os dados cadastrais do anunciante vinculado à empresa em modo somente leitura.
            </p>
            {ctx.business?.id && (
              <Link
                href={`/admin/empresas/${ctx.business.id}`}
                className="inline-block font-bold underline text-[#4B161B] mt-1"
              >
                Gerenciar acesso e convites no Prontuário 360 →
              </Link>
            )}
          </div>
        </div>

        <section className="rounded-3xl border border-[#DED5C7] bg-white p-6 shadow-xs space-y-5">
          <div className="flex items-center gap-4 border-b border-[#F0EBE2] pb-4">
            {advertiserAvatarUrl ? (
              <img
                src={advertiserAvatarUrl}
                alt={ctx.advertiserAccount.name || 'Foto do anunciante'}
                className="h-14 w-14 rounded-full object-cover border border-[#C9A227]/50"
              />
            ) : (
              <div className="h-14 w-14 rounded-full bg-[#F8F5EF] border border-[#DED5C7] flex items-center justify-center text-[#5D1523]">
                <UserCircle2 className="h-8 w-8" />
              </div>
            )}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#96751E]">
                Titular / Responsável da Empresa
              </p>
              <h1 className="font-serif text-xl font-bold text-[#4B161B]">
                {ctx.advertiserAccount.name || 'Conta de anunciante ainda não vinculada'}
              </h1>
              {ctx.business?.name && (
                <p className="text-xs text-[#625B55] inline-flex items-center gap-1 mt-0.5">
                  <Building2 className="h-3.5 w-3.5" /> {ctx.business.name}
                </p>
              )}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="rounded-2xl bg-[#FDFBF7] border border-[#F0EBE2] p-3.5 space-y-1">
              <span className="text-[11px] font-semibold text-[#625B55] inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" /> E-mail de acesso do anunciante
              </span>
              <p className="font-bold text-[#301015] break-all">
                {ctx.advertiserAccount.email || 'Não informado'}
              </p>
            </div>
            <div className="rounded-2xl bg-[#FDFBF7] border border-[#F0EBE2] p-3.5 space-y-1">
              <span className="text-[11px] font-semibold text-[#625B55] inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5" /> Telefone
              </span>
              <p className="font-bold text-[#301015]">
                {ctx.advertiserAccount.phone || 'Não informado'}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-[#DED5C7] bg-white p-6 shadow-xs space-y-3">
          <h2 className="font-serif text-lg font-bold text-[#4B161B]">Suporte ao Anunciante</h2>
          <p className="text-xs text-[#625B55]">
            Canais oficiais exibidos para atendimento de contratação, dúvidas financeiras e revisão cadastral.
          </p>
          <div className="flex flex-wrap gap-3 text-xs">
            {support.whatsapp && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED5C7] bg-[#FDFBF7] px-3 py-2 font-semibold text-[#301015]">
                <MessageCircle className="h-4 w-4 text-[#4B161B]" /> WhatsApp: {supportWhatsappDisplay}
              </span>
            )}
            {support.email && (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED5C7] bg-[#FDFBF7] px-3 py-2 font-semibold text-[#301015]">
                <Mail className="h-4 w-4 text-[#4B161B]" /> {support.email}
              </span>
            )}
          </div>
        </section>
      </div>
    );
  }

  const profile = await getOwnProfileDTO(supabase, user.id);
  const providers: string[] = Array.isArray(user.app_metadata?.providers) ? user.app_metadata.providers : [];
  const canChangePassword = providers.length === 0 || providers.includes('email');
  const avatarUrl = await getSignedMemberAvatarUrl(
    profile?.avatar_url || ctx.advertiserAccount.avatarUrl || user.user_metadata?.avatar_url,
    supabase
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6 text-left">
      <div>
        <p className="text-sm text-stone-500">Minha Conta</p>
        <h1 className="font-serif text-2xl font-bold text-[var(--member-primary,#4B161B)] sm:text-3xl">
          Dados pessoais e suporte
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Dados da pessoa que opera esta conta. Eles não são publicados no Guia. Para alterar os dados da empresa, use{' '}
          <a href="/anunciante/empresa" className="font-bold underline">Perfil da Empresa</a>.
        </p>
      </div>
      <ProfileTabs
        initialTab={aba === 'senha' ? 'senha' : 'dados'}
        canChangePassword={canChangePassword}
        profile={{
          name: profile?.name || ctx.advertiserAccount.name || user.user_metadata?.name || '',
          email: user.email || profile?.email || '',
          phone: profile?.phone || ctx.advertiserAccount.phone || '',
          city: profile?.city || '',
          state: profile?.state || '',
          avatarUrl,
        }}
      />

      <section className="rounded-3xl border border-[#DED5C7] bg-white p-6 shadow-xs space-y-3">
        <h2 className="font-serif text-lg font-bold text-[#4B161B]">Suporte Conexão Maçônica</h2>
        <p className="text-xs text-[#625B55]">
          Precisa de ajuda com sua contratação, vínculo maçônico, contrato ou faturas? Fale diretamente com nossa equipe.
        </p>
        <div className="flex flex-wrap gap-3 text-xs">
          {support.whatsapp && (
            <a
              href={`https://wa.me/${support.whatsapp.replace(/\D/g, '')}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4B161B] px-4 py-2 font-bold text-[#F8F5EF] hover:bg-[#5D1523]"
            >
              <MessageCircle className="h-4 w-4 text-[#C9A227]" /> Falar no WhatsApp ({supportWhatsappDisplay})
            </a>
          )}
          {support.email && (
            <a
              href={`mailto:${support.email}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED5C7] bg-[#FDFBF7] px-4 py-2 font-semibold text-[#301015]"
            >
              <Mail className="h-4 w-4 text-[#4B161B]" /> {support.email}
            </a>
          )}
        </div>
      </section>
    </div>
  );
}
