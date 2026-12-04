import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

export type ExpansionInterestType = 'manager' | 'presentation' | 'advertiser' | 'partnership' | 'info';
export type ExpansionPipelineStage =
  | 'new'
  | 'screening'
  | 'qualified'
  | 'contacted'
  | 'approved'
  | 'archived';

export interface ExpansionLeadInput {
  regionSlug?: string;
  interestType: ExpansionInterestType;
  fullName: string;
  whatsapp: string;
  email: string;
  state: string;
  city: string;
  lodgeName?: string;
  potency?: string;
  targetRegion?: string;
  commercialExperience?: string;
  leadershipExperience?: string;
  motivation?: string;
  roleInLodge?: string;
  presentationFormat?: 'presencial' | 'online';
  companyName?: string;
  segment?: string;
  notes?: string;
  consentAccepted: boolean;
  consentVersion?: string;
  idempotencyKey?: string;
  sourceLodgeCode?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  websiteHp?: string; // Honeypot anti-bot
}

export interface ExpansionLeadValidationResult {
  ok: boolean;
  errors: Record<string, string>;
  sanitized?: {
    regionSlug: string;
    interestType: ExpansionInterestType;
    fullName: string;
    whatsapp: string;
    email: string;
    state: string;
    city: string;
    lodgeName: string | null;
    potency: string | null;
    targetRegion: string | null;
    commercialExperience: string | null;
    leadershipExperience: string | null;
    motivation: string | null;
    roleInLodge: string | null;
    presentationFormat: 'presencial' | 'online' | null;
    companyName: string | null;
    segment: string | null;
    notes: string | null;
    consentAccepted: true;
    consentVersion: string;
    idempotencyKey: string;
    sourceLodgeCode: string | null;
    utmSource: string | null;
    utmMedium: string | null;
    utmCampaign: string | null;
  };
}

const VALID_INTERESTS: ExpansionInterestType[] = [
  'manager',
  'presentation',
  'advertiser',
  'partnership',
  'info',
];
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 5;
const rateLimitStore = new Map<string, number[]>();

export function clearExpansionRateLimitStore(): void {
  rateLimitStore.clear();
}

export function hashClientIp(ip: string | null | undefined): string {
  const normalized = (ip || 'unknown').trim() || 'unknown';
  return crypto.createHash('sha256').update(`expansao:${normalized}`).digest('hex');
}

export function checkExpansionRateLimit(ipHash: string, now = Date.now()): boolean {
  const recent = (rateLimitStore.get(ipHash) || []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS,
  );
  if (recent.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    rateLimitStore.set(ipHash, recent);
    return false;
  }
  recent.push(now);
  rateLimitStore.set(ipHash, recent);
  return true;
}

function cleanStr(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function cleanOptional(val: unknown, maxLen = 500): string | null {
  const s = cleanStr(val, maxLen);
  return s.length > 0 ? s : null;
}

export function validateExpansionLeadInput(raw: unknown): ExpansionLeadValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, errors: { _form: 'Dados inválidos.' } };
  }

  const input = raw as Record<string, unknown>;
  if (cleanStr(input.websiteHp, 100).length > 0) {
    return { ok: false, errors: { _bot: 'Submissão rejeitada.' } };
  }

  const errors: Record<string, string> = {};
  const interestType = cleanStr(input.interestType, 32) as ExpansionInterestType;
  if (!VALID_INTERESTS.includes(interestType)) {
    errors.interestType = 'Tipo de interesse inválido.';
  }

  const fullName = cleanStr(input.fullName, 160);
  if (fullName.length < 3) {
    errors.fullName = 'Informe seu nome completo.';
  }

  const whatsappDigits = cleanStr(input.whatsapp, 30).replace(/\D/g, '');
  if (whatsappDigits.length < 10 || whatsappDigits.length > 11) {
    errors.whatsapp = 'Informe um WhatsApp válido com DDD (10 ou 11 dígitos).';
  }

  const email = cleanStr(input.email, 180).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.email = 'Informe um e-mail válido.';
  }

  const state = cleanStr(input.state, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(state)) {
    errors.state = 'Informe a UF com 2 letras.';
  }

  const city = cleanStr(input.city, 120);
  if (city.length < 2) {
    errors.city = 'Informe a cidade.';
  }

  const targetRegion = cleanOptional(input.targetRegion, 160);
  const motivation = cleanOptional(input.motivation, 1500);
  const lodgeName = cleanOptional(input.lodgeName, 180);
  const companyName = cleanOptional(input.companyName, 180);
  const segment = cleanOptional(input.segment, 120);

  if (interestType === 'manager') {
    if (!targetRegion) errors.targetRegion = 'Informe a cidade ou região pretendida.';
    if (!motivation) errors.motivation = 'Conte brevemente sua motivação ou apresentação.';
  }

  if (interestType === 'presentation' && !lodgeName) {
    errors.lodgeName = 'Informe o nome da Loja.';
  }

  if (interestType === 'advertiser') {
    if (!companyName) errors.companyName = 'Informe o nome da empresa.';
    if (!segment) errors.segment = 'Informe o segmento de atuação.';
  }

  if (input.consentAccepted !== true) {
    errors.consent = 'É necessário autorizar o contato para prosseguir.';
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const rawFormat = cleanStr(input.presentationFormat, 20);
  const presentationFormat =
    rawFormat === 'presencial' || rawFormat === 'online' ? rawFormat : null;

  const providedIdempotency = cleanStr(input.idempotencyKey, 120);
  const fallbackFingerprint = crypto
    .createHash('sha256')
    .update(`${interestType}|${email}|${whatsappDigits}|${city.toLowerCase()}`)
    .digest('hex')
    .slice(0, 32);

  return {
    ok: true,
    errors: {},
    sanitized: {
      regionSlug: cleanStr(input.regionSlug, 80) || 'expansao-bahia',
      interestType,
      fullName,
      whatsapp: whatsappDigits,
      email,
      state,
      city,
      lodgeName,
      potency: cleanOptional(input.potency, 120),
      targetRegion,
      commercialExperience: cleanOptional(input.commercialExperience, 1000),
      leadershipExperience: cleanOptional(input.leadershipExperience, 1000),
      motivation,
      roleInLodge: cleanOptional(input.roleInLodge, 120),
      presentationFormat,
      companyName,
      segment,
      notes: cleanOptional(input.notes, 1500),
      consentAccepted: true,
      consentVersion: cleanStr(input.consentVersion, 40) || 'lgpd-expansao-v1',
      idempotencyKey: providedIdempotency || fallbackFingerprint,
      sourceLodgeCode: cleanOptional(input.sourceLodgeCode, 80),
      utmSource: cleanOptional(input.utmSource, 80),
      utmMedium: cleanOptional(input.utmMedium, 80),
      utmCampaign: cleanOptional(input.utmCampaign, 80),
    },
  };
}

export interface SubmitExpansionLeadResult {
  ok: boolean;
  statusCode: number;
  mode: 'persisted' | 'preview' | 'idempotent_replay' | 'rejected';
  idempotencyKey?: string;
  leadId?: string;
  errors?: Record<string, string>;
  message: string;
}

/**
 * Persiste lead de expansão vinculado estritamente ao `tenantId` resolvido pelo servidor.
 * Nunca aceita `tenant_id` enviado pelo cliente.
 */
export async function submitExpansionLead(params: {
  rawInput: unknown;
  resolvedTenantId: string | null;
  clientIp?: string | null;
  serviceClient: SupabaseClient | null;
  persistenceEnabled: boolean;
}): Promise<SubmitExpansionLeadResult> {
  const validation = validateExpansionLeadInput(params.rawInput);
  if (!validation.ok || !validation.sanitized) {
    return {
      ok: false,
      statusCode: 400,
      mode: 'rejected',
      errors: validation.errors,
      message: 'Revise os campos destacados antes de enviar.',
    };
  }

  const ipHash = hashClientIp(params.clientIp);
  if (!checkExpansionRateLimit(ipHash)) {
    return {
      ok: false,
      statusCode: 429,
      mode: 'rejected',
      message: 'Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.',
    };
  }

  const data = validation.sanitized;

  if (!params.persistenceEnabled || !params.serviceClient || !params.resolvedTenantId) {
    return {
      ok: true,
      statusCode: 200,
      mode: 'preview',
      idempotencyKey: data.idempotencyKey,
      message:
        'Validação concluída em modo local/homologação (sem persistência em banco remoto nesta etapa).',
    };
  }

  // Idempotência: evita duplicidade em cliques repetidos ou retentativas
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = params.serviceClient as any;
  const { data: existing } = await db
    .from('expansion_leads')
    .select('id')
    .eq('tenant_id', params.resolvedTenantId)
    .eq('idempotency_key', data.idempotencyKey)
    .maybeSingle();

  if (existing?.id) {
    return {
      ok: true,
      statusCode: 200,
      mode: 'idempotent_replay',
      idempotencyKey: data.idempotencyKey,
      leadId: String(existing.id),
      message:
        'Obrigado pelo seu interesse! Recebemos suas informações. Nossa equipe entrará em contato para conhecer melhor seu perfil e apresentar os próximos passos.',
    };
  }

  const { data: inserted, error: insertError } = await db
    .from('expansion_leads')
    .insert({
      tenant_id: params.resolvedTenantId,
      region_slug: data.regionSlug,
      interest_type: data.interestType,
      full_name: data.fullName,
      whatsapp: data.whatsapp,
      email: data.email,
      state: data.state,
      city: data.city,
      lodge_name: data.lodgeName,
      potency: data.potency,
      target_region: data.targetRegion,
      commercial_experience: data.commercialExperience,
      leadership_experience: data.leadershipExperience,
      motivation: data.motivation,
      role_in_lodge: data.roleInLodge,
      presentation_format: data.presentationFormat,
      company_name: data.companyName,
      segment: data.segment,
      notes: data.notes,
      consent_accepted: true,
      consent_version: data.consentVersion,
      idempotency_key: data.idempotencyKey,
      source_lodge_code: data.sourceLodgeCode,
      utm_source: data.utmSource,
      utm_medium: data.utmMedium,
      utm_campaign: data.utmCampaign,
      ip_hash: ipHash,
    })
    .select('id')
    .single();

  if (insertError || !inserted?.id) {
    return {
      ok: false,
      statusCode: 500,
      mode: 'rejected',
      message: 'Não foi possível registrar seu interesse no momento. Tente novamente em instantes.',
    };
  }

  await db.from('expansion_lead_events').insert({
    tenant_id: params.resolvedTenantId,
    lead_id: inserted.id,
    event_type: 'created',
    new_stage: 'new',
    metadata: {
      interest_type: data.interestType,
      source_lodge_code: data.sourceLodgeCode,
    },
  });

  return {
    ok: true,
    statusCode: 201,
    mode: 'persisted',
    idempotencyKey: data.idempotencyKey,
    leadId: String(inserted.id),
    message:
      'Obrigado pelo seu interesse! Recebemos suas informações. Nossa equipe entrará em contato para conhecer melhor seu perfil e apresentar os próximos passos.',
  };
}
