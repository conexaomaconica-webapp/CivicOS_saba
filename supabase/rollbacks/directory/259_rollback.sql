-- Gate 2A-R / 259 (rollback).
-- Known RPC bodies only. The 258 views_count contract is supported.
-- No index DDL: migration 042 already indexes tenant, business and active status.
DO $gate2ar$
DECLARE
  v_oid oid := to_regprocedure('public.public_businesses_search(text,text,text[],text,text,text,text,text[],text[],text[],boolean,boolean,numeric,numeric,numeric,text,integer,integer)');
  v_original text;
  v_definition text;
  v_target text := $rpc_body$
DECLARE
  v_tenant_id UUID;
  v_query TEXT;
  v_state TEXT;
  v_city TEXT;
  v_category_slug TEXT;
  v_subcategory_slug TEXT;
  v_verified BOOLEAN;
  v_has_benefits BOOLEAN;
  v_sort TEXT;
  v_page INTEGER;
  v_page_size INTEGER;
  v_offset INTEGER;
  v_total INTEGER;
  v_total_pages INTEGER;
  v_items JSONB;
BEGIN
  v_tenant_id := public._resolve_public_tenant_id(p_host);
  IF v_tenant_id IS NULL THEN
    RETURN jsonb_build_object(
      'items', '[]'::jsonb,
      'total', 0,
      'page', 1,
      'page_size', 12,
      'total_pages', 0,
      'has_next_page', false,
      'has_previous_page', false
    );
  END IF;

  v_query := NULLIF(btrim(p_query), '');
  v_state := NULLIF(btrim(p_state), '');
  v_city := NULLIF(btrim(p_city), '');
  v_category_slug := NULLIF(btrim(p_category_slug), '');
  v_subcategory_slug := NULLIF(btrim(p_subcategory_slug), '');
  v_verified := p_verified;
  v_has_benefits := p_has_benefits;
  v_sort := COALESCE(lower(btrim(p_sort)), 'relevance');
  v_page := GREATEST(COALESCE(p_page, 1), 1);
  v_page_size := LEAST(GREATEST(COALESCE(p_page_size, 12), 1), 100);
  v_offset := (v_page - 1) * v_page_size;

  -- 1. Base CTE de empresas filtradas na fonte (PostgreSQL)
  WITH filtered_data AS (
    SELECT DISTINCT ON (b.id)
      b.id,
      b.slug,
      b.name,
      left(b.description, 200) AS short_description,
      b.description,
      public._safe_public_url(b.logo_url) AS logo_url,
      public._safe_public_url(media_cover.url) AS cover_url,
      b.is_active,
      b.publication_status,
      b.created_at,
      bl.city,
      bl.state,
      bl.latitude,
      bl.longitude,
      c.name AS category_name,
      c.slug AS category_slug,
      (
        CASE 
          WHEN p_user_lat IS NOT NULL AND p_user_lng IS NOT NULL AND bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL THEN
            6371 * acos(
              LEAST(1.0, GREATEST(-1.0,
                cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
                cos(radians(bl.longitude) - radians(p_user_lng)) +
                sin(radians(p_user_lat)) * sin(radians(bl.latitude))
              ))
            )
          ELSE NULL
        END
      ) AS distance_km,
      COALESCE(public._business_is_registration_verified(b.tenant_id, b.id), false) AS is_verified,
      COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro') AS plan_code,
      COALESCE(recs.has_pedra, false) AS is_pedra_fundamental,
      COALESCE(recs.has_coluna, false) AS is_founder,
      COALESCE(recs.rec_keys, '{}'::text[]) AS recognitions,
      masonic_link.link_type AS masonic_link_type,
      masonic_link.lodge_name AS masonic_lodge_name
    FROM public.businesses b
    LEFT JOIN LATERAL (
      SELECT s.status
      FROM public.subscriptions s
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id
      ORDER BY s.created_at DESC
      LIMIT 1
    ) sub_status ON true
    LEFT JOIN LATERAL (
      SELECT bl0.*
      FROM public.business_locations bl0
      WHERE bl0.tenant_id = b.tenant_id AND bl0.business_id = b.id
      ORDER BY bl0.is_headquarters DESC, bl0.created_at ASC
      LIMIT 1
    ) bl ON true
    LEFT JOIN public.business_categories bc ON bc.tenant_id = b.tenant_id AND bc.business_id = b.id
    LEFT JOIN public.categories c ON c.id = bc.category_id AND c.is_active = true
    LEFT JOIN public.business_benefits ben ON ben.tenant_id = b.tenant_id AND ben.business_id = b.id AND ben.is_active = true
    LEFT JOIN LATERAL (
      SELECT bm.url
      FROM public.business_media bm
      WHERE bm.tenant_id = b.tenant_id 
        AND bm.business_id = b.id 
        AND bm.media_type IN ('cover', 'image')
      ORDER BY 
        CASE WHEN bm.media_type = 'cover' THEN 0 ELSE 1 END,
        bm.display_order ASC,
        bm.created_at ASC
      LIMIT 1
    ) media_cover ON true
    LEFT JOIN LATERAL (
      SELECT bp.code AS plan_code
      FROM public.subscriptions s
      JOIN public.plan_versions pv ON pv.id = s.plan_version_id
      JOIN public.plans bp ON bp.id = pv.plan_id
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id AND s.status IN ('active', 'trailing', 'trialing')
      ORDER BY s.created_at DESC
      LIMIT 1
    ) effective_plan ON true
    LEFT JOIN LATERAL (
      SELECT 
        bool_or(br.recognition_key = 'pedra_fundamental') AS has_pedra,
        bool_or(br.recognition_key = 'coluna_de_honra') AS has_coluna,
        array_agg(br.recognition_key) AS rec_keys
      FROM public.business_recognitions br
      WHERE br.tenant_id = b.tenant_id AND br.business_id = b.id
    ) recs ON true
    LEFT JOIN LATERAL (
      SELECT ml.link_type, o.name AS lodge_name
      FROM public.business_masonic_links ml
      LEFT JOIN public.organizations o ON o.id = ml.organization_id
      WHERE ml.tenant_id = b.tenant_id AND ml.business_id = b.id AND ml.status IN ('verified', 'active', 'approved')
      ORDER BY ml.is_primary DESC, ml.created_at DESC
      LIMIT 1
    ) masonic_link ON true
    WHERE b.tenant_id = v_tenant_id
      AND b.is_active = true
      AND b.publication_status = 'published'
      AND COALESCE(sub_status.status, 'active') NOT IN ('past_due', 'canceled', 'unpaid', 'pending', 'suspended')
      AND (
        p_slugs IS NULL 
        OR CARDINALITY(p_slugs) = 0 
        OR lower(b.slug) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_slugs) x))
      )
      AND (
        v_query IS NULL 
        OR public._normalize_search(b.name) LIKE '%' || public._normalize_search(v_query) || '%' 
        OR public._normalize_search(b.description) LIKE '%' || public._normalize_search(v_query) || '%'
        OR public._normalize_search(c.name) LIKE '%' || public._normalize_search(v_query) || '%'
        OR lower(b.slug) = lower(v_query)
        OR lower(b.slug) LIKE '%' || lower(v_query) || '%'
        OR EXISTS (
          SELECT 1 FROM public.business_responsibles br_q
          WHERE br_q.business_id = b.id
            AND (
              public._normalize_search(br_q.name) LIKE '%' || public._normalize_search(v_query) || '%'
              OR public._normalize_search(COALESCE(br_q.community_label, '')) LIKE '%' || public._normalize_search(v_query) || '%'
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.business_masonic_links bml_q
          WHERE bml_q.business_id = b.id
            AND public._normalize_search(COALESCE(bml_q.reference_mason_name, '')) LIKE '%' || public._normalize_search(v_query) || '%'
        )
      )
      AND (v_state IS NULL OR lower(bl.state) = lower(v_state))
      AND (v_city IS NULL OR lower(bl.city) = lower(v_city))
      AND (v_category_slug IS NULL OR c.slug = v_category_slug)
      AND (v_verified IS NOT TRUE OR public._business_is_registration_verified(b.tenant_id, b.id) = true)
      AND (v_has_benefits IS NOT TRUE OR ben.id IS NOT NULL)
      AND (
        p_max_distance_km IS NULL OR p_user_lat IS NULL OR p_user_lng IS NULL
        OR (
          bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL
          AND 6371 * acos(
            LEAST(1.0, GREATEST(-1.0,
              cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
              cos(radians(bl.longitude) - radians(p_user_lng)) +
              sin(radians(p_user_lat)) * sin(radians(bl.latitude))
            ))
          ) <= p_max_distance_km
        )
      )
      AND (
        p_relationships IS NULL 
        OR CARDINALITY(p_relationships) = 0
        OR COALESCE((
          SELECT CASE
            WHEN lower(br_f.community_label) LIKE '%cunhada%' THEN 'cunhada'
            WHEN lower(br_f.community_label) LIKE '%sobrinh%' THEN 'sobrinho'
            ELSE 'macom'
          END
          FROM public.business_responsibles br_f
          WHERE br_f.business_id = b.id
          LIMIT 1
        ), 'macom') = ANY(ARRAY(SELECT lower(x) FROM unnest(p_relationships) x))
      )
      AND (
        p_plans IS NULL 
        OR CARDINALITY(p_plans) = 0
        OR lower(COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro')) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_plans) x))
      )
      AND (
        p_recognitions IS NULL 
        OR CARDINALITY(p_recognitions) = 0
        OR (
          ('pedra_fundamental' = ANY(p_recognitions) AND COALESCE(recs.has_pedra, false))
          OR ('coluna_de_honra' = ANY(p_recognitions) AND COALESCE(recs.has_coluna, false))
        )
      )
  )
  SELECT COUNT(*) INTO v_total FROM filtered_data;
  v_total_pages := CEIL(v_total::NUMERIC / GREATEST(v_page_size, 1)::NUMERIC);

  -- Fetch Items JSON
  WITH filtered_data AS (
    SELECT DISTINCT ON (b.id)
      b.id,
      b.slug,
      b.name,
      left(b.description, 200) AS short_description,
      b.description,
      public._safe_public_url(b.logo_url) AS logo_url,
      public._safe_public_url(media_cover.url) AS cover_url,
      b.is_active,
      b.publication_status,
      b.created_at,
      bl.city,
      bl.state,
      bl.latitude,
      bl.longitude,
      c.name AS category_name,
      c.slug AS category_slug,
      (
        CASE 
          WHEN p_user_lat IS NOT NULL AND p_user_lng IS NOT NULL AND bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL THEN
            6371 * acos(
              LEAST(1.0, GREATEST(-1.0,
                cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
                cos(radians(bl.longitude) - radians(p_user_lng)) +
                sin(radians(p_user_lat)) * sin(radians(bl.latitude))
              ))
            )
          ELSE NULL
        END
      ) AS distance_km,
      COALESCE(public._business_is_registration_verified(b.tenant_id, b.id), false) AS is_verified,
      COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro') AS plan_code,
      COALESCE(recs.has_pedra, false) AS is_pedra_fundamental,
      COALESCE(recs.has_coluna, false) AS is_founder,
      COALESCE(recs.rec_keys, '{}'::text[]) AS recognitions,
      masonic_link.link_type AS masonic_link_type,
      masonic_link.lodge_name AS masonic_lodge_name
    FROM public.businesses b
    LEFT JOIN LATERAL (
      SELECT s.status
      FROM public.subscriptions s
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id
      ORDER BY s.created_at DESC
      LIMIT 1
    ) sub_status ON true
    LEFT JOIN LATERAL (
      SELECT bl0.*
      FROM public.business_locations bl0
      WHERE bl0.tenant_id = b.tenant_id AND bl0.business_id = b.id
      ORDER BY bl0.is_headquarters DESC, bl0.created_at ASC
      LIMIT 1
    ) bl ON true
    LEFT JOIN public.business_categories bc ON bc.tenant_id = b.tenant_id AND bc.business_id = b.id
    LEFT JOIN public.categories c ON c.id = bc.category_id AND c.is_active = true
    LEFT JOIN public.business_benefits ben ON ben.tenant_id = b.tenant_id AND ben.business_id = b.id AND ben.is_active = true
    LEFT JOIN LATERAL (
      SELECT bm.url
      FROM public.business_media bm
      WHERE bm.tenant_id = b.tenant_id 
        AND bm.business_id = b.id 
        AND bm.media_type IN ('cover', 'image')
      ORDER BY 
        CASE WHEN bm.media_type = 'cover' THEN 0 ELSE 1 END,
        bm.display_order ASC,
        bm.created_at ASC
      LIMIT 1
    ) media_cover ON true
    LEFT JOIN LATERAL (
      SELECT bp.code AS plan_code
      FROM public.subscriptions s
      JOIN public.plan_versions pv ON pv.id = s.plan_version_id
      JOIN public.plans bp ON bp.id = pv.plan_id
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id AND s.status IN ('active', 'trailing', 'trialing')
      ORDER BY s.created_at DESC
      LIMIT 1
    ) effective_plan ON true
    LEFT JOIN LATERAL (
      SELECT 
        bool_or(br.recognition_key = 'pedra_fundamental') AS has_pedra,
        bool_or(br.recognition_key = 'coluna_de_honra') AS has_coluna,
        array_agg(br.recognition_key) AS rec_keys
      FROM public.business_recognitions br
      WHERE br.tenant_id = b.tenant_id AND br.business_id = b.id
    ) recs ON true
    LEFT JOIN LATERAL (
      SELECT ml.link_type, o.name AS lodge_name
      FROM public.business_masonic_links ml
      LEFT JOIN public.organizations o ON o.id = ml.organization_id
      WHERE ml.tenant_id = b.tenant_id AND ml.business_id = b.id AND ml.status IN ('verified', 'active', 'approved')
      ORDER BY ml.is_primary DESC, ml.created_at DESC
      LIMIT 1
    ) masonic_link ON true
    WHERE b.tenant_id = v_tenant_id
      AND b.is_active = true
      AND b.publication_status = 'published'
      AND COALESCE(sub_status.status, 'active') NOT IN ('past_due', 'canceled', 'unpaid', 'pending', 'suspended')
      AND (
        p_slugs IS NULL 
        OR CARDINALITY(p_slugs) = 0 
        OR lower(b.slug) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_slugs) x))
      )
      AND (
        v_query IS NULL 
        OR public._normalize_search(b.name) LIKE '%' || public._normalize_search(v_query) || '%' 
        OR public._normalize_search(b.description) LIKE '%' || public._normalize_search(v_query) || '%'
        OR public._normalize_search(c.name) LIKE '%' || public._normalize_search(v_query) || '%'
        OR lower(b.slug) = lower(v_query)
        OR lower(b.slug) LIKE '%' || lower(v_query) || '%'
        OR EXISTS (
          SELECT 1 FROM public.business_responsibles br_q
          WHERE br_q.business_id = b.id
            AND (
              public._normalize_search(br_q.name) LIKE '%' || public._normalize_search(v_query) || '%'
              OR public._normalize_search(COALESCE(br_q.community_label, '')) LIKE '%' || public._normalize_search(v_query) || '%'
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.business_masonic_links bml_q
          WHERE bml_q.business_id = b.id
            AND public._normalize_search(COALESCE(bml_q.reference_mason_name, '')) LIKE '%' || public._normalize_search(v_query) || '%'
        )
      )
      AND (v_state IS NULL OR lower(bl.state) = lower(v_state))
      AND (v_city IS NULL OR lower(bl.city) = lower(v_city))
      AND (v_category_slug IS NULL OR c.slug = v_category_slug)
      AND (v_verified IS NOT TRUE OR public._business_is_registration_verified(b.tenant_id, b.id) = true)
      AND (v_has_benefits IS NOT TRUE OR ben.id IS NOT NULL)
      AND (
        p_max_distance_km IS NULL OR p_user_lat IS NULL OR p_user_lng IS NULL
        OR (
          bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL
          AND 6371 * acos(
            LEAST(1.0, GREATEST(-1.0,
              cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
              cos(radians(bl.longitude) - radians(p_user_lng)) +
              sin(radians(p_user_lat)) * sin(radians(bl.latitude))
            ))
          ) <= p_max_distance_km
        )
      )
      AND (
        p_relationships IS NULL 
        OR CARDINALITY(p_relationships) = 0
        OR COALESCE((
          SELECT CASE
            WHEN lower(br_f.community_label) LIKE '%cunhada%' THEN 'cunhada'
            WHEN lower(br_f.community_label) LIKE '%sobrinh%' THEN 'sobrinho'
            ELSE 'macom'
          END
          FROM public.business_responsibles br_f
          WHERE br_f.business_id = b.id
          LIMIT 1
        ), 'macom') = ANY(ARRAY(SELECT lower(x) FROM unnest(p_relationships) x))
      )
      AND (
        p_plans IS NULL 
        OR CARDINALITY(p_plans) = 0
        OR lower(COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro')) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_plans) x))
      )
      AND (
        p_recognitions IS NULL 
        OR CARDINALITY(p_recognitions) = 0
        OR (
          ('pedra_fundamental' = ANY(p_recognitions) AND COALESCE(recs.has_pedra, false))
          OR ('coluna_de_honra' = ANY(p_recognitions) AND COALESCE(recs.has_coluna, false))
        )
      )
  )
  SELECT COALESCE(jsonb_agg(item_json), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT 
      jsonb_build_object(
        'id', id,
        'slug', slug,
        'name', name,
        'short_description', short_description,
        'logo_url', logo_url,
        'cover_url', cover_url,
        'category_name', category_name,
        'category_slug', category_slug,
        'city', city,
        'state', state,
        'latitude', latitude,
        'longitude', longitude,
        'distance_km', CASE WHEN distance_km IS NOT NULL THEN ROUND(distance_km::numeric, 1) ELSE NULL END,
        'is_verified', is_verified,
        'effective_plan_code', plan_code,
        'plan_code', plan_code,
        'recognitions', recognitions,
        'is_founder', is_founder,
        'is_pedra_fundamental', is_pedra_fundamental,
        'masonic_connection', (
          CASE 
            WHEN masonic_link_type IS NOT NULL THEN
              jsonb_build_object(
                'type', masonic_link_type,
                'lodge_name', masonic_lodge_name
              )
            ELSE NULL
          END
        )
      ) AS item_json
    FROM filtered_data
    ORDER BY
      CASE WHEN v_sort = 'distance' THEN distance_km END ASC NULLS LAST,
      CASE WHEN v_sort = 'name_asc' OR v_sort = 'name' THEN name END ASC,
      CASE WHEN v_sort = 'name_desc' THEN name END DESC,
      CASE WHEN v_sort = 'recent' THEN created_at END DESC,
      is_pedra_fundamental DESC,
      is_founder DESC,
      CASE lower(plan_code)
        WHEN 'acacia' THEN 3
        WHEN 'ouro' THEN 3
        WHEN 'compasso' THEN 2
        WHEN 'prata' THEN 2
        ELSE 1
      END DESC,
      name ASC
    LIMIT v_page_size OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size,
    'total_pages', v_total_pages,
    'has_next_page', (v_page < v_total_pages),
    'has_previous_page', (v_page > 1)
  );
END;
$rpc_body$;
  v_checksum text;
  v_expected text;
  v_has_views boolean;
  v_mode integer;
  v_metadata jsonb;
  v_filter constant text := '      AND COALESCE(sub_status.status, ''active'') NOT IN (''past_due'', ''canceled'', ''unpaid'', ''pending'', ''suspended'')';
BEGIN
  v_target := replace(v_target, E'\r\n', E'\n');
  SELECT p.prosrc, pg_get_functiondef(p.oid), to_jsonb(p) - 'prosrc'
    INTO STRICT v_original, v_definition, v_metadata
  FROM pg_proc p WHERE p.oid = v_oid;

  v_checksum := md5(replace(v_original, E'\r\n', E'\n'));
  IF v_checksum IN ('c3ac43f9f67aa99af37629e889480994', '1aeb519796b50654b2a89a687f37496b', '1f0c1dc30699c64a4fe11355eba12e61', '3b6f2175fe51267b2ad434200592e901', '5594a6f19f0673955837e4cd16f67065', 'c6acf1f57060a37c0c44e538979945eb', 'f9954c0aa3854751cbbf4f78fa045cc2') THEN
    RETURN;
  END IF;

  SELECT new_hash, has_views, mode INTO v_expected, v_has_views, v_mode
  FROM (VALUES
    ('e922ef6ac5047102c7555386a10b9f8f', 'c3ac43f9f67aa99af37629e889480994', false, 0),
    ('147aeebc1d94b6f793dd9612d8e4eaa9', '1f0c1dc30699c64a4fe11355eba12e61', true, 0),
    ('28dec5c4ca4e2bf2b84c02893cb64a90', '3b6f2175fe51267b2ad434200592e901', false, 1),
    ('531da164c5debc481adebca0c08780a5', '1aeb519796b50654b2a89a687f37496b', false, 2),
    ('64089be8e54d28ce103a1327f8c93fad', 'c6acf1f57060a37c0c44e538979945eb', true, 2),
    ('b7d51e263cc29a854be866003ca57e88', '5594a6f19f0673955837e4cd16f67065', false, 0),
    ('d82bd13f03ac3fb512ca82ed12889e52', 'f9954c0aa3854751cbbf4f78fa045cc2', true, 1)
  ) AS known(old_hash, new_hash, has_views, mode)
  WHERE old_hash = v_checksum;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Busca 259 (rollback): RPC incompatível (checksum %)', v_checksum;
  END IF;

  IF v_mode > 0 THEN
    v_target := replace(v_target, v_filter || CASE WHEN v_mode = 2 THEN E'\n' ELSE '' END, '');
  END IF;
  IF v_has_views THEN
    v_target := replace(v_target, 'b.publication_status,', 'b.publication_status, public.get_single_business_canonical_views_count(b.id) AS views_count,');
    v_target := replace(v_target, '''is_verified'', is_verified,', '''is_verified'', is_verified, ''views_count'', COALESCE(views_count, 0),');
  END IF;
  IF v_checksum = 'e922ef6ac5047102c7555386a10b9f8f' THEN
    -- Restore the exact audited pre-259 definition for this upgrade path.
    v_target := replace($legacy_stage2a$
DECLARE
  v_tenant_id UUID;
  v_query TEXT;
  v_state TEXT;
  v_city TEXT;
  v_category_slug TEXT;
  v_subcategory_slug TEXT;
  v_verified BOOLEAN;
  v_has_benefits BOOLEAN;
  v_sort TEXT;
  v_page INTEGER;
  v_page_size INTEGER;
  v_offset INTEGER;
  v_total INTEGER;
  v_total_pages INTEGER;
  v_items JSONB;
BEGIN
  v_tenant_id := public._resolve_public_tenant_id(p_host);
  IF v_tenant_id IS NULL THEN
    RETURN jsonb_build_object(
      'items', '[]'::jsonb,
      'total', 0,
      'page', 1,
      'page_size', 12,
      'total_pages', 0,
      'has_next_page', false,
      'has_previous_page', false
    );
  END IF;

  v_query := NULLIF(btrim(p_query), '');
  v_state := NULLIF(btrim(p_state), '');
  v_city := NULLIF(btrim(p_city), '');
  v_category_slug := NULLIF(btrim(p_category_slug), '');
  v_subcategory_slug := NULLIF(btrim(p_subcategory_slug), '');
  v_verified := p_verified;
  v_has_benefits := p_has_benefits;
  v_sort := COALESCE(lower(btrim(p_sort)), 'relevance');
  v_page := GREATEST(COALESCE(p_page, 1), 1);
  v_page_size := LEAST(GREATEST(COALESCE(p_page_size, 12), 1), 100);
  v_offset := (v_page - 1) * v_page_size;

  -- 1. Base CTE de empresas filtradas na fonte (PostgreSQL)
  WITH filtered_data AS (
    SELECT DISTINCT ON (b.id)
      b.id,
      b.slug,
      b.name,
      left(b.description, 200) AS short_description,
      b.description,
      public._safe_public_url(b.logo_url) AS logo_url,
      public._safe_public_url(media_cover.url) AS cover_url,
      b.is_active,
      b.publication_status, public.get_single_business_canonical_views_count(b.id) AS views_count,
      b.created_at,
      bl.city,
      bl.state,
      bl.latitude,
      bl.longitude,
      c.name AS category_name,
      c.slug AS category_slug,
      (
        CASE 
          WHEN p_user_lat IS NOT NULL AND p_user_lng IS NOT NULL AND bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL THEN
            6371 * acos(
              LEAST(1.0, GREATEST(-1.0,
                cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
                cos(radians(bl.longitude) - radians(p_user_lng)) +
                sin(radians(p_user_lat)) * sin(radians(bl.latitude))
              ))
            )
          ELSE NULL
        END
      ) AS distance_km,
      COALESCE(public._business_is_registration_verified(b.tenant_id, b.id), false) AS is_verified,
      COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro') AS plan_code,
      COALESCE(recs.has_pedra, false) AS is_pedra_fundamental,
      COALESCE(recs.has_coluna, false) AS is_founder,
      COALESCE(recs.rec_keys, '{}'::text[]) AS recognitions,
      masonic_link.link_type AS masonic_link_type,
      masonic_link.lodge_name AS masonic_lodge_name-- STAGE2A_SCORE_START
      , (
        CASE
          WHEN v_query IS NULL THEN 0
          WHEN public._normalize_search(b.name) = public._normalize_search(v_query) THEN 0
          WHEN public._normalize_search(b.name) LIKE public._normalize_search(v_query) || '%' THEN 1
          WHEN public._normalize_search(b.name) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g')) THEN 2
          WHEN public._normalize_search(b.name) LIKE '%' || public._normalize_search(v_query) || '%' THEN 3
          WHEN EXISTS (
            SELECT 1 FROM public.business_services bs_s
            WHERE bs_s.business_id = b.id
              AND bs_s.tenant_id = b.tenant_id
              AND bs_s.is_active = true
              AND public._normalize_search(bs_s.name) LIKE '%' || public._normalize_search(v_query) || '%'
          ) THEN 4
          WHEN public._normalize_search(COALESCE(c.name, '')) LIKE '%' || public._normalize_search(v_query) || '%' THEN 5
          WHEN EXISTS (
            SELECT 1 FROM public.business_services bs_sd
            WHERE bs_sd.business_id = b.id
              AND bs_sd.tenant_id = b.tenant_id
              AND bs_sd.is_active = true
              AND public._normalize_search(COALESCE(bs_sd.description, '')) LIKE '%' || public._normalize_search(v_query) || '%'
          ) OR public._normalize_search(COALESCE(b.description, '')) LIKE '%' || public._normalize_search(v_query) || '%' THEN 6
          WHEN EXISTS (
            SELECT 1 FROM public.business_responsibles br_s
            WHERE br_s.business_id = b.id
              AND (
                public._normalize_search(br_s.name) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g'))
                OR public._normalize_search(COALESCE(br_s.community_label, '')) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g'))
              )
          ) OR EXISTS (
            SELECT 1 FROM public.business_masonic_links bml_s
            WHERE bml_s.business_id = b.id
              AND public._normalize_search(COALESCE(bml_s.reference_mason_name, '')) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g'))
          ) THEN 7
          ELSE 8
        END
      ) AS relevance_score
      -- STAGE2A_SCORE_END
    FROM public.businesses b
    LEFT JOIN LATERAL (
      SELECT s.status
      FROM public.subscriptions s
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id
      ORDER BY s.created_at DESC
      LIMIT 1
    ) sub_status ON true
    LEFT JOIN LATERAL (
      SELECT bl0.*
      FROM public.business_locations bl0
      WHERE bl0.tenant_id = b.tenant_id AND bl0.business_id = b.id
      ORDER BY bl0.is_headquarters DESC, bl0.created_at ASC
      LIMIT 1
    ) bl ON true
    LEFT JOIN public.business_categories bc ON bc.tenant_id = b.tenant_id AND bc.business_id = b.id
    LEFT JOIN public.categories c ON c.id = bc.category_id AND c.is_active = true
    LEFT JOIN public.business_benefits ben ON ben.tenant_id = b.tenant_id AND ben.business_id = b.id AND ben.is_active = true
    LEFT JOIN LATERAL (
      SELECT bm.url
      FROM public.business_media bm
      WHERE bm.tenant_id = b.tenant_id 
        AND bm.business_id = b.id 
        AND bm.media_type IN ('cover', 'image')
      ORDER BY 
        CASE WHEN bm.media_type = 'cover' THEN 0 ELSE 1 END,
        bm.display_order ASC,
        bm.created_at ASC
      LIMIT 1
    ) media_cover ON true
    LEFT JOIN LATERAL (
      SELECT bp.code AS plan_code
      FROM public.subscriptions s
      JOIN public.plan_versions pv ON pv.id = s.plan_version_id
      JOIN public.plans bp ON bp.id = pv.plan_id
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id AND s.status IN ('active', 'trailing', 'trialing')
      ORDER BY s.created_at DESC
      LIMIT 1
    ) effective_plan ON true
    LEFT JOIN LATERAL (
      SELECT 
        bool_or(br.recognition_key = 'pedra_fundamental') AS has_pedra,
        bool_or(br.recognition_key = 'coluna_de_honra') AS has_coluna,
        array_agg(br.recognition_key) AS rec_keys
      FROM public.business_recognitions br
      WHERE br.tenant_id = b.tenant_id AND br.business_id = b.id
    ) recs ON true
    LEFT JOIN LATERAL (
      SELECT ml.link_type, o.name AS lodge_name
      FROM public.business_masonic_links ml
      LEFT JOIN public.organizations o ON o.id = ml.organization_id
      WHERE ml.tenant_id = b.tenant_id AND ml.business_id = b.id AND ml.status IN ('verified', 'active', 'approved')
      ORDER BY ml.is_primary DESC, ml.created_at DESC
      LIMIT 1
    ) masonic_link ON true
    WHERE b.tenant_id = v_tenant_id
      AND b.is_active = true
      AND b.publication_status = 'published'

      AND (
        p_slugs IS NULL 
        OR CARDINALITY(p_slugs) = 0 
        OR lower(b.slug) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_slugs) x))
      )
      AND (
        v_query IS NULL 
        OR public._normalize_search(b.name) LIKE '%' || public._normalize_search(v_query) || '%' 
        OR public._normalize_search(b.description) LIKE '%' || public._normalize_search(v_query) || '%'
        OR public._normalize_search(c.name) LIKE '%' || public._normalize_search(v_query) || '%'
        OR lower(b.slug) = lower(v_query)
        OR lower(b.slug) LIKE '%' || lower(v_query) || '%'
        OR EXISTS (
          SELECT 1 FROM public.business_responsibles br_q
          WHERE br_q.business_id = b.id
            AND (
              public._normalize_search(br_q.name) LIKE '%' || public._normalize_search(v_query) || '%'
              OR public._normalize_search(COALESCE(br_q.community_label, '')) LIKE '%' || public._normalize_search(v_query) || '%'
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.business_masonic_links bml_q
          WHERE bml_q.business_id = b.id
            AND public._normalize_search(COALESCE(bml_q.reference_mason_name, '')) LIKE '%' || public._normalize_search(v_query) || '%'
        )
        -- STAGE2A_BS_Q_START
        OR EXISTS (
          SELECT 1 FROM public.business_services bs_q
          WHERE bs_q.business_id = b.id
            AND bs_q.tenant_id = b.tenant_id
            AND bs_q.is_active = true
            AND (
              public._normalize_search(bs_q.name) LIKE '%' || public._normalize_search(v_query) || '%'
              OR public._normalize_search(COALESCE(bs_q.description, '')) LIKE '%' || public._normalize_search(v_query) || '%'
            )
        )
        -- STAGE2A_BS_Q_END
      )
      AND (v_state IS NULL OR lower(bl.state) = lower(v_state))
      AND (v_city IS NULL OR lower(bl.city) = lower(v_city))
      AND (v_category_slug IS NULL OR c.slug = v_category_slug)
      AND (v_verified IS NOT TRUE OR public._business_is_registration_verified(b.tenant_id, b.id) = true)
      AND (v_has_benefits IS NOT TRUE OR ben.id IS NOT NULL)
      AND (
        p_max_distance_km IS NULL OR p_user_lat IS NULL OR p_user_lng IS NULL
        OR (
          bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL
          AND 6371 * acos(
            LEAST(1.0, GREATEST(-1.0,
              cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
              cos(radians(bl.longitude) - radians(p_user_lng)) +
              sin(radians(p_user_lat)) * sin(radians(bl.latitude))
            ))
          ) <= p_max_distance_km
        )
      )
      AND (
        p_relationships IS NULL 
        OR CARDINALITY(p_relationships) = 0
        OR COALESCE((
          SELECT CASE
            WHEN lower(br_f.community_label) LIKE '%cunhada%' THEN 'cunhada'
            WHEN lower(br_f.community_label) LIKE '%sobrinh%' THEN 'sobrinho'
            ELSE 'macom'
          END
          FROM public.business_responsibles br_f
          WHERE br_f.business_id = b.id
          LIMIT 1
        ), 'macom') = ANY(ARRAY(SELECT lower(x) FROM unnest(p_relationships) x))
      )
      AND (
        p_plans IS NULL 
        OR CARDINALITY(p_plans) = 0
        OR lower(COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro')) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_plans) x))
      )
      AND (
        p_recognitions IS NULL 
        OR CARDINALITY(p_recognitions) = 0
        OR (
          ('pedra_fundamental' = ANY(p_recognitions) AND COALESCE(recs.has_pedra, false))
          OR ('coluna_de_honra' = ANY(p_recognitions) AND COALESCE(recs.has_coluna, false))
        )
      )
  )
  SELECT COUNT(*) INTO v_total FROM filtered_data;
  v_total_pages := CEIL(v_total::NUMERIC / GREATEST(v_page_size, 1)::NUMERIC);

  -- Fetch Items JSON
  WITH filtered_data AS (
    SELECT DISTINCT ON (b.id)
      b.id,
      b.slug,
      b.name,
      left(b.description, 200) AS short_description,
      b.description,
      public._safe_public_url(b.logo_url) AS logo_url,
      public._safe_public_url(media_cover.url) AS cover_url,
      b.is_active,
      b.publication_status, public.get_single_business_canonical_views_count(b.id) AS views_count,
      b.created_at,
      bl.city,
      bl.state,
      bl.latitude,
      bl.longitude,
      c.name AS category_name,
      c.slug AS category_slug,
      (
        CASE 
          WHEN p_user_lat IS NOT NULL AND p_user_lng IS NOT NULL AND bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL THEN
            6371 * acos(
              LEAST(1.0, GREATEST(-1.0,
                cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
                cos(radians(bl.longitude) - radians(p_user_lng)) +
                sin(radians(p_user_lat)) * sin(radians(bl.latitude))
              ))
            )
          ELSE NULL
        END
      ) AS distance_km,
      COALESCE(public._business_is_registration_verified(b.tenant_id, b.id), false) AS is_verified,
      COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro') AS plan_code,
      COALESCE(recs.has_pedra, false) AS is_pedra_fundamental,
      COALESCE(recs.has_coluna, false) AS is_founder,
      COALESCE(recs.rec_keys, '{}'::text[]) AS recognitions,
      masonic_link.link_type AS masonic_link_type,
      masonic_link.lodge_name AS masonic_lodge_name-- STAGE2A_SCORE_START
      , (
        CASE
          WHEN v_query IS NULL THEN 0
          WHEN public._normalize_search(b.name) = public._normalize_search(v_query) THEN 0
          WHEN public._normalize_search(b.name) LIKE public._normalize_search(v_query) || '%' THEN 1
          WHEN public._normalize_search(b.name) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g')) THEN 2
          WHEN public._normalize_search(b.name) LIKE '%' || public._normalize_search(v_query) || '%' THEN 3
          WHEN EXISTS (
            SELECT 1 FROM public.business_services bs_s
            WHERE bs_s.business_id = b.id
              AND bs_s.tenant_id = b.tenant_id
              AND bs_s.is_active = true
              AND public._normalize_search(bs_s.name) LIKE '%' || public._normalize_search(v_query) || '%'
          ) THEN 4
          WHEN public._normalize_search(COALESCE(c.name, '')) LIKE '%' || public._normalize_search(v_query) || '%' THEN 5
          WHEN EXISTS (
            SELECT 1 FROM public.business_services bs_sd
            WHERE bs_sd.business_id = b.id
              AND bs_sd.tenant_id = b.tenant_id
              AND bs_sd.is_active = true
              AND public._normalize_search(COALESCE(bs_sd.description, '')) LIKE '%' || public._normalize_search(v_query) || '%'
          ) OR public._normalize_search(COALESCE(b.description, '')) LIKE '%' || public._normalize_search(v_query) || '%' THEN 6
          WHEN EXISTS (
            SELECT 1 FROM public.business_responsibles br_s
            WHERE br_s.business_id = b.id
              AND (
                public._normalize_search(br_s.name) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g'))
                OR public._normalize_search(COALESCE(br_s.community_label, '')) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g'))
              )
          ) OR EXISTS (
            SELECT 1 FROM public.business_masonic_links bml_s
            WHERE bml_s.business_id = b.id
              AND public._normalize_search(COALESCE(bml_s.reference_mason_name, '')) ~ ('(^|[^a-z0-9])' || regexp_replace(public._normalize_search(v_query), '([.^$*+?()[\]{}|\\])', '\\\1', 'g'))
          ) THEN 7
          ELSE 8
        END
      ) AS relevance_score
      -- STAGE2A_SCORE_END
    FROM public.businesses b
    LEFT JOIN LATERAL (
      SELECT s.status
      FROM public.subscriptions s
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id
      ORDER BY s.created_at DESC
      LIMIT 1
    ) sub_status ON true
    LEFT JOIN LATERAL (
      SELECT bl0.*
      FROM public.business_locations bl0
      WHERE bl0.tenant_id = b.tenant_id AND bl0.business_id = b.id
      ORDER BY bl0.is_headquarters DESC, bl0.created_at ASC
      LIMIT 1
    ) bl ON true
    LEFT JOIN public.business_categories bc ON bc.tenant_id = b.tenant_id AND bc.business_id = b.id
    LEFT JOIN public.categories c ON c.id = bc.category_id AND c.is_active = true
    LEFT JOIN public.business_benefits ben ON ben.tenant_id = b.tenant_id AND ben.business_id = b.id AND ben.is_active = true
    LEFT JOIN LATERAL (
      SELECT bm.url
      FROM public.business_media bm
      WHERE bm.tenant_id = b.tenant_id 
        AND bm.business_id = b.id 
        AND bm.media_type IN ('cover', 'image')
      ORDER BY 
        CASE WHEN bm.media_type = 'cover' THEN 0 ELSE 1 END,
        bm.display_order ASC,
        bm.created_at ASC
      LIMIT 1
    ) media_cover ON true
    LEFT JOIN LATERAL (
      SELECT bp.code AS plan_code
      FROM public.subscriptions s
      JOIN public.plan_versions pv ON pv.id = s.plan_version_id
      JOIN public.plans bp ON bp.id = pv.plan_id
      WHERE s.tenant_id = b.tenant_id AND s.business_id = b.id AND s.status IN ('active', 'trailing', 'trialing')
      ORDER BY s.created_at DESC
      LIMIT 1
    ) effective_plan ON true
    LEFT JOIN LATERAL (
      SELECT 
        bool_or(br.recognition_key = 'pedra_fundamental') AS has_pedra,
        bool_or(br.recognition_key = 'coluna_de_honra') AS has_coluna,
        array_agg(br.recognition_key) AS rec_keys
      FROM public.business_recognitions br
      WHERE br.tenant_id = b.tenant_id AND br.business_id = b.id
    ) recs ON true
    LEFT JOIN LATERAL (
      SELECT ml.link_type, o.name AS lodge_name
      FROM public.business_masonic_links ml
      LEFT JOIN public.organizations o ON o.id = ml.organization_id
      WHERE ml.tenant_id = b.tenant_id AND ml.business_id = b.id AND ml.status IN ('verified', 'active', 'approved')
      ORDER BY ml.is_primary DESC, ml.created_at DESC
      LIMIT 1
    ) masonic_link ON true
    WHERE b.tenant_id = v_tenant_id
      AND b.is_active = true
      AND b.publication_status = 'published'

      AND (
        p_slugs IS NULL 
        OR CARDINALITY(p_slugs) = 0 
        OR lower(b.slug) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_slugs) x))
      )
      AND (
        v_query IS NULL 
        OR public._normalize_search(b.name) LIKE '%' || public._normalize_search(v_query) || '%' 
        OR public._normalize_search(b.description) LIKE '%' || public._normalize_search(v_query) || '%'
        OR public._normalize_search(c.name) LIKE '%' || public._normalize_search(v_query) || '%'
        OR lower(b.slug) = lower(v_query)
        OR lower(b.slug) LIKE '%' || lower(v_query) || '%'
        OR EXISTS (
          SELECT 1 FROM public.business_responsibles br_q
          WHERE br_q.business_id = b.id
            AND (
              public._normalize_search(br_q.name) LIKE '%' || public._normalize_search(v_query) || '%'
              OR public._normalize_search(COALESCE(br_q.community_label, '')) LIKE '%' || public._normalize_search(v_query) || '%'
            )
        )
        OR EXISTS (
          SELECT 1 FROM public.business_masonic_links bml_q
          WHERE bml_q.business_id = b.id
            AND public._normalize_search(COALESCE(bml_q.reference_mason_name, '')) LIKE '%' || public._normalize_search(v_query) || '%'
        )
        -- STAGE2A_BS_Q_START
        OR EXISTS (
          SELECT 1 FROM public.business_services bs_q
          WHERE bs_q.business_id = b.id
            AND bs_q.tenant_id = b.tenant_id
            AND bs_q.is_active = true
            AND (
              public._normalize_search(bs_q.name) LIKE '%' || public._normalize_search(v_query) || '%'
              OR public._normalize_search(COALESCE(bs_q.description, '')) LIKE '%' || public._normalize_search(v_query) || '%'
            )
        )
        -- STAGE2A_BS_Q_END
      )
      AND (v_state IS NULL OR lower(bl.state) = lower(v_state))
      AND (v_city IS NULL OR lower(bl.city) = lower(v_city))
      AND (v_category_slug IS NULL OR c.slug = v_category_slug)
      AND (v_verified IS NOT TRUE OR public._business_is_registration_verified(b.tenant_id, b.id) = true)
      AND (v_has_benefits IS NOT TRUE OR ben.id IS NOT NULL)
      AND (
        p_max_distance_km IS NULL OR p_user_lat IS NULL OR p_user_lng IS NULL
        OR (
          bl.latitude IS NOT NULL AND bl.longitude IS NOT NULL
          AND 6371 * acos(
            LEAST(1.0, GREATEST(-1.0,
              cos(radians(p_user_lat)) * cos(radians(bl.latitude)) *
              cos(radians(bl.longitude) - radians(p_user_lng)) +
              sin(radians(p_user_lat)) * sin(radians(bl.latitude))
            ))
          ) <= p_max_distance_km
        )
      )
      AND (
        p_relationships IS NULL 
        OR CARDINALITY(p_relationships) = 0
        OR COALESCE((
          SELECT CASE
            WHEN lower(br_f.community_label) LIKE '%cunhada%' THEN 'cunhada'
            WHEN lower(br_f.community_label) LIKE '%sobrinh%' THEN 'sobrinho'
            ELSE 'macom'
          END
          FROM public.business_responsibles br_f
          WHERE br_f.business_id = b.id
          LIMIT 1
        ), 'macom') = ANY(ARRAY(SELECT lower(x) FROM unnest(p_relationships) x))
      )
      AND (
        p_plans IS NULL 
        OR CARDINALITY(p_plans) = 0
        OR lower(COALESCE(effective_plan.plan_code, b.plan_tier, 'esquadro')) = ANY(ARRAY(SELECT lower(x) FROM unnest(p_plans) x))
      )
      AND (
        p_recognitions IS NULL 
        OR CARDINALITY(p_recognitions) = 0
        OR (
          ('pedra_fundamental' = ANY(p_recognitions) AND COALESCE(recs.has_pedra, false))
          OR ('coluna_de_honra' = ANY(p_recognitions) AND COALESCE(recs.has_coluna, false))
        )
      )
  )
  SELECT COALESCE(jsonb_agg(item_json), '[]'::jsonb)
  INTO v_items
  FROM (
    SELECT 
      jsonb_build_object(
        'id', id,
        'slug', slug,
        'name', name,
        'short_description', short_description,
        'logo_url', logo_url,
        'cover_url', cover_url,
        'category_name', category_name,
        'category_slug', category_slug,
        'city', city,
        'state', state,
        'latitude', latitude,
        'longitude', longitude,
        'distance_km', CASE WHEN distance_km IS NOT NULL THEN ROUND(distance_km::numeric, 1) ELSE NULL END,
        'is_verified', is_verified, 'views_count', COALESCE(views_count, 0),
        'effective_plan_code', plan_code,
        'plan_code', plan_code,
        'recognitions', recognitions,
        'is_founder', is_founder,
        'is_pedra_fundamental', is_pedra_fundamental,
        'masonic_connection', (
          CASE 
            WHEN masonic_link_type IS NOT NULL THEN
              jsonb_build_object(
                'type', masonic_link_type,
                'lodge_name', masonic_lodge_name
              )
            ELSE NULL
          END
        )
      ) AS item_json
    FROM filtered_data
    ORDER BY
      CASE WHEN v_sort = 'distance' THEN distance_km END ASC NULLS LAST,
      CASE WHEN v_sort = 'name_asc' OR v_sort = 'name' THEN name END ASC,
      CASE WHEN v_sort = 'name_desc' THEN name END DESC,
      CASE WHEN v_sort = 'recent' THEN created_at END DESC,
      CASE WHEN v_query IS NOT NULL AND v_sort = 'relevance' THEN relevance_score END ASC,
      is_pedra_fundamental DESC,
      is_founder DESC,
      CASE lower(plan_code)
        WHEN 'acacia' THEN 3
        WHEN 'ouro' THEN 3
        WHEN 'compasso' THEN 2
        WHEN 'prata' THEN 2
        ELSE 1
      END DESC,
      name ASC
    LIMIT v_page_size OFFSET v_offset
  ) sub;

  RETURN jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'page', v_page,
    'page_size', v_page_size,
    'total_pages', v_total_pages,
    'has_next_page', (v_page < v_total_pages),
    'has_previous_page', (v_page > 1)
  );
END;
$legacy_stage2a$, E'\r\n', E'\n');
  END IF;

  IF md5(v_target) <> v_expected OR
    (length(v_definition) - length(replace(v_definition, v_original, ''))) <> length(v_original) THEN
    RAISE EXCEPTION 'Busca 259 (rollback): corpo inválido ou substituição ambígua';
  END IF;

  EXECUTE replace(v_definition, v_original, v_target);
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = v_oid AND p.prosrc = v_target AND (to_jsonb(p) - 'prosrc') = v_metadata
  ) THEN
    RAISE EXCEPTION 'Busca 259 (rollback): corpo ou metadados divergentes';
  END IF;
  PERFORM pg_notify('pgrst', 'reload schema');
END
$gate2ar$;
