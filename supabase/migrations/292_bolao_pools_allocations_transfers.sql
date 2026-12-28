-- ============================================================================
-- Migration 292: Bolão 1 / Bolão 2 — vagas, alocações, transferências e prazo do Pix
-- ============================================================================
-- Incremental. Não exclui nem altera valores de solicitações, pagamentos ou
-- comprovantes. Os registros existentes são vinculados ao Bolão 1 (onde foram
-- feitos). Não muda o status da campanha: nenhuma venda é retomada por aqui.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bolao_pools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.bolao_campaigns(id) ON DELETE CASCADE,
  number INTEGER NOT NULL CHECK (number >= 1),
  name TEXT NOT NULL,
  -- NULL = capacidade ainda não validada pela lotérica: o bolão não recebe vendas
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 1),
  sales_open BOOLEAN NOT NULL DEFAULT false,
  whatsapp_group_link TEXT,
  receipts_issued_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_bolao_pools_campaign_number UNIQUE (campaign_id, number)
);

ALTER TABLE public.bolao_campaigns
  ADD COLUMN IF NOT EXISTS pix_expiration_minutes INTEGER
    CHECK (pix_expiration_minutes IS NULL OR pix_expiration_minutes >= 5);

ALTER TABLE public.bolao_entries
  ADD COLUMN IF NOT EXISTS pool_id UUID REFERENCES public.bolao_pools(id),
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;

-- Distribuição atual das cotas de cada compra (a compra e o pagamento não se duplicam)
CREATE TABLE IF NOT EXISTS public.bolao_allocations (
  entry_id UUID NOT NULL REFERENCES public.bolao_entries(id) ON DELETE CASCADE,
  pool_id UUID NOT NULL REFERENCES public.bolao_pools(id),
  quotas INTEGER NOT NULL CHECK (quotas >= 1),
  PRIMARY KEY (entry_id, pool_id)
);

CREATE INDEX IF NOT EXISTS idx_bolao_allocations_pool ON public.bolao_allocations (pool_id);

CREATE TABLE IF NOT EXISTS public.bolao_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  entry_id UUID NOT NULL REFERENCES public.bolao_entries(id) ON DELETE CASCADE,
  from_pool_id UUID NOT NULL REFERENCES public.bolao_pools(id),
  to_pool_id UUID NOT NULL REFERENCES public.bolao_pools(id),
  quotas INTEGER NOT NULL CHECK (quotas >= 1),
  consent_note TEXT NOT NULL,
  reason TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT,
  request_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Acesso somente pelo servidor (service role); sem políticas para anon/authenticated
ALTER TABLE public.bolao_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bolao_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bolao_transfers ENABLE ROW LEVEL SECURITY;

-- Cotas que ocupam vaga. Aguardando pagamento sem comprovante deixa de ocupar ao expirar.
CREATE OR REPLACE FUNCTION public.bolao_pool_occupied(p_pool UUID, p_except_entry UUID DEFAULT NULL)
RETURNS INTEGER
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(SUM(a.quotas), 0)::INTEGER
  FROM public.bolao_allocations a
  JOIN public.bolao_entries e ON e.id = a.entry_id
  WHERE a.pool_id = p_pool
    AND (p_except_entry IS NULL OR e.id <> p_except_entry)
    AND (
      e.status IN ('payment_confirmed', 'receipts_available', 'under_review', 'divergent_payment')
      OR (
        e.status = 'awaiting_payment'
        AND (e.expires_at IS NULL OR e.receipt_storage_path IS NOT NULL OR e.expires_at > pg_catalog.clock_timestamp())
      )
    )
$$;

-- Escolhe o bolão da nova compra, trava a linha e valida as vagas
CREATE OR REPLACE FUNCTION public.bolao_assign_pool_on_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_pool public.bolao_pools%ROWTYPE;
  v_campaign public.bolao_campaigns%ROWTYPE;
  v_free INTEGER;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.bolao_pools p WHERE p.campaign_id = NEW.campaign_id) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_pool
  FROM public.bolao_pools p
  WHERE p.campaign_id = NEW.campaign_id
    AND (NEW.pool_id IS NULL OR p.id = NEW.pool_id)
    AND p.sales_open AND p.capacity IS NOT NULL
  ORDER BY p.number
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOLAO_POOL_UNAVAILABLE: Não há bolão recebendo novas cotas.';
  END IF;

  v_free := v_pool.capacity - public.bolao_pool_occupied(v_pool.id);
  IF NEW.quota_quantity > v_free THEN
    RAISE EXCEPTION 'BOLAO_POOL_FULL:%', GREATEST(v_free, 0);
  END IF;

  NEW.pool_id := v_pool.id;

  SELECT * INTO v_campaign FROM public.bolao_campaigns c WHERE c.id = NEW.campaign_id;
  IF v_campaign.pix_expiration_minutes IS NOT NULL THEN
    NEW.expires_at := LEAST(
      pg_catalog.clock_timestamp() + pg_catalog.make_interval(mins => v_campaign.pix_expiration_minutes),
      v_campaign.closing_at
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.bolao_create_allocation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.pool_id IS NOT NULL THEN
    INSERT INTO public.bolao_allocations (entry_id, pool_id, quotas)
    VALUES (NEW.id, NEW.pool_id, NEW.quota_quantity);
  END IF;
  RETURN NEW;
END;
$$;

-- Confirmação de pagamento nunca pode passar da capacidade
CREATE OR REPLACE FUNCTION public.bolao_check_capacity_on_confirm()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  r RECORD;
  v_confirmed INTEGER;
BEGIN
  IF NEW.status NOT IN ('payment_confirmed', 'receipts_available')
     OR OLD.status IN ('payment_confirmed', 'receipts_available') THEN
    RETURN NEW;
  END IF;

  FOR r IN
    SELECT p.id, p.name, p.capacity, a.quotas
    FROM public.bolao_allocations a
    JOIN public.bolao_pools p ON p.id = a.pool_id
    WHERE a.entry_id = NEW.id
    ORDER BY p.number
    FOR UPDATE OF p
  LOOP
    IF r.capacity IS NULL THEN
      CONTINUE;
    END IF;
    SELECT COALESCE(SUM(a.quotas), 0) INTO v_confirmed
    FROM public.bolao_allocations a
    JOIN public.bolao_entries e ON e.id = a.entry_id
    WHERE a.pool_id = r.id AND e.id <> NEW.id
      AND e.status IN ('payment_confirmed', 'receipts_available');
    IF v_confirmed + r.quotas > r.capacity THEN
      RAISE EXCEPTION 'BOLAO_CONFIRM_FULL:%', r.name;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bolao_entries_pool_assign ON public.bolao_entries;
CREATE TRIGGER trg_bolao_entries_pool_assign
  BEFORE INSERT ON public.bolao_entries
  FOR EACH ROW EXECUTE FUNCTION public.bolao_assign_pool_on_insert();

DROP TRIGGER IF EXISTS trg_bolao_entries_allocation ON public.bolao_entries;
CREATE TRIGGER trg_bolao_entries_allocation
  AFTER INSERT ON public.bolao_entries
  FOR EACH ROW EXECUTE FUNCTION public.bolao_create_allocation();

DROP TRIGGER IF EXISTS trg_bolao_entries_confirm_capacity ON public.bolao_entries;
CREATE TRIGGER trg_bolao_entries_confirm_capacity
  BEFORE UPDATE OF status ON public.bolao_entries
  FOR EACH ROW EXECUTE FUNCTION public.bolao_check_capacity_on_confirm();

-- Transferência atômica (total ou parcial) entre bolões da mesma campanha
CREATE OR REPLACE FUNCTION public.bolao_transfer_quotas(
  p_tenant UUID,
  p_entry UUID,
  p_from UUID,
  p_to UUID,
  p_quotas INTEGER,
  p_consent_note TEXT,
  p_reason TEXT,
  p_actor UUID,
  p_actor_email TEXT,
  p_request_key TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_entry public.bolao_entries%ROWTYPE;
  v_from public.bolao_pools%ROWTYPE;
  v_to public.bolao_pools%ROWTYPE;
  v_balance INTEGER;
BEGIN
  IF p_quotas IS NULL OR p_quotas < 1 OR p_from = p_to THEN
    RAISE EXCEPTION 'BOLAO_TRANSFER_INVALID';
  END IF;
  IF COALESCE(pg_catalog.btrim(p_consent_note), '') = '' OR COALESCE(pg_catalog.btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'BOLAO_TRANSFER_CONSENT_REQUIRED';
  END IF;

  SELECT * INTO v_entry FROM public.bolao_entries e
  WHERE e.id = p_entry AND e.tenant_id = p_tenant
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOLAO_TRANSFER_INVALID';
  END IF;

  -- Repetição da mesma requisição não transfere duas vezes
  IF EXISTS (SELECT 1 FROM public.bolao_transfers t WHERE t.request_key = p_request_key) THEN
    RETURN;
  END IF;

  IF v_entry.status IN ('cancelled', 'refunded', 'refund_pending') THEN
    RAISE EXCEPTION 'BOLAO_TRANSFER_STATUS';
  END IF;

  -- Trava os dois bolões sempre na mesma ordem
  PERFORM 1 FROM public.bolao_pools p WHERE p.id IN (p_from, p_to) ORDER BY p.number FOR UPDATE;
  SELECT * INTO v_from FROM public.bolao_pools p WHERE p.id = p_from AND p.campaign_id = v_entry.campaign_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'BOLAO_TRANSFER_INVALID'; END IF;
  SELECT * INTO v_to FROM public.bolao_pools p WHERE p.id = p_to AND p.campaign_id = v_entry.campaign_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'BOLAO_TRANSFER_INVALID'; END IF;

  IF v_from.receipts_issued_at IS NOT NULL OR v_to.receipts_issued_at IS NOT NULL THEN
    RAISE EXCEPTION 'BOLAO_TRANSFER_RECEIPTS_ISSUED';
  END IF;

  SELECT a.quotas INTO v_balance FROM public.bolao_allocations a
  WHERE a.entry_id = p_entry AND a.pool_id = p_from;
  IF v_balance IS NULL OR p_quotas > v_balance THEN
    RAISE EXCEPTION 'BOLAO_TRANSFER_BALANCE';
  END IF;

  IF v_to.capacity IS NULL OR p_quotas > v_to.capacity - public.bolao_pool_occupied(p_to) THEN
    RAISE EXCEPTION 'BOLAO_TRANSFER_CAPACITY';
  END IF;

  IF p_quotas = v_balance THEN
    DELETE FROM public.bolao_allocations a WHERE a.entry_id = p_entry AND a.pool_id = p_from;
  ELSE
    UPDATE public.bolao_allocations a SET quotas = a.quotas - p_quotas
    WHERE a.entry_id = p_entry AND a.pool_id = p_from;
  END IF;

  INSERT INTO public.bolao_allocations (entry_id, pool_id, quotas)
  VALUES (p_entry, p_to, p_quotas)
  ON CONFLICT (entry_id, pool_id)
  DO UPDATE SET quotas = public.bolao_allocations.quotas + EXCLUDED.quotas;

  INSERT INTO public.bolao_transfers
    (tenant_id, entry_id, from_pool_id, to_pool_id, quotas, consent_note, reason, actor_id, actor_email, request_key)
  VALUES
    (p_tenant, p_entry, p_from, p_to, p_quotas, p_consent_note, p_reason, p_actor, p_actor_email, p_request_key);

  INSERT INTO public.bolao_audit_logs
    (tenant_id, campaign_id, entry_id, actor_id, actor_email, action, before_value, after_value, reason)
  VALUES
    (p_tenant, v_entry.campaign_id, p_entry, p_actor, p_actor_email, 'BOLAO_QUOTAS_TRANSFERRED',
     pg_catalog.jsonb_build_object('pool', v_from.name, 'quotas', v_balance),
     pg_catalog.jsonb_build_object('pool', v_to.name, 'transferred', p_quotas),
     p_reason);
END;
$$;

REVOKE ALL ON FUNCTION public.bolao_transfer_quotas(UUID, UUID, UUID, UUID, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bolao_transfer_quotas(UUID, UUID, UUID, UUID, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT) TO service_role;

-- Bolão 1 (encerrado para novas compras) e Bolão 2 (destino, sem capacidade até a lotérica validar)
INSERT INTO public.bolao_pools (tenant_id, campaign_id, number, name, capacity, sales_open, whatsapp_group_link)
SELECT c.tenant_id, c.id, 1, 'Bolão 1', 100, false, c.whatsapp_group_link
FROM public.bolao_campaigns c
ON CONFLICT (campaign_id, number) DO NOTHING;

INSERT INTO public.bolao_pools (tenant_id, campaign_id, number, name, capacity, sales_open)
SELECT c.tenant_id, c.id, 2, 'Bolão 2', NULL, true
FROM public.bolao_campaigns c
ON CONFLICT (campaign_id, number) DO NOTHING;

-- Compras existentes foram feitas no Bolão 1
UPDATE public.bolao_entries e SET pool_id = p.id
FROM public.bolao_pools p
WHERE p.campaign_id = e.campaign_id AND p.number = 1 AND e.pool_id IS NULL;

INSERT INTO public.bolao_allocations (entry_id, pool_id, quotas)
SELECT e.id, e.pool_id, e.quota_quantity
FROM public.bolao_entries e
WHERE e.pool_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.bolao_allocations a WHERE a.entry_id = e.id)
ON CONFLICT (entry_id, pool_id) DO NOTHING;
