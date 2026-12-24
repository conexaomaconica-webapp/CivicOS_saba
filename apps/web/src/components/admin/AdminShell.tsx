'use client';

import React, { useState } from 'react';
import { AdminHeader } from './AdminHeader';
import { AdminSidebar } from './AdminSidebar';

import Link from 'next/link';

interface AdminShellProps {
  children: React.ReactNode;
  isSandbox?: boolean;
  showCommercial?: boolean;
  userRole?: string;
  allowedModules?: string[] | null;
}

import { usePathname } from 'next/navigation';

const MODULE_PATH_PREFIXES: Record<string, string[]> = {
  dashboard: ['/admin'],
  risco: ['/admin/risco'],
  contratacoes: ['/admin/contratacoes'],
  aprovacoes: ['/admin/aprovacoes'],
  empresas: ['/admin/empresas'],
  lojas: ['/admin/lojas'],
  planos: ['/admin/planos'],
  campanhas: ['/admin/campanhas'],
  bolao: ['/admin/bolao'],
  expansao: ['/admin/expansao'],
  pagamentos: ['/admin/pagamentos'],
  guia: ['/admin/guia', '/admin/categorias', '/admin/banners', '/admin/destaques'],
  visibilidade: ['/admin/visibilidade'],
  eventos: ['/admin/eventos'],
  pesquisas: ['/admin/pesquisas'],
  conexoes: ['/admin/conexoes'],
  comunicacao: ['/admin/notificacoes', '/admin/comunicacao'],
  reviews: ['/admin/reviews'],
  marca: ['/admin/marca'],
  settings: ['/admin/settings'],
};

function isPathAllowedForModules(pathname: string | null, allowedModules: string[] | null): boolean {
  if (!pathname || !allowedModules || allowedModules.length === 0) return true;
  for (const mod of allowedModules) {
    const prefixes = MODULE_PATH_PREFIXES[mod];
    if (!prefixes) continue;
    for (const prefix of prefixes) {
      if (prefix === '/admin') {
        if (pathname === '/admin') return true;
      } else if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
        return true;
      }
    }
  }
  return false;
}

export function AdminShell({
  children,
  isSandbox,
  showCommercial = false,
  userRole = '',
  allowedModules = null,
}: AdminShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  if (pathname?.endsWith('/preview')) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1f1914] flex flex-col font-sans antialiased">
      {/* Alerta Permanente: Modo Sandbox Ativo */}
      {isSandbox && (
        <div className="bg-amber-400 text-stone-950 font-medium px-4 py-2 text-xs md:text-sm text-center flex items-center justify-center gap-2 border-b border-amber-500 shadow-xs sticky top-0 z-50">
          <span className="w-2 h-2 rounded-full bg-amber-900 animate-ping inline-block" />
          <span>
            🧪 <strong>AMBIENTE FINANCEIRO: SANDBOX</strong> — Cobranças deste ambiente não devem ser tratadas como operação real.
          </span>
          <Link
            href="/admin/configuracoes/integracoes/asaas"
            className="ml-2 text-xs font-bold underline hover:text-stone-800 transition-colors"
          >
            Configurações Asaas
          </Link>
        </div>
      )}

      {/* Header Administrativo Conexão Maçônica */}
      <AdminHeader onMobileMenuToggle={() => setMobileOpen((prev) => !prev)} />

      <div className="flex-1 flex w-full max-w-[1400px] mx-auto">
        {/* Sidebar Administrativa */}
        <AdminSidebar
          isMobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
          userRole={userRole}
          showCommercial={showCommercial}
          allowedModules={allowedModules}
        />

        {/* Conteúdo Principal da Rota Administrativa */}
        <main className="flex-1 p-4 md:p-6 lg:p-8 overflow-x-hidden min-w-0">
          {isPathAllowedForModules(pathname, allowedModules) ? (
            children
          ) : (
            <div className="mx-auto max-w-lg rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm">
              <h2 className="text-lg font-bold text-[#5B1422]">Acesso restrito a este módulo</h2>
              <p className="mt-2 text-sm text-stone-600">
                Seu perfil possui permissão apenas para os módulos liberados no menu lateral.
              </p>
              {allowedModules && allowedModules[0] && MODULE_PATH_PREFIXES[allowedModules[0]]?.[0] && (
                <Link
                  href={MODULE_PATH_PREFIXES[allowedModules[0]]![0]!}
                  className="mt-5 inline-flex items-center rounded-xl bg-[#5B1422] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#470E1A]"
                >
                  Ir para o módulo liberado
                </Link>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Footer Administrativo Discreto */}
      <footer className="bg-[#2b060d] text-amber-100/70 border-t border-[#C9A227]/30 py-3 px-6 text-center text-xs">
        <p>© Conexão Maçônica — Ambiente Administrativo · Central de Gestão Operacional</p>
      </footer>
    </div>
  );
}
