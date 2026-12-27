# COM-2A — Relatório de Homologação (Importação Comercial Inteligente)

**Data:** 25/12/2026  
**Worktree / Branch:** `F:\projetos\saas-platform-com-2a` • `feature/com-2a-commercial-import` (base `1f5a045`)  
**Restrições respeitadas:** Sem push, sem merge, sem deploy, sem migration remota, sem subagentes, feature flag OFF por padrão, produção permanece NO-GO.

---

## 1. Arquitetura Implementada e Reaproveitamento
- **Migration aditiva `283_com_commercial_import.sql` + rollback `283_com_commercial_import.rollback.sql`:** cria `commercial_import_batches` (com `UNIQUE (tenant_id, idempotency_key)`) e `commercial_import_rows` (com guarda cross-tenant `trg_commercial_import_rows_tenant_guard` e RLS estrito usando `is_commercial_territory_central_admin` e `is_active_commercial_territory_member` do COM-1).
- **Motor puro `commercial-import-domain.ts`:** reconhece todos os 25 campos comerciais (mínimo obrigatório: nome da empresa), preserva zeros iniciais, neutraliza CSV injection em exportações (`sanitizeCsvCell`), aplica deduplicação conservadora (match forte por documento fiscal completo preservando filiais distintas; match fraco por nome/cidade/telefone encaminhado para `pending_review` sem fusão automática) e gera planilha modelo CSV.
- **Server Actions `commercial-import-service.ts`:** protegidas por `isComCrmPortfolioEnvEnabled()` (OFF por padrão), `resolveStrictDomainTenantId` e permissão comercial/territorial; pré-visualização 100% somente leitura; gravação definitiva revalida no servidor com idempotência e registra visitas anteriores exclusivamente como `historical_visit_status = 'pending_validation'` (nunca cria anunciante ativo, reserva, proteção ou comissão).
- **Interface administrativa `/comercial/importacao`:** seleção de arquivo XLSX/CSV, seletor de abas, auto-detecção + mapeamento manual de colunas, contexto padrão, prévia com seleção por linha, confirmação explícita, histórico de lotes e download do modelo.

## 2. Arquivos Criados
- `supabase/migrations/283_com_commercial_import.sql`
- `supabase/migrations/rollbacks/283_com_commercial_import.rollback.sql`
- `apps/web/src/lib/commercial/commercial-import-domain.ts`
- `apps/web/src/lib/commercial/commercial-import-service.ts`
- `apps/web/src/app/comercial/importacao/page.tsx`
- `apps/web/src/app/comercial/importacao/importacao-client.tsx`
- `apps/web/src/lib/commercial/__tests__/com-2a-commercial-import.test.ts`
- `apps/web/src/lib/commercial/__tests__/com-2a-commercial-import-pglite.test.ts`
- `docs/commercial/com/COM-2A-RELATORIO.md`

## 3. Comandos PowerShell para Homologação Local
```powershell
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web exec vitest run src/lib/commercial/__tests__/com-2a-commercial-import.test.ts src/lib/commercial/__tests__/com-2a-commercial-import-pglite.test.ts
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web typecheck
```

## 4. Limitações e Pendências
- Capturas visuais em navegador da rota `/comercial/importacao` dependem de subir o servidor local com `FEATURE_COMMERCIAL_MODULE_ENABLED=true` e `FEATURE_COM_CRM_PORTFOLIO_ENABLED=true` após aplicação local da migration `283`.
- Reprocessamento em lote de falhas via UI e resolução de `pending_review` serão complementados na interface de carteira (`COM-2B`).

## 5. Parecer Final
- **Checkpoint local (`feature/com-2a-commercial-import`):** **GO** (após validação verde).
- **Iniciar Gate `COM-2B` (Carteira Compartilhada):** **GO CONDICIONADO** à autorização expressa de Eduardo.
- **Produção / Migration remota / Financeiro novo:** permanecem **NO-GO**.

