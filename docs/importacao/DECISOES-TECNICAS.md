# Decisões Técnicas Autônomas — Central de Importação Inteligente

Registro cronológico das decisões técnicas tomadas entre IMP-3 e IMP-8 na branch `feature/advertiser-smart-import`.

---

## DT-01 — Reutilização das Server Actions e Serviços Existentes vs Novas Rotas Diretas (IMP-3)
- **Problema:** Garantir que a importação em lote de Logomarca, Capa, Galeria e Certificações aplique exatamente as mesmas validações, limites de Storage, cotas de plano e políticas multi-tenant do cadastro manual.
- **Alternativas consideradas:**
  1. Escrever diretamente nas tabelas `businesses`, `business_media` e `business_certifications` em novas queries.
  2. Orquestrar no servidor via `smart-import-server-validation.ts` + `smart-import-media-service.ts` reutilizando `uploadAdminBusinessAssetAction`, `manageAdminMediaAction` e `uploadAdminBusinessCertificationAction`.
- **Solução escolhida:** Alternativa 2, mantendo uma camada explícita de pré-validação no servidor (`assertPlatformAdminAccess()`, `isAdvertiserSmartImportEnabled()`, verificação de `tenant_id`, plano vigente, cota disponível e deduplicação SHA-256) antes de delegar às actions canônicas.
- **Justificativa:** Zero divergência com o cadastro manual, preservação integral das trilhas de auditoria (`admin_audit_logs`) e limpeza compensatória de Storage já testada.
- **Rollback:** Desativação imediata via `ADVERTISER_SMART_IMPORT_ENABLED=false` ou reversão dos arquivos em `src/lib/import/` e `src/app/actions/smart-import.ts`.

## DT-02 — Controle de Concorrência e Ordem Determinística no Executor (IMP-3)
- **Problema:** Uploads paralelos simultâneos podem disputar a última vaga da cota de Galeria ou alterar a ordem definida pelo administrador.
- **Solução escolhida:** Execução sequencial controlada por item (`concurrency = 1`) no executor cliente, com rechecagem de cota no servidor imediatamente antes de cada gravação.
- **Limitação conhecida:** Sem fila persistente em banco antes de IMP-6, uma queda abrupta de aba durante um lote exige que o administrador reabra o prontuário; itens já persistidos são preservados e certificações são deduplicadas por SHA-256.

## DT-03 — Benefícios Incompletos em Rascunho e Mapeamento de Serviços (IMP-4)
- **Problema:** Benefícios importados de pastas locais frequentemente possuem apenas título ou texto preliminar, sem regras ou desconto validados; além disso, `business_services` utiliza coluna `name`, enquanto `business_benefits` utiliza `title`.
- **Solução escolhida:** Reutilizar `manageAdminServiceAction` (`name`) e `manageAdminBenefitAction` (`title`), forçando `is_active: false` (rascunho) quando o benefício não tem descrição nem `discount_percentage` > 0, ou quando o administrador não marca "Publicar imediatamente".
- **Justificativa:** Evita publicação acidental de benefícios vazios na vitrine pública e preserva 100% das regras comerciais e cotas de `plan_entitlements`.

## DT-04 — Mitigação de Segurança e Allowlist na Leitura de Planilha Excel (IMP-5)
- **Problema:** A dependência `xlsx@0.18.5` possui alertas conhecidos de parsing em arquivos não confiáveis, e planilhas externas podem conter colunas sensíveis (`plan_tier`, `tenant_id`, `publication_status`) ou células vazias.
- **Solução escolhida:** Restringir tamanho (`<= 1 MB`), linhas (`sheetRows: 50`), desabilitar fórmulas/HTML (`cellFormula: false`, `cellHTML: false`), aplicar allowlist estrita tanto no parser quanto no servidor (`sanitizeBusinessDetailsPayload`) e ignorar células vazias para nunca apagar dados já preenchidos.

## DT-05 — Histórico Não-Bloqueante e Migration Candidata Isolada (IMP-6)
- **Problema:** O ambiente de produção não pode receber migrations antes da aprovação final, mas o fluxo de importação já precisa registrar histórico quando a tabela `business_import_jobs` existir.
- **Solução escolhida:** Criar a migration candidata `271_business_import_jobs.sql` (com rollback em `rollbacks/271_business_import_jobs.rollback.sql`) e tratar erros de tabela ausente (`42P01` / schema cache) de forma graciosa em `smart-import-history-service.ts`, preservando o sucesso da importação.

## DT-06 — Substituição de `xlsx@0.18.5` por Leitor/Gerador OOXML + CSV Nativo (IMP-9)
- **Problema:** `xlsx@0.18.5` possui CVEs conhecidos (`CVE-2023-30533` e `CVE-2024-22363`) sem correção no registro público npm.
- **Solução escolhida:** Remover `xlsx` do módulo de importação inteligente e implementar leitor/gerador OOXML + CSV nativo com limites rígidos contra ZIP bomb, bloqueio de macros/XXE/fórmulas e feature flag independente `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED`, mantendo `/admin/lojas/importar` intacto sem regressão.

## DT-07 — Locks Transacionais Atômicos e Idempotência Persistente (`272`, IMP-9)
- **Problema:** Validações de cota em memória antes do insert permitem ultrapassagem sob concorrência; histórico pós-lote não garante idempotência.
- **Solução escolhida:** Migration aditiva `272_smart_import_concurrency_idempotency.sql` com `enforce_business_quota_atomic()` (`pg_advisory_xact_lock`), `business_import_operations` (`UNIQUE(tenant_id, business_id, idempotency_key)`), RLS com escopo de tenant (`has_smart_import_admin_access`) e limpeza compensatória exclusiva de objetos Storage recém-criados em caso de falha de persistência.

## DT-08 — Alinhamento Canônico Pós-Migration 272 (`273`, IMP-9B)
- **Problema:** Após aplicação manual da `272` pelo responsável, a auditoria identificou 3 divergências entre `enforce_business_quota_atomic()` e a arquitetura canônica (`044` / `plans-service.ts`): `feature_code`s distintos, exigência de `'diamante'` em vez de `'ouro'` para certificações do Plano Acácia e contagem de benefícios em rascunho (`is_active = false`).
- **Solução escolhida:** Criar a migration corretiva aditiva `273_fix_smart_import_quota_alignment.sql` (sem editar `271` ou `272`) e manter `ADVERTISER_SMART_IMPORT_EXCEL_ENABLED=false` na fase inicial de publicação.

## DT-09 — Bloqueio de Laboratório em Produção e Allowlist de Piloto no Servidor (IMP-10)
- **Problema:** Uma feature flag global não restringe o piloto a um único anunciante/admin, e a rota `/visual-lab/smart-import` não deveria ficar acessível em produção quando o piloto estiver ativo.
- **Solução escolhida:** Bloquear `/visual-lab/smart-import` com `notFound()` sempre que `process.env.NODE_ENV === 'production'` e adicionar `isSmartImportAllowedForPilot({ businessId, userId })` validado tanto na UI quanto em `verifySmartImportBusinessContext()` via `ADVERTISER_SMART_IMPORT_PILOT_BUSINESS_IDS` e `ADVERTISER_SMART_IMPORT_PILOT_USER_IDS`.







