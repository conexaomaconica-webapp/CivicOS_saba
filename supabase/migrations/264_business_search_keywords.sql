-- ============================================================================
-- Migration 264: Palavras-chave de Busca Inteligente em public.businesses
-- ============================================================================
-- 1. Adiciona coluna `search_keywords TEXT` em `public.businesses` para
--    armazenar termos adicionais cadastrados no Prontuário 360.
-- 2. Atualiza cirurgicamente `public.public_businesses_search` (preservando
--    views_count da Migration 258 e relevância da Migration 259) para buscar
--    e ranquear por `search_keywords` tanto na Web quanto nos Apps Android/iOS.
-- ============================================================================

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS search_keywords TEXT;

COMMENT ON COLUMN public.businesses.search_keywords IS
  'Palavras-chave opcionais cadastradas no Prontuário 360 para ampliar o alcance da busca inteligente no Guia (Web, Android e iOS).';

DO $mig264$
DECLARE
  v_oid OID := to_regprocedure('public.public_businesses_search(text,text,text[],text,text,text,text,text[],text[],text[],boolean,boolean,numeric,numeric,numeric,text,integer,integer)');
  v_def TEXT;
  v_new TEXT;
BEGIN
  IF v_oid IS NULL THEN
    RETURN;
  END IF;

  v_def := pg_get_functiondef(v_oid);

  -- Se já possui names.keywords, não reaplica
  IF position('names.keywords' IN v_def) > 0 THEN
    RETURN;
  END IF;

  v_new := v_def;

  -- 1. Adiciona keywords e keyword_words na CTE LATERAL names
  v_new := replace(
    v_new,
    'public._normalize_search(b.description) AS description,',
    'public._normalize_search(b.description) AS description,' || E'\n             ' ||
    'public._normalize_search(b.search_keywords) AS keywords,' || E'\n             ' ||
    'regexp_replace(public._normalize_search(b.search_keywords), ''[^[:alnum:]]+'', '' '', ''g'') AS keyword_words,'
  );

  -- 2. Pontua match exato de palavra-chave no relevance_score (junto com service_match.exact_name)
  v_new := replace(
    v_new,
    'WHEN service_match.exact_name THEN 5',
    'WHEN service_match.exact_name OR strpos('' '' || names.keyword_words || '' '', '' '' || v_search || '' '') > 0 THEN 5'
  );

  -- 3. Pontua match parcial de palavra-chave no relevance_score (antes da descrição)
  v_new := replace(
    v_new,
    'WHEN service_match.partial_name OR service_match.description THEN 8',
    'WHEN service_match.partial_name OR service_match.description OR strpos(names.keywords, v_search) > 0 THEN 8'
  );

  -- 4. Inclui search_keywords no filtro WHERE
  v_new := replace(
    v_new,
    'OR strpos(names.description, v_search) > 0',
    'OR strpos(names.description, v_search) > 0' || E'\n        ' ||
    'OR strpos(names.keywords, v_search) > 0'
  );

  IF v_new <> v_def THEN
    EXECUTE v_new;
  END IF;
END;
$mig264$;

NOTIFY pgrst, 'reload schema';

