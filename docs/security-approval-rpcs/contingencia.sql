-- Contingência após a contração: manter o wrapper com verificação interna.
-- Nunca restaurar o código original da 092 nem reabrir a publicação de um parâmetro.
BEGIN;
GRANT EXECUTE ON FUNCTION public.get_admin_approval_dossier_360(uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
