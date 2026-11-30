-- 262 - Accept canonical and legacy service-plan aliases.
-- Serialize migration and rollback under the same advisory lock.
DO $migration$
DECLARE
  v_signature CONSTANT text := 'public._trg_enforce_business_service_quota()';
  v_original CONSTANT text := 'cc7655642e71e5684086f85aaf13b53a';
  v_hardened_original CONSTANT text := '848880e57311f3d086398f5d31bce2a8';
  v_target CONSTANT text := '5e554bba3005398d0f657c2fcfe94a8d';
  v_oid oid;
  v_definition text;
  v_hash text;
BEGIN
  IF NOT pg_catalog.pg_try_advisory_xact_lock(262, 1) THEN
    RAISE EXCEPTION 'SERVICE_QUOTA_262_BUSY';
  END IF;
  v_oid := pg_catalog.to_regprocedure(v_signature);
  IF v_oid IS NULL THEN
    RAISE EXCEPTION 'SERVICE_QUOTA_262_MISSING_FUNCTION';
  END IF;

  v_definition := pg_catalog.pg_get_functiondef(v_oid);
  v_hash := pg_catalog.md5(v_definition);
  IF v_hash = v_target THEN RETURN; END IF;
  IF v_hash IS NULL OR v_hash NOT IN (v_original, v_hardened_original) THEN
    RAISE EXCEPTION 'SERVICE_QUOTA_262_UNEXPECTED_DEFINITION (%)', v_hash;
  END IF;

  -- Start from the verified catalog definition, including its body line endings.
  v_definition := pg_catalog.replace(v_definition,
    $old$WHEN v_effective_plan = 'ouro' THEN 25$old$,
    $new$WHEN v_effective_plan IN ('acacia', 'ouro') THEN 25$new$);
  v_definition := pg_catalog.replace(v_definition,
    $old$WHEN v_effective_plan = 'prata' THEN 10$old$,
    $new$WHEN v_effective_plan IN ('compasso', 'prata') THEN 10$new$);
  v_definition := pg_catalog.replace(v_definition,
    $old$WHEN v_effective_plan = 'bronze' THEN 3$old$,
    $new$WHEN v_effective_plan IN ('esquadro', 'bronze') THEN 3$new$);

  EXECUTE v_definition;
  ALTER FUNCTION public._trg_enforce_business_service_quota() SET search_path = '';

  IF pg_catalog.md5(pg_catalog.pg_get_functiondef(v_oid)) IS DISTINCT FROM v_target THEN
    RAISE EXCEPTION 'SERVICE_QUOTA_262_TARGET_MISMATCH';
  END IF;
END;
$migration$;
