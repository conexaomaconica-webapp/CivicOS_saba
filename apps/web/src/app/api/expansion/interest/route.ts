import { NextRequest, NextResponse } from 'next/server';
import { createServerSideClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { getRequestHost, resolveStrictDomainTenantId } from '@/lib/tenant/tenant-policy';
import { isExpansionLandingEnabled } from '@/lib/expansion/expansion-config';
import { submitExpansionLead } from '@/lib/expansion/expansion-leads-service';

export async function POST(req: NextRequest) {
  if (!isExpansionLandingEnabled()) {
    return NextResponse.json({ ok: false, message: 'Página indisponível.' }, { status: 404 });
  }

  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: 'JSON inválido.' }, { status: 400 });
  }

  let resolvedTenantId: string | null = null;
  try {
    const supabase = await createServerSideClient();
    const host = await getRequestHost();
    resolvedTenantId = await resolveStrictDomainTenantId(supabase, host);
  } catch {
    resolvedTenantId = null;
  }

  const clientIp =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    null;

  const persistenceEnabled =
    process.env.EXPANSION_FORM_PERSISTENCE_ENABLED === 'true' &&
    process.env.VERCEL_ENV !== 'production';

  const result = await submitExpansionLead({
    rawInput: body,
    resolvedTenantId,
    clientIp,
    serviceClient: createServiceRoleClient(),
    persistenceEnabled,
  });

  return NextResponse.json(result, { status: result.statusCode });
}

