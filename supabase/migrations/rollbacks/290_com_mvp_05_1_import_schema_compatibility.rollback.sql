-- Operational rollback: disable CRM flag and redeploy previous code first.
-- Preserve added fields and all prospect/import history; no destructive DROP COLUMN.
BEGIN;
DROP FUNCTION IF EXISTS public.commercial_import_create_lead(uuid,uuid,uuid,jsonb,jsonb);
NOTIFY pgrst, 'reload schema';
COMMIT;
