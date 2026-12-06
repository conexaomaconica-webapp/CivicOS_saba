import { NextResponse } from 'next/server';
import { assertPlatformAdminAccess } from '@/lib/admin/admin-auth-helper';
import { isAdvertiserSmartImportEnabled } from '@/lib/import/smart-import-config';
import { buildAdvertiserImportTemplateZip } from '@/lib/import/zip-template';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!isAdvertiserSmartImportEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  try {
    await assertPlatformAdminAccess();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'UNAUTHORIZED';
    const status = message.startsWith('FORBIDDEN:') ? 403 : 401;
    return NextResponse.json({ error: message }, { status });
  }

  const zipBytes = buildAdvertiserImportTemplateZip();
  return new NextResponse(Buffer.from(zipBytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': 'attachment; filename="modelo-importacao-anunciante.zip"',
      'Cache-Control': 'no-store',
    },
  });
}

