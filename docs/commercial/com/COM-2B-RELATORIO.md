# COM-2B — Relatório de Homologação (Carteira Compartilhada e Central de Prospecção)

**Data:** 25/12/2026  
**Worktree / Branch:** `F:\projetos\saas-platform-com-2a` • `feature/com-2b-commercial-portfolio` (base `a5ee9e2`, checkpoints COM-1 `1f5a045` e COM-2A `a5ee9e2` preservados)  
**Restrições respeitadas:** Sem push, sem merge, sem deploy, sem migration remota, sem subagentes, produção permanece NO-GO.

---

## 1. Verificação Complementar do COM-2A (Honesta e Documentada)
- **Efetivamente implementado e validado em `a5ee9e2`:**
  - Parsing seguro XLSX e CSV (`raw: true`, `cellFormula: false`, limites 10 MB / 2.000 linhas), preservação de zeros iniciais, seleção de abas, auto-detecção + mapeamento manual de cabeçalhos, pré-visualização sem gravação, revalidação server-side, idempotência por lote (`UNIQUE (tenant_id, idempotency_key)`), guarda cross-tenant em PostgreSQL (`PGlite`), sanitização contra CSV injection, histórico de visitas anteriores como `pending_validation`, feature flag OFF por padrão e ausência de criação de anunciantes/proteções/comissões.
- **Pendências menores do COM-2A (não bloqueiam COM-2B, registradas para iteração futura):**
  - Upload simultâneo de múltiplos arquivos na mesma tela (hoje processa 1 arquivo por vez com seleção de múltiplas abas).
  - Botão dedicado na UI para reprocessar linhas com `decision = 'error'` de lotes anteriores.

---

## 2. Arquitetura COM-2B e Reaproveitamento
- **Zero nova migration necessária:** reutiliza integralmente `commercial_leads`, `commercial_lead_activities`, `commercial_territories`, `commercial_territory_memberships`, `commercial_import_batches`, `commercial_import_rows` e `businesses`.
- **Autorização:** papéis e vínculos reais (`master`, `commercial_access_grants` e `commercial_territory_memberships` vigentes) — nenhum nome pessoal hardcoded no código.
- **Arquivos criados:**
  - `apps/web/src/lib/commercial/portfolio-domain.ts`
  - `apps/web/src/lib/commercial/portfolio-service.ts`
  - `apps/web/src/app/comercial/carteira/page.tsx`
  - `apps/web/src/app/comercial/carteira/carteira-client.tsx`
  - `apps/web/src/lib/commercial/__tests__/com-2b-commercial-portfolio.test.ts`
  - `docs/commercial/com/COM-2B-RELATORIO.md`
- **Rota implementada:** `/comercial/carteira` (protegida por `FEATURE_COM_CRM_PORTFOLIO_ENABLED`, OFF por padrão).

---

## 3. Funcionalidades Entregues no COM-2B
- Dashboard resumido com 5 indicadores reais (Total na carteira, Não atribuídas, Visitas pendentes de validação, Anunciantes existentes, Revisão de duplicidade).
- Visualização **Tabela** e **Kanban** alternáveis.
- Busca, filtros (cidade, etapa do funil, disponibilidade comercial, atribuição) e paginação no servidor (máx. 100/página).
- Ficha individual da oportunidade isolada por `tenant_id` e `territory_id` autorizado, exibindo histórico de importação, visitas pendentes de validação e atividades comerciais.
- Exportação CSV autorizada e protegida contra CSV injection.

---

## 4. Comandos PowerShell para Validação Local
```powershell
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web exec vitest run src/lib/commercial/__tests__/com-2b-commercial-portfolio.test.ts src/lib/commercial/__tests__/com-2a-commercial-import.test.ts src/lib/commercial/__tests__/com-1-territorial-foundation.test.ts
pnpm --dir "F:\projetos\saas-platform-com-2a" --filter web typecheck
```

---

## 5. Parecer Final
- **Checkpoint local (`feature/com-2b-commercial-portfolio`):** **GO**.
- **Iniciar Gate `COM-2C` (Atribuições e transferências com locks transacionais):** **GO CONDICIONADO** à autorização expressa de Eduardo.
- **Produção / Migration remota / Política financeira nova:** permanecem **NO-GO**.

