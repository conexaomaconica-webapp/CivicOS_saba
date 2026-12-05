# Relatório de Implementação — IMP-5: Importação de Dados Cadastrais (Excel)

- **Data:** 2026-12-05
- **Branch:** `feature/advertiser-smart-import`
- **Worktree:** `F:/projetos/saas-platform-smart-import`
- **Status:** Concluída localmente (Produção: NO-GO)

## 1. Entregas Realizadas

1. **Parser e Sanitizador Seguro (`apps/web/src/lib/import/smart-import-excel.ts`):**
   - Leitura com `xlsx@0.18.5` com mitigação explícita: limite de 1 MB (`MAX_EXCEL_FILE_BYTES`), máximo de 50 linhas (`sheetRows: 50`), `cellFormula: false` e `cellHTML: false`.
   - Suporte a layout vertical (`Campo | Valor`) e horizontal (cabeçalho na linha 1 + dados na linha 2).
   - **Allowlist estrita** de 27 campos cadastrais e de SEO (`name`, `legal_name`, `cnpj_cpf`, `short_description`, `description`, `search_keywords`, contatos, endereço, responsável, `seo_title` e `seo_description`).
   - **Bloqueio de campos protegidos:** `tenant_id`, `plan_tier`, `publication_status`, `is_active`, `subscriptions`, `slug`, `id`, `business_id`, `user_id` e chaves de prototype pollution são ignorados e reportados na prévia.
   - **Proteção contra apagamento:** células vazias nunca sobrescrevem campos existentes.
2. **Template ZIP Atualizado (`apps/web/src/lib/import/zip-template.ts`):**
   - Inclusão automática de `Empresa Anunciante/Dados/dados-anunciante.xlsx` gerado dinamicamente no download do kit ZIP.
3. **Persistência Segura (`apps/web/src/lib/import/smart-import-details-service.ts` + `apps/web/src/app/actions/smart-import.ts`):**
   - `importAdminBusinessDetailsFromSheetAction` revalida a allowlist no servidor e delega às actions canônicas `updateAdminBusinessDetailsAction` e `updateAdminBusinessSeoAction` (preservando `seo_og_image_url` e `seo_indexable`).
4. **Prévia e Seleção no Modal (`apps/web/src/components/admin/import/SmartImportModal.tsx`):**
   - Exibição dos campos extraídos da planilha na aba `Dados cadastrais`, com seleção individual por checkbox e alerta de colunas protegidas ignoradas.

## 2. Validação Executada

- `pnpm --filter web typecheck` (`tsc --noEmit`): **0 erros**
- `eslint src/lib/import src/app/actions/smart-import.ts src/components/admin/import`: **0 erros e 0 avisos**
- `vitest run test/smart-import-imp1.test.tsx test/smart-import-imp2.test.tsx test/smart-import-imp3.test.tsx test/smart-import-imp4.test.tsx test/smart-import-imp5.test.tsx test/business-certifications.test.tsx`: **6 arquivos, 30/30 testes aprovados**

