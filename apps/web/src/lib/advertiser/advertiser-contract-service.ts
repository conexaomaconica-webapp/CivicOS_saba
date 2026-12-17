'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerSideClient } from '@/lib/supabase/server';
import { findAdvertiserBusiness } from '@/lib/advertiser/advertiser-access';
import { createServiceRoleClient } from '@/lib/supabase/service-role';
import { headers } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { anonymizeIpForAudit } from '@/lib/contracts/contract-constants';
import { COMMERCIAL_STATUS } from '@/lib/commercial-onboarding-status';
import { ensurePostSignatureCheckoutAction } from '@/lib/advertiser/advertiser-portal-checkout';
import type { AppDatabase } from '@/types/database-extensions';

type ContractStatus = 'draft' | 'awaiting_signature' | 'signed' | 'voided' | 'superseded';

type ContractServiceExtraTables = {
  businesses: {
    Row: AppDatabase['public']['Tables']['businesses']['Row'] & {
      commercial_status?: string | null;
    };
    Insert: AppDatabase['public']['Tables']['businesses']['Insert'] & {
      commercial_status?: string | null;
    };
    Update: AppDatabase['public']['Tables']['businesses']['Update'] & {
      commercial_status?: string | null;
    };
    Relationships: AppDatabase['public']['Tables']['businesses']['Relationships'];
  };
  contracts: {
    Row: {
      id: string;
      business_id: string;
      tenant_id: string | null;
      status: ContractStatus;
      version_id: string;
      created_at: string;
      updated_at?: string | null;
    };
    Insert: Record<string, unknown>;
    Update: {
      status?: ContractStatus;
      updated_at?: string;
    };
    Relationships: [];
  };
  contract_acceptances: {
    Row: {
      id: string;
      contract_id: string;
      snapshot_id: string;
      business_id: string;
      tenant_id: string;
      user_id: string;
      accepted_at: string;
      ip_address: string | null;
      user_agent: string | null;
    };
    Insert: {
      contract_id: string;
      snapshot_id: string;
      business_id: string;
      tenant_id: string;
      user_id: string;
      accepted_at: string;
      ip_address: string;
      user_agent: string;
    };
    Update: Record<string, unknown>;
    Relationships: [];
  };
  contract_snapshots: {
    Row: {
      id: string;
      contract_id: string;
      rendered_text: string;
      sha256_hash: string;
      created_at: string;
      signature_image_data: string | null;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [];
  };
  contract_versions: {
    Row: {
      id: string;
      version: string;
    };
    Insert: Record<string, unknown>;
    Update: Record<string, unknown>;
    Relationships: [];
  };
  advertiser_notifications: {
    Row: {
      id: string;
      tenant_id: string;
      business_id: string;
      type: string;
      title: string;
      message: string;
      is_read: boolean;
    };
    Insert: {
      tenant_id: string;
      business_id: string;
      type: string;
      title: string;
      message: string;
      is_read: boolean;
    };
    Update: Record<string, unknown>;
    Relationships: [];
  };
};

type ContractServiceDatabase = Omit<AppDatabase, 'public'> & {
  public: Omit<AppDatabase['public'], 'Tables'> & {
    Tables: Omit<AppDatabase['public']['Tables'], keyof ContractServiceExtraTables> & ContractServiceExtraTables;
  };
};

export interface AdvertiserContractDTO {
  business: { id: string; name: string; legal_name: string | null; document: string | null } | null;
  contract: {
    id: string;
    snapshot_id: string;
    status: ContractStatus;
    signed: boolean;
    version: string;
    sha256_hash: string;
    signed_at: string | null;
    rendered_text: string;
    signer_name: string;
    signature_image_data: string | null;
  } | null;
}

/**
 * Contrato da empresa do usuário logado, com o mesmo conteúdo da aba Contrato do Prontuário 360: texto integral do termo,
 * assinatura eletrônica, data do aceite e hash de integridade. A empresa é confirmada pelo usuário logado antes de ler;
 * a leitura usa a chave de serviço porque as tabelas de contrato não têm política de leitura para o anunciante.
 */
export async function getAdvertiserContractAction(): Promise<AdvertiserContractDTO> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes?.user) return { business: null, contract: null };

    const business = await findAdvertiserBusiness(supabase, userRes.user.id);
    if (!business) return { business: null, contract: null };

    const summary = {
      id: business.id,
      name: business.name,
      legal_name: business.legal_name ?? null,
      document: business.cnpj_cpf || business.cnpj || null,
    };

    const reader = (createServiceRoleClient() ?? supabase) as unknown as SupabaseClient<ContractServiceDatabase>;

    const { data: contractRows } = await reader
      .from('contracts')
      .select('id, status, version_id, created_at')
      .eq('business_id', business.id)
      .order('created_at', { ascending: false })
      .limit(20);

    const contracts = (contractRows || []).filter((row) => !['voided', 'superseded'].includes(row.status));
    if (contracts.length === 0) return { business: summary, contract: null };

    const { data: acceptance } = await reader
      .from('contract_acceptances')
      .select('id, contract_id, snapshot_id, accepted_at')
      .in('contract_id', contracts.map((row) => row.id))
      .order('accepted_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const contractRow = acceptance
      ? contracts.find((row) => row.id === acceptance.contract_id)
      : contracts.find((row) => row.status === 'signed') || contracts[0];
    if (!contractRow) return { business: summary, contract: null };

    let snapshotQuery = reader
      .from('contract_snapshots')
      .select('id, rendered_text, sha256_hash, created_at, signature_image_data')
      .eq('contract_id', contractRow.id);
    snapshotQuery = acceptance?.snapshot_id
      ? snapshotQuery.eq('id', acceptance.snapshot_id)
      : snapshotQuery.order('created_at', { ascending: false }).limit(1);
    const { data: snapshot } = await snapshotQuery.maybeSingle();
    if (!snapshot?.rendered_text) return { business: summary, contract: null };

    const { data: version } = await reader.from('contract_versions').select('version').eq('id', contractRow.version_id).maybeSingle();

    return {
      business: summary,
      contract: {
        id: contractRow.id,
        snapshot_id: snapshot.id,
        status: acceptance ? 'signed' : contractRow.status,
        signed: Boolean(acceptance),
        version: version?.version || 'sem versão',
        sha256_hash: snapshot.sha256_hash,
        signed_at: acceptance?.accepted_at ?? null,
        rendered_text: snapshot.rendered_text,
        signer_name: acceptance ? summary.legal_name || summary.name : '',
        signature_image_data: snapshot.signature_image_data ?? null,
      },
    };
  } catch (err) {
    console.error('[getAdvertiserContractAction]', err);
    return { business: null, contract: null };
  }
}

export async function signAdvertiserContractFromPortalAction(contractId: string): Promise<{
  success: boolean;
  alreadySigned?: boolean;
  signedAt?: string;
  message: string;
}> {
  try {
    const supabase = await createServerSideClient();
    const { data: userRes } = await supabase.auth.getUser();
    if (!userRes?.user) {
      return { success: false, message: 'Sessão expirada. Faça login novamente.' };
    }

    const business = await findAdvertiserBusiness(supabase, userRes.user.id);
    if (!business?.id) {
      return { success: false, message: 'Empresa do anunciante não localizada.' };
    }

    const db = (createServiceRoleClient() ?? supabase) as unknown as SupabaseClient<ContractServiceDatabase>;

    // 1. Verificar vínculo maçônico aprovado antes de permitir assinatura
    const { data: masonic } = await db
      .from('business_masonic_links')
      .select('status')
      .eq('business_id', business.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const allowedForSignatureStatuses: readonly string[] = [
      COMMERCIAL_STATUS.VINCULO_VERIFICADO,
      COMMERCIAL_STATUS.DADOS_COMERCIAIS_CONFERIDOS,
      COMMERCIAL_STATUS.CONTRATO_GERADO,
      COMMERCIAL_STATUS.CONTRATO_ENVIADO,
      COMMERCIAL_STATUS.CONTRATO_ASSINADO,
      COMMERCIAL_STATUS.AGUARDANDO_PAGAMENTO,
    ];

    const masonicOk =
      masonic?.status === 'verified' ||
      business.masonic_validation_status === 'verified' ||
      Boolean(business.commercial_status && allowedForSignatureStatuses.includes(business.commercial_status));

    if (!masonicOk) {
      return {
        success: false,
        message: 'O vínculo maçônico ainda precisa ser aprovado pela administração antes da assinatura.',
      };
    }

    // 2. Localizar o contrato pertencente à empresa e ao mesmo tenant
    const { data: contractRow } = await db
      .from('contracts')
      .select('id, business_id, tenant_id, status')
      .eq('id', contractId)
      .eq('business_id', business.id)
      .maybeSingle();

    if (!contractRow || (contractRow.tenant_id && contractRow.tenant_id !== business.tenant_id)) {
      return { success: false, message: 'Contrato não localizado ou não pertence a esta empresa.' };
    }

    // 3. Idempotência: se já assinado, retorna sucesso sem duplicar
    const { data: existingAcceptance } = await db
      .from('contract_acceptances')
      .select('id, accepted_at')
      .eq('contract_id', contractId)
      .order('accepted_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingAcceptance || contractRow.status === 'signed') {
      return {
        success: true,
        alreadySigned: true,
        signedAt: existingAcceptance?.accepted_at || new Date().toISOString(),
        message: 'Contrato já assinado anteriormente. O checkout está liberado.',
      };
    }

    if (!['draft', 'awaiting_signature'].includes(contractRow.status)) {
      return {
        success: false,
        message: 'Este contrato não está mais disponível para assinatura.',
      };
    }

    const { data: snapshot } = await db
      .from('contract_snapshots')
      .select('id')
      .eq('contract_id', contractId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!snapshot?.id) {
      return { success: false, message: 'Minuta do contrato não encontrada.' };
    }

    let ipRaw = '127.0.0.1';
    let userAgent = 'Portal do Anunciante';
    try {
      const reqHeaders = await headers();
      ipRaw = reqHeaders.get('x-forwarded-for') || reqHeaders.get('x-real-ip') || '127.0.0.1';
      userAgent = reqHeaders.get('user-agent') || 'Portal do Anunciante';
    } catch {
      // ambiente de teste
    }

    const nowIso = new Date().toISOString();
    const { error: accErr } = await db.from('contract_acceptances').insert({
      contract_id: contractId,
      snapshot_id: snapshot.id,
      business_id: business.id,
      tenant_id: business.tenant_id,
      user_id: userRes.user.id,
      accepted_at: nowIso,
      ip_address: anonymizeIpForAudit(ipRaw),
      user_agent: userAgent.slice(0, 300),
    });

    if (accErr) {
      return { success: false, message: 'Não foi possível registrar o aceite do contrato.' };
    }

    await db
      .from('contracts')
      .update({ status: 'signed', updated_at: nowIso })
      .eq('id', contractId);

    const advanceToPaymentStatuses: readonly string[] = [
      COMMERCIAL_STATUS.VINCULO_VERIFICADO,
      COMMERCIAL_STATUS.DADOS_COMERCIAIS_CONFERIDOS,
      COMMERCIAL_STATUS.CONTRATO_GERADO,
      COMMERCIAL_STATUS.CONTRATO_ENVIADO,
      COMMERCIAL_STATUS.CONTRATO_ASSINADO,
    ];

    if (business.commercial_status && advanceToPaymentStatuses.includes(business.commercial_status)) {
      await db
        .from('businesses')
        .update({ commercial_status: COMMERCIAL_STATUS.AGUARDANDO_PAGAMENTO, updated_at: nowIso })
        .eq('id', business.id);
    }

    // Notificação idempotente no histórico do anunciante
    try {
      await db.from('advertiser_notifications').insert({
        tenant_id: business.tenant_id,
        business_id: business.id,
        type: 'contract_signed',
        title: 'Contrato assinado com sucesso',
        message: 'Seu contrato digital foi confirmado. O pagamento já está liberado no Portal do Anunciante.',
        is_read: false,
      });
    } catch {
      // não bloqueia assinatura se tabela de notificações estiver indisponível
    }

    // PORTAL-9: Geração/reutilização automática de cobrança após assinatura
    await ensurePostSignatureCheckoutAction({
      businessId: business.id,
      tenantId: business.tenant_id,
      contractId,
      preferredMethod: business.preferred_payment_method ?? null,
    });

    try {
      revalidatePath('/anunciante');
      revalidatePath('/anunciante/contrato');
      revalidatePath('/anunciante/pagamentos');
    } catch {
      // ignorado fora de request HTTP
    }

    return {
      success: true,
      signedAt: nowIso,
      message: 'Contrato assinado eletronicamente com sucesso! O pagamento já está liberado.',
    };
  } catch (err) {
    console.error('[signAdvertiserContractFromPortalAction]', err);
    return {
      success: false,
      message: err instanceof Error ? err.message : 'Erro ao assinar contrato pelo portal.',
    };
  }
}
