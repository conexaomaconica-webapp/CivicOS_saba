'use server';

import { createHash } from 'node:crypto';
import { getAccountAdminClient } from '@/lib/auth/account-temp-password-admin';
import { createServerSideClient } from '@/lib/supabase/server';
import { resolveRequestTenantId } from '@/lib/tenant/tenant-resolver';

export interface RecordPasso2LgpdResult {
  success: boolean;
  error?: string;
}

/**
 * Registra o consentimento LGPD de vínculo maçônico e aceite da Política de Privacidade no Passo 2.
 * Tenta as RPCs padrão e, se o JWT ainda não trouxer `tenant_id` (ex.: conta recém-criada no Passo 1),
 * resolve o tenant canônico no servidor e persiste os mesmos registros via service role.
 */
export async function recordPasso2LgpdConsentAction(): Promise<RecordPasso2LgpdResult> {
  const supabase = await createServerSideClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: 'Sessão inválida. Entre novamente.' };
  }

  const { error: consentError } = await supabase.rpc('grant_sensitive_consent', {
    p_purpose: 'masonic_affiliation_publication',
    p_version: '1.0',
  });

  if (!consentError) {
    const { error: acceptanceError } = await supabase.rpc('accept_legal_doc', {
      p_code: 'privacy_policy',
      p_version: '1.0',
    });
    if (!acceptanceError) {
      return { success: true };
    }
    if (!String(acceptanceError.message || '').toLowerCase().includes('tenant')) {
      return {
        success: false,
        error: `Não foi possível registrar o aceite da Política de Privacidade: ${acceptanceError.message}.`,
      };
    }
  } else if (!String(consentError.message || '').toLowerCase().includes('tenant')) {
    return {
      success: false,
      error: `Não foi possível registrar o consentimento LGPD: ${consentError.message}. Nenhum dado foi salvo.`,
    };
  }

  const tenantId = await resolveRequestTenantId(supabase).catch(() => null);
  if (!tenantId) {
    return {
      success: false,
      error: 'Tenant não resolvido no servidor. Recarregue a página e tente novamente.',
    };
  }

  const admin = getAccountAdminClient();
  if (!admin) {
    return {
      success: false,
      error: 'Configuração segura do servidor indisponível para registrar o consentimento LGPD.',
    };
  }

  try {
    const { data: doc, error: docErr } = await (admin as any)
      .from('legal_documents')
      .select('id')
      .eq('code', 'privacy_policy')
      .limit(1)
      .maybeSingle();

    if (docErr || !doc?.id) {
      return {
        success: false,
        error: 'Documento Política de Privacidade não encontrado para registro LGPD.',
      };
    }

    const { data: versionRow, error: verErr } = await (admin as any)
      .from('legal_document_versions')
      .select('id, content_hash')
      .eq('document_id', doc.id)
      .eq('version', '1.0')
      .limit(1)
      .maybeSingle();

    if (verErr || !versionRow?.id) {
      return {
        success: false,
        error: 'Versão 1.0 da Política de Privacidade não encontrada.',
      };
    }

    const { error: insConsentErr } = await (admin as any)
      .from('consent_records')
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        purpose: 'masonic_affiliation_publication',
        granted: true,
        document_version_id: versionRow.id,
      });

    if (insConsentErr) {
      return {
        success: false,
        error: `Não foi possível registrar o consentimento LGPD: ${insConsentErr.message}.`,
      };
    }

    const sessionEvidenceId = createHash('sha256')
      .update(`privacy_policy1.0${user.id}${new Date().toISOString()}`)
      .digest('hex');

    await (admin as any)
      .from('acceptance_records')
      .insert({
        tenant_id: tenantId,
        user_id: user.id,
        document_version_id: versionRow.id,
        session_evidence_id: sessionEvidenceId,
        evidence_metadata: { source: 'passo_2_server_fallback' },
        content_hash: versionRow.content_hash || sessionEvidenceId,
      });

    try {
      const currentAppMeta = (user.app_metadata ?? {}) as Record<string, unknown>;
      if (currentAppMeta.tenant_id !== tenantId) {
        await admin.auth.admin.updateUserById(user.id, {
          app_metadata: { ...currentAppMeta, tenant_id: tenantId },
        });
      }
    } catch {
      // Não bloqueia se a atualização de metadados falhar
    }

    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Erro ao registrar consentimento LGPD.',
    };
  }
}

