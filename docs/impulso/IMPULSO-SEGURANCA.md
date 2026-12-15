# IMPULSO — Segurança e Isolamento

1. **Row Level Security (RLS):**
   - Habilitada em `business_rotation_settings`, `business_rotation_cycles`, `business_rotation_items` e `business_rotation_history`.
   - `REVOKE ALL ... FROM anon` nas 4 tabelas.
   - Políticas de `authenticated` restritas via `public.has_tenant_admin_access(tenant_id)` (Migration 210).
2. **Zero Exposição Pública de Dados Internos:**
   - `public_businesses_search` retorna apenas campos públicos de exibição e `rotation_cycle_id`.
   - `internal_score`, `score_breakdown`, pesos administrativos e histórico de auditoria nunca são expostos em endpoints públicos.
3. **Validação Server-Side & Auditoria:**
   - `smart-rotation-service.ts` valida sessão e papel administrativo (`isPlatformAdminRole` / `tenant_members`) antes de qualquer leitura ou escrita.
   - Alterações e gerações manuais são registradas em `admin_audit_logs` (`ROTATION_SETTINGS_UPDATED`, `ROTATION_CYCLE_FORCED`).
4. **Falha Segura:**
   - `ensure_business_rotation_cycle` possui `EXCEPTION WHEN OTHERS THEN RETURN NULL`, garantindo que qualquer erro interno faça fallback seguro para a ordenação original sem interromper a listagem pública.

