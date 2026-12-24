-- ============================================================================
-- Migration 278: Bolão Conexão entre Irmãos — Mega da Virada
-- ============================================================================
-- Cria estrutura completa de campanha, solicitações de participação, auditoria,
-- proteção de preço após a 1ª solicitação, unicidade de transação bancária,
-- RLS estrito e bucket privado para comprovantes.
-- ============================================================================

-- 1. Campanhas do Bolão
CREATE TABLE IF NOT EXISTS public.bolao_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  slug TEXT NOT NULL DEFAULT 'bolao-da-virada',
  name TEXT NOT NULL DEFAULT 'Bolão Conexão entre Irmãos',
  subtitle TEXT NOT NULL DEFAULT 'Mega da Virada',
  description TEXT NOT NULL DEFAULT 'Um convite aos irmãos para participar de um bolão organizado com a lotérica parceira da Conexão Maçônica. Escolha a quantidade de cotas, realize o pagamento diretamente à lotérica e acompanhe a confirmação da sua participação.',
  quota_price_cents INTEGER NOT NULL DEFAULT 5000 CHECK (quota_price_cents > 0),
  price_confirmed BOOLEAN NOT NULL DEFAULT false,
  closing_at TIMESTAMPTZ,
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  lottery_name TEXT,
  lottery_operator_name TEXT,
  lottery_document TEXT,
  lottery_city TEXT,
  pix_key TEXT,
  pix_beneficiary_name TEXT,
  pix_bank_name TEXT,
  support_contact TEXT,
  whatsapp_group_link TEXT,
  rules_assembly_and_registration TEXT,
  rules_quota_equivalence TEXT,
  rules_unused_balance TEXT,
  rules_late_payments TEXT,
  rules_campaign_cancellation TEXT,
  rules_receipt_delivery TEXT,
  rules_original_custody TEXT,
  privacy_notice TEXT,
  data_retention_days INTEGER NOT NULL DEFAULT 180 CHECK (data_retention_days > 0),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_bolao_campaigns_tenant_slug UNIQUE (tenant_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_bolao_campaigns_tenant_status
  ON public.bolao_campaigns (tenant_id, status);

-- 2. Solicitações de Participação (dados privados — nunca expor listagem pública)
CREATE TABLE IF NOT EXISTS public.bolao_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.bolao_campaigns(id) ON DELETE CASCADE,
  reference_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT,
  access_token_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  cpf_digits TEXT NOT NULL CHECK (char_length(cpf_digits) = 11),
  email TEXT NOT NULL,
  whatsapp_digits TEXT NOT NULL,
  quota_quantity INTEGER NOT NULL CHECK (quota_quantity >= 1),
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents > 0),
  expected_total_cents INTEGER NOT NULL CHECK (expected_total_cents = quota_quantity * unit_price_cents),
  received_amount_cents INTEGER CHECK (received_amount_cents IS NULL OR received_amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'awaiting_payment' CHECK (
    status IN (
      'awaiting_payment',
      'under_review',
      'payment_confirmed',
      'receipts_available',
      'divergent_payment',
      'cancelled',
      'refund_pending',
      'refunded'
    )
  ),
  is_adult_confirmed BOOLEAN NOT NULL DEFAULT false CHECK (is_adult_confirmed = true),
  rules_accepted BOOLEAN NOT NULL DEFAULT false CHECK (rules_accepted = true),
  privacy_acknowledged BOOLEAN NOT NULL DEFAULT false CHECK (privacy_acknowledged = true),
  whatsapp_invite_opt_in BOOLEAN NOT NULL DEFAULT false,
  whatsapp_invite_sent_at TIMESTAMPTZ,
  whatsapp_invite_sent_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  payer_name TEXT,
  receipt_storage_path TEXT,
  receipt_mime_type TEXT,
  receipt_size_bytes INTEGER CHECK (receipt_size_bytes IS NULL OR receipt_size_bytes > 0),
  receipt_uploaded_at TIMESTAMPTZ,
  payment_credit_at TIMESTAMPTZ,
  bank_transaction_id TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_by_name TEXT,
  confirmed_at TIMESTAMPTZ,
  is_late_payment BOOLEAN NOT NULL DEFAULT false,
  internal_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bolao_entries_campaign_status
  ON public.bolao_entries (campaign_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bolao_entries_tenant_created
  ON public.bolao_entries (tenant_id, created_at DESC);

-- Impede que o mesmo identificador bancário de transação seja vinculado a pagamentos diferentes
CREATE UNIQUE INDEX IF NOT EXISTS uq_bolao_entries_bank_tx
  ON public.bolao_entries (tenant_id, lower(btrim(bank_transaction_id)))
  WHERE bank_transaction_id IS NOT NULL AND btrim(bank_transaction_id) <> '';

-- Impede duplicação de cadastro em reenvio/retry da mesma requisição
CREATE UNIQUE INDEX IF NOT EXISTS uq_bolao_entries_idempotency
  ON public.bolao_entries (tenant_id, campaign_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL AND btrim(idempotency_key) <> '';

-- 3. Auditoria de operações administrativas do Bolão
CREATE TABLE IF NOT EXISTS public.bolao_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.bolao_campaigns(id) ON DELETE CASCADE,
  entry_id UUID REFERENCES public.bolao_entries(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  before_value JSONB,
  after_value JSONB,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bolao_audit_logs_campaign
  ON public.bolao_audit_logs (campaign_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bolao_audit_logs_entry
  ON public.bolao_audit_logs (entry_id, created_at DESC);

-- 4. Trigger: impedir alteração simples do preço unitário após a primeira solicitação
CREATE OR REPLACE FUNCTION public.prevent_bolao_price_change_after_entries()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.quota_price_cents IS DISTINCT FROM OLD.quota_price_cents THEN
    IF EXISTS (SELECT 1 FROM public.bolao_entries e WHERE e.campaign_id = OLD.id) THEN
      RAISE EXCEPTION 'BOLAO_PRICE_LOCKED: Não é possível alterar o valor unitário da cota após a primeira solicitação.';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bolao_campaigns_price_lock ON public.bolao_campaigns;
CREATE TRIGGER trg_bolao_campaigns_price_lock
  BEFORE UPDATE ON public.bolao_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_bolao_price_change_after_entries();

-- 5. RLS estrito
ALTER TABLE public.bolao_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bolao_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bolao_audit_logs ENABLE ROW LEVEL SECURITY;

-- Administradores podem gerenciar campanhas, solicitações e auditoria
DROP POLICY IF EXISTS "Admins manage bolao_campaigns" ON public.bolao_campaigns;
CREATE POLICY "Admins manage bolao_campaigns"
  ON public.bolao_campaigns FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.roles r ON ur.role_id = r.id
      WHERE ur.user_id = auth.uid() AND r.name IN ('platform_admin', 'tenant_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.roles r ON ur.role_id = r.id
      WHERE ur.user_id = auth.uid() AND r.name IN ('platform_admin', 'tenant_admin')
    )
  );

DROP POLICY IF EXISTS "Admins manage bolao_entries" ON public.bolao_entries;
CREATE POLICY "Admins manage bolao_entries"
  ON public.bolao_entries FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.roles r ON ur.role_id = r.id
      WHERE ur.user_id = auth.uid() AND r.name IN ('platform_admin', 'tenant_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.roles r ON ur.role_id = r.id
      WHERE ur.user_id = auth.uid() AND r.name IN ('platform_admin', 'tenant_admin')
    )
  );

DROP POLICY IF EXISTS "Admins view and insert bolao_audit_logs" ON public.bolao_audit_logs;
CREATE POLICY "Admins view and insert bolao_audit_logs"
  ON public.bolao_audit_logs FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.roles r ON ur.role_id = r.id
      WHERE ur.user_id = auth.uid() AND r.name IN ('platform_admin', 'tenant_admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      JOIN public.roles r ON ur.role_id = r.id
      WHERE ur.user_id = auth.uid() AND r.name IN ('platform_admin', 'tenant_admin')
    )
  );

-- 6. Bucket privado para comprovantes de pagamento (sem acesso público)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'bolao-receipts',
  'bolao-receipts',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

-- 7. Rascunho inicial da campanha canônica com dados já confirmados
-- (mantém status = 'draft' e deixa pendentes horário, CNPJ, chave Pix, favorecido, telefone e link do grupo)
INSERT INTO public.bolao_campaigns (
  tenant_id,
  slug,
  name,
  subtitle,
  quota_price_cents,
  price_confirmed,
  timezone,
  lottery_name,
  status
)
SELECT
  t.id,
  'bolao-da-virada',
  'Bolão Conexão entre Irmãos — Mega da Virada',
  'Mega da Virada',
  5000,
  true,
  'America/Bahia',
  'Trevo Loterias',
  'draft'
FROM public.tenants t
WHERE t.id = '00000000-0000-0000-0000-000000000000'
ON CONFLICT (tenant_id, slug) DO NOTHING;

