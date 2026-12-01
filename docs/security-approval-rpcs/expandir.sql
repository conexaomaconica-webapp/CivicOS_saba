-- Candidato não numerado. Homologar em banco descartável.
BEGIN;
CREATE SCHEMA IF NOT EXISTS approval_access;
REVOKE ALL ON SCHEMA approval_access FROM PUBLIC;

CREATE OR REPLACE FUNCTION approval_access.can_manage(
  p_actor_id uuid, p_tenant_id uuid, p_logs boolean DEFAULT false
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_actor_id AND p_tenant_id IS NOT NULL
      AND p.status = 'active' AND p.deleted_at IS NULL
      AND (
        p.role = 'master'
        OR (NOT p_logs AND EXISTS (
          SELECT 1 FROM public.tenant_members tm
          WHERE tm.user_id = p.id AND tm.tenant_id = p_tenant_id
            AND tm.approved_at IS NOT NULL
            AND tm.role IN ('admin', 'tenant_admin', 'owner', 'socio_admin')
        ))
        OR EXISTS (
          SELECT 1 FROM public.user_roles ur
          JOIN public.roles r ON r.id = ur.role_id AND r.tenant_id = ur.tenant_id
          WHERE ur.user_id = p.id AND ur.tenant_id = p_tenant_id
            AND ur.status = 'active'
            AND (ur.expires_at IS NULL OR ur.expires_at > statement_timestamp())
            AND r.is_global IS FALSE
            AND r.code IN ('admin', 'tenant_admin', 'owner', 'socio_admin')
            AND (NOT p_logs OR r.name IN ('tenant_admin', 'platform_admin'))
        )
      )
  );
$$;
REVOKE ALL ON FUNCTION approval_access.can_manage(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION approval_access.checks(p_business_id uuid, p_tenant_id uuid)
RETURNS TABLE(has_link boolean, has_contract boolean, has_payment boolean)
LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT
    EXISTS (SELECT 1 FROM public.business_masonic_links l
      WHERE l.business_id = b.id AND l.tenant_id = b.tenant_id
        AND l.status IN ('approved', 'active')
        AND (l.valid_until IS NULL OR l.valid_until > statement_timestamp())),
    EXISTS (SELECT 1 FROM public.contracts c WHERE c.business_id = b.id
      AND c.tenant_id = b.tenant_id AND c.status NOT IN ('voided', 'superseded')
      AND (c.status = 'signed' OR EXISTS (
        SELECT 1 FROM public.contract_acceptances a WHERE a.contract_id = c.id))),
    (b.commercial_status IN ('pagamento_confirmado', 'publicado')
      OR EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.business_id = b.id
        AND s.tenant_id = b.tenant_id AND s.status = 'active'))
  FROM public.businesses b WHERE b.id = p_business_id AND b.tenant_id = p_tenant_id;
$$;
REVOKE ALL ON FUNCTION approval_access.checks(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_admin_approval_dossier_360(
  p_business_id uuid, p_tenant_id uuid, p_actor_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  result jsonb;
  requirements jsonb;
  satisfied_count integer;
BEGIN
  IF NOT approval_access.can_manage(p_actor_id, p_tenant_id) THEN
    RAISE EXCEPTION 'Dossiê indisponível para este tenant' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'business', to_jsonb(b),
    'responsible', jsonb_build_object(
      'full_name', COALESCE(to_jsonb(p)->'full_name', to_jsonb(p)->'name'),
      'cpf', to_jsonb(p)->'cpf', 'email', to_jsonb(p)->'email', 'phone', to_jsonb(p)->'phone'
    ),
    'masonic_affiliation', (
      SELECT jsonb_build_object('masonic_degree',to_jsonb(a)->'masonic_degree',
        'lodge_name',a.lodge_name,'potencia_name',to_jsonb(a)->'potencia_name',
        'spouse_mason_name',a.spouse_mason_name,'verification_status',to_jsonb(a)->'verification_status')
      FROM public.masonic_affiliations a WHERE a.user_id = b.owner_id
      ORDER BY a.created_at DESC LIMIT 1
    ),
    'business_masonic_link', (
      SELECT to_jsonb(l) FROM public.business_masonic_links l
      WHERE l.tenant_id = b.tenant_id AND l.business_id = b.id ORDER BY l.created_at DESC, l.id LIMIT 1
    ),
    'contract_snapshot', (
      SELECT to_jsonb(s) - 'rendered_text'
      FROM public.contract_snapshots s JOIN public.contracts c ON c.id = s.contract_id
      WHERE c.tenant_id = b.tenant_id AND c.business_id = b.id
      ORDER BY (c.status = 'signed') DESC, s.created_at DESC, s.id LIMIT 1
    ),
    'subscription', (
      SELECT to_jsonb(s) FROM public.subscriptions s
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id ORDER BY s.created_at DESC, s.id LIMIT 1
    ),
    'recognitions', (
      SELECT jsonb_agg(to_jsonb(r)) FROM public.business_recognitions r
      WHERE r.tenant_id = b.tenant_id AND r.business_id = b.id
    ),
    'audit_logs', CASE WHEN approval_access.can_manage(p_actor_id, p_tenant_id, true) THEN (
      SELECT jsonb_agg(jsonb_build_object('id', l.id, 'admin_id', l.actor_id,
        'action_type', l.action, 'before_state', l.before_value, 'after_state', l.after_value,
        'created_at', l.created_at) ORDER BY l.created_at DESC, l.id)
      FROM public.admin_audit_logs l WHERE l.tenant_id = b.tenant_id AND l.entity_id = b.id
        AND l.entity_type IN ('business', 'businesses')
    ) ELSE '[]'::jsonb END,
    'plan_entitlements', (
      SELECT jsonb_agg(to_jsonb(pe)) FROM public.plan_entitlements pe
      WHERE pe.tenant_id = b.tenant_id AND pe.plan_code = to_jsonb(b)->>'plan_code'
    ),
    'completeness', jsonb_build_object('requirements', jsonb_build_array(
      jsonb_build_object('id','req_responsible','label','Responsável designado','satisfied',b.owner_id IS NOT NULL,'blocking',true),
      jsonb_build_object('id','req_business_data','label','Dados cadastrais mínimos','satisfied',nullif(btrim(b.name),'') IS NOT NULL,'blocking',true),
      jsonb_build_object('id','req_masonic_link','label','Vínculo maçônico aprovado','satisfied',checks.has_link,'blocking',true),
      jsonb_build_object('id','req_contract','label','Contrato assinado','satisfied',checks.has_contract,'blocking',true),
      jsonb_build_object('id','req_payment','label','Pagamento confirmado','satisfied',checks.has_payment IS TRUE,'blocking',true)
    ))
  ) INTO result
  FROM public.businesses b
  LEFT JOIN public.profiles p ON p.id = b.owner_id
  CROSS JOIN LATERAL approval_access.checks(b.id, b.tenant_id) checks
  WHERE b.id = p_business_id AND b.tenant_id = p_tenant_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dossiê indisponível para este tenant' USING ERRCODE = '42501'; END IF;
  requirements := result #> '{completeness,requirements}';
  SELECT count(*) FILTER (WHERE item->>'satisfied' = 'true') INTO satisfied_count
  FROM jsonb_array_elements(requirements) AS items(item);
  RETURN jsonb_set(result, '{completeness}', jsonb_build_object(
    'requirements', requirements,
    'percent', round(100.0 * satisfied_count / jsonb_array_length(requirements))::int,
    'is_ready_for_approval', satisfied_count = jsonb_array_length(requirements)
  ));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_finalize_business_approval(
  p_business_id uuid, p_tenant_id uuid, p_actor_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  business public.businesses%ROWTYPE;
  checks record;
BEGIN
  IF NOT approval_access.can_manage(p_actor_id, p_tenant_id) THEN
    RAISE EXCEPTION 'Publicação indisponível para este tenant' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO business FROM public.businesses b
  WHERE b.id = p_business_id AND b.tenant_id = p_tenant_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publicação indisponível para este tenant' USING ERRCODE = '42501'; END IF;
  IF business.publication_status = 'published' THEN
    RETURN jsonb_build_object('success',true,'status','published');
  END IF;
  SELECT * INTO STRICT checks FROM approval_access.checks(p_business_id, p_tenant_id);
  IF business.owner_id IS NULL OR nullif(btrim(business.name),'') IS NULL
    OR checks.has_link IS DISTINCT FROM true OR checks.has_contract IS DISTINCT FROM true
    OR checks.has_payment IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Requisitos de publicação pendentes' USING ERRCODE = '23514';
  END IF;

  UPDATE public.businesses SET publication_status = 'published', commercial_status = 'publicado', updated_at = now()
  WHERE id = p_business_id AND tenant_id = p_tenant_id;
  INSERT INTO public.admin_audit_logs (tenant_id,actor_id,entity_type,entity_id,action,before_value,after_value)
  VALUES (p_tenant_id,p_actor_id,'businesses',p_business_id,'BUSINESS_PUBLISHED',
    jsonb_build_object('publication_status',business.publication_status),
    jsonb_build_object('publication_status','published'));
  RETURN jsonb_build_object('success',true,'status','published');
END;
$$;

ALTER FUNCTION approval_access.can_manage(uuid,uuid,boolean) OWNER TO postgres;
ALTER FUNCTION approval_access.checks(uuid,uuid) OWNER TO postgres;
ALTER FUNCTION public.get_admin_approval_dossier_360(uuid,uuid,uuid) OWNER TO postgres;
ALTER FUNCTION public.admin_finalize_business_approval(uuid,uuid,uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.get_admin_approval_dossier_360(uuid,uuid,uuid),
  public.admin_finalize_business_approval(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_approval_dossier_360(uuid,uuid,uuid),
  public.admin_finalize_business_approval(uuid,uuid,uuid) TO service_role;

-- Compatibilidade durante o rollout do leitor Web. O ator vem sempre do JWT.
CREATE OR REPLACE FUNCTION public.get_admin_approval_dossier_360(p_business_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE tenant uuid;
BEGIN
  SELECT b.tenant_id INTO tenant FROM public.businesses b WHERE b.id = p_business_id;
  RETURN public.get_admin_approval_dossier_360(p_business_id, tenant, auth.uid());
END;
$$;
ALTER FUNCTION public.get_admin_approval_dossier_360(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_admin_approval_dossier_360(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_admin_approval_dossier_360(uuid) TO authenticated;

-- O Web atual publica por outra ação. Retirar a entrada de escrita legada antes de disponibilizar a nova.
REVOKE ALL ON FUNCTION public.admin_finalize_business_approval(uuid) FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
