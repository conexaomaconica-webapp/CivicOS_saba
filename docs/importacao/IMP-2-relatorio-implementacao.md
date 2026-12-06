# IMP-2 — Relatório de Implementação: Classificação Inteligente e Validação Local

**Branch:** `feature/advertiser-smart-import`  
**Worktree:** `F:/projetos/saas-platform-smart-import`  
**Commit base:** `e4aaa9a`  
**Feature Flag:** `ADVERTISER_SMART_IMPORT_ENABLED` (desativada por padrão)  
**Status:** Implementado, testado e homologado localmente. **Produção: NO-GO.**

---

## 1. Resumo Executivo

A etapa **IMP-2** transformou a leitura inicial de pastas (`IMP-1`) em um motor modular de classificação contextual, validação binária de arquivos, leitura de dimensões de imagem, detecção de duplicidades por SHA-256, conferência preliminar de cotas do Prontuário 360 e geração do `LocalImportPlan` estruturado — executando **100% localmente no navegador**, sem upload para o Supabase Storage, sem escrita no banco e sem alterações no cadastro manual.

---

## 2. Arquivos Criados e Modificados

### Criados (`apps/web/src/lib/import/` e `test/`)
- [smart-import-types.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/smart-import-types.ts): Tipos explícitos para categorias, validação, propostas de Serviços/Benefícios, cotas e `LocalImportPlan`.
- [folder-classifier.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/folder-classifier.ts): Normalização de tokens (acentos, caixa, espaços, hífens e underscores), tabela explícita de categorias, classificação contextual hierárquica e filtro de arquivos do sistema (`.DS_Store`, `Thumbs.db`, `LEIA-ME.txt`).
- [file-validator.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/file-validator.ts): Validação por assinatura binária (PNG, JPEG, WebP), bloqueio de SVG/HTML/executáveis, limites por categoria (`2 MB` certificações, `5 MB` logo/capa/galeria, `10 MB` serviços), leitura segura de `.txt` (`64 KB`, sanitização HTML/controle), validação sintática `https://` em `Vídeos/` e sinalização de `.xlsx` em `Dados/` para `IMP-5`.
- [image-metadata.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/image-metadata.ts): Leitura de largura, altura, proporção, orientação e compatibilidade de capa única com `AbortSignal` e `URL.revokeObjectURL()`.
- [duplicate-detector.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/duplicate-detector.ts): Hash SHA-256 via WebCrypto distinguindo duplicidade na mesma categoria vs entre categorias diferentes.
- [import-plan.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/lib/import/import-plan.ts): Orquestrador com concorrência controlada (`4` workers), agrupamento de Serviços e Benefícios por subpasta, consulta de cotas do `ExistingBusinessContext` e `buildLocalImportPlan`.
- [smart-import-imp2.test.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/test/smart-import-imp2.test.tsx): Testes automatizados de classificação, validação, duplicidades, seleção, reclassificação, cancelamento e ausência de persistência.

### Modificados
- [SmartImportModal.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/components/admin/import/SmartImportModal.tsx): Experiência em 4 etapas (Seleção -> Análise cancelável -> Revisão agrupada recolhível -> Resumo preparado), fundo quadriculado/claro/escuro em Logomarca, seleção única de Capa/Logomarca, reordenação e seleção em massa na Galeria, edição local de Serviços/Benefícios e reclassificação manual em *Arquivos não classificados*.
- [company-360-client.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/app/admin/empresas/%5Bid%5D/company-360-client.tsx): Repasse somente-leitura de `existingContext` (`plan_code`, `entitlements` e contagens atuais) para `<SmartImportModal />`.
- [smart-import-imp1.test.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/test/smart-import-imp1.test.tsx): Adequação do helper de bytes PNG/WebP e da mensagem de análise concluída.

---

## 3. Complementação das Evidências de IMP-1

- **Validação independente do ZIP (`Expand-Archive` Windows):** extração validada preservando todas as pastas vazias (`Logomarca`, `Capa`, `Galeria`, `Serviços`, `Serviços/01 - Nome do serviço`, `Serviços/02 - Nome do serviço`, `Certificações`, `Benefícios`, `Benefícios/01 - Nome do benefício`, `Vídeos`, `Dados`) e `LEIA-ME.txt`.
- **Lint (`eslint`):** `src/lib/import`, `src/components/admin/import` e `src/app/api/admin/import` com **0 erros e 0 warnings**.

---

## 4. Resultados de Testes, Typecheck e Build

- **`pnpm --filter web typecheck` (`tsc --noEmit`):** 0 erros.
- **`eslint` nos módulos de importação:** 0 erros, 0 warnings.
- **`vitest run` (`smart-import-imp1.test.tsx`, `smart-import-imp2.test.tsx`, `business-certifications.test.tsx`):** 3 arquivos, **16/16 testes passando** (6 de IMP-1, 5 de IMP-2, 5 de regressão).
- **`pnpm --filter web build`:** concluído com código 0.

---

## 5. Evidências Visuais (Playwright)

- Topo da revisão (Logomarca com fundo quadriculado e Capa): [01-revisao-topo-desktop.png](file:///F:/projetos/saas-platform-smart-import/docs/importacao/evidencias/imp-2/01-revisao-topo-desktop.png)
- Revisão intermediária (Galeria e Serviços): [02-revisao-categorias-meio-desktop.png](file:///F:/projetos/saas-platform-smart-import/docs/importacao/evidencias/imp-2/02-revisao-categorias-meio-desktop.png)
- Revisão final (Certificações, Benefícios, Não classificados e Incompatíveis): [03-revisao-categorias-fim-desktop.png](file:///F:/projetos/saas-platform-smart-import/docs/importacao/evidencias/imp-2/03-revisao-categorias-fim-desktop.png)
- Resumo do plano local e cotas: [04-resumo-final-desktop.png](file:///F:/projetos/saas-platform-smart-import/docs/importacao/evidencias/imp-2/04-resumo-final-desktop.png)
- Revisão em Mobile (390×844): [05-revisao-mobile-390.png](file:///F:/projetos/saas-platform-smart-import/docs/importacao/evidencias/imp-2/05-revisao-mobile-390.png)

---

## 6. Limitações, Pendências e Recomendação

- **Limitações atuais (escopo de IMP-2):** nenhuma persistência em banco, nenhum upload para o Storage e nenhuma leitura de `.xlsx` (previstos para IMP-3, IMP-4 e IMP-5).
- **Recomendação:** **GO para IMP-3** (upload real de mídias reutilizando os serviços existentes e validação de cotas no servidor). **Produção permanece NO-GO.**

