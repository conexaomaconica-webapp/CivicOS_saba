-- COM-MVP-05.1: migration candidate 290; check remote branches before applying.
-- Preserve legacy source/status constraints, grants, existing records and financial policy.
BEGIN;
ALTER TABLE public.commercial_leads
  ADD COLUMN IF NOT EXISTS segment text,
  ADD COLUMN IF NOT EXISTS legal_name text,
  ADD COLUMN IF NOT EXISTS trade_name text,
  ADD COLUMN IF NOT EXISTS address text,
  ADD COLUMN IF NOT EXISTS neighborhood text,
  ADD COLUMN IF NOT EXISTS postal_code text,
  ADD COLUMN IF NOT EXISTS contact_whatsapp text,
  ADD COLUMN IF NOT EXISTS website text,
  ADD COLUMN IF NOT EXISTS social_links text;

-- Atomic creation of the prospect AND its import provenance. Invoker rights;
-- only service_role may invoke. Tenant, author and territory derived from batch.
CREATE OR REPLACE FUNCTION public.commercial_import_create_lead(
  p_tenant_id uuid, p_batch_id uuid, p_actor_user_id uuid,
  p_lead jsonb, p_row jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_batch public.commercial_import_batches%ROWTYPE;
  v_lead_id uuid;
BEGIN
  SELECT * INTO v_batch FROM public.commercial_import_batches
   WHERE id = p_batch_id AND tenant_id = p_tenant_id
     AND author_user_id = p_actor_user_id AND status = 'processing'
   FOR UPDATE;
  IF NOT FOUND OR v_batch.territory_id IS NULL THEN
    RAISE EXCEPTION 'IMPORT_BATCH_NOT_AUTHORIZED';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.commercial_territories t
      WHERE t.id = v_batch.territory_id AND t.tenant_id = p_tenant_id AND t.status = 'active') THEN
    RAISE EXCEPTION 'IMPORT_TERRITORY_NOT_AUTHORIZED';
  END IF;

  INSERT INTO public.commercial_leads (
    tenant_id, territory_id, source, dedupe_key, company_name, contact_name,
    contact_email, contact_phone, city, state, country_code, tax_id_type,
    tax_id_normalized, notes, status, created_by, segment, legal_name, trade_name,
    address, neighborhood, postal_code, contact_whatsapp, website, social_links
  ) VALUES (
    p_tenant_id, v_batch.territory_id, 'admin', p_lead->>'dedupe_key',
    p_lead->>'company_name', p_lead->>'contact_name', p_lead->>'contact_email',
    p_lead->>'contact_phone', p_lead->>'city', p_lead->>'state',
    p_lead->>'country_code', p_lead->>'tax_id_type', p_lead->>'tax_id_normalized',
    p_lead->>'notes', 'new', p_actor_user_id, p_lead->>'segment',
    p_lead->>'legal_name', p_lead->>'trade_name', p_lead->>'address',
    p_lead->>'neighborhood', p_lead->>'postal_code', p_lead->>'contact_whatsapp',
    p_lead->>'website', p_lead->>'social_links'
  ) RETURNING id INTO v_lead_id;
  INSERT INTO public.commercial_import_rows (
    tenant_id, batch_id, row_number, row_checksum_sha256, normalized_payload,
    decision, created_lead_id, historical_visit_payload, historical_visit_status
  ) VALUES (
    p_tenant_id, p_batch_id, (p_row->>'row_number')::integer,
    p_row->>'row_checksum_sha256', p_row->'normalized_payload', 'new', v_lead_id,
    NULLIF(p_row->'historical_visit_payload', 'null'::jsonb),
    CASE WHEN NULLIF(p_row->'historical_visit_payload', 'null'::jsonb) IS NULL
      THEN 'none' ELSE 'pending_validation' END
  );
  RETURN v_lead_id;
END;
$$;
REVOKE ALL ON FUNCTION public.commercial_import_create_lead(uuid,uuid,uuid,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commercial_import_create_lead(uuid,uuid,uuid,jsonb,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
