import React from 'react';
import type { Metadata } from 'next';
import { AdminShell } from '@/components/admin/AdminShell';
import { getAsaasDynamicConfig } from '@/lib/payment/asaas-config-service';
import { isCommercialModuleEnvEnabled } from '@/lib/commercial/feature-flag';
import { createServerSideClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Painel Administrativo · Conexão Maçônica',
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let isSandbox = false;
  try {
    const config = await getAsaasDynamicConfig();
    isSandbox = config.environment === 'sandbox';
  } catch (_err) {
    isSandbox = false;
  }

  let allowedModules: string[] | null = null;
  try {
    const supabase = await createServerSideClient();
    const { data } = await supabase.auth.getUser();
    const metaModules = data?.user?.user_metadata?.allowed_modules;
    const userRole = String(data?.user?.app_metadata?.role || data?.user?.user_metadata?.role || '').toLowerCase();
    if (
      Array.isArray(metaModules) &&
      metaModules.length > 0 &&
      !['master', 'superadmin', 'platform_admin'].includes(userRole)
    ) {
      allowedModules = metaModules.map(String);
    }
  } catch {
    allowedModules = null;
  }

  return (
    <AdminShell
      isSandbox={isSandbox}
      showCommercial={isCommercialModuleEnvEnabled()}
      allowedModules={allowedModules}
    >
      {children}
    </AdminShell>
  );
}
