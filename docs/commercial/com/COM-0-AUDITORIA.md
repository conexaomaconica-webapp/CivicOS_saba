# COM-0 — Auditoria técnica e arquitetura

**Status:** GO para inspeção e documentação; NO-GO para alterações funcionais/produção.  
**Objetivo:** descobrir o estado real e evitar duplicação do CRM, expansão e representantes.

## 1. Pré-flight e limites
1. Localizar o repositório Conexão Maçônica / saas-platform; confirmar que não é outro projeto. Ler AGENTS.md, RTK.md se existir, README e docs/ aplicáveis. Respeitar padrões e hierarquia local.
2. Em terminal PowerShell, registrar saída sanitizada de comandos somente leitura:
   - git rev-parse --show-toplevel
   - git status --short --branch
   - git branch --show-current
   - git log -1 --oneline
   - git worktree list --porcelain
   - git branch -a -vv
   - git log --all --oneline --grep="GATE-1C" (e termos equivalentes)
   - git diff --stat; git diff --cached --stat
   - listar supabase/migrations e rollbacks, package.json, lockfile, configurações de testes e docs.
3. Registrar commit SHA e branch de cada evidência. Refs remotas locais podem estar desatualizadas; não afirmar estado remoto/deploy como fato. Se necessário sincronizar refs ou consultar banco remoto, solicitar autorização separada e explicitar o motivo; nada de credenciais em saídas.
4. Não editar worktrees existentes nem limpar, resetar, stash, checkout, rebase, merge ou alterar branches preexistentes. Relatórios apenas em pasta de auditoria independente ou, se comprovadamente seguro e conforme autorização local, branch/worktree nova exclusivamente documental a partir da base identificada. Nome sugerido feature/com-0-audit; não assumir disponibilidade. Se houver conflito, parar.
5. Sem alterações de código, schemas, migrations, seeds, feature flags, cron, integrações, pagamentos, permissões ou produção. Sem push/deploy. Não rodar scripts cujo efeito externo não esteja verificado. Testes só com fixtures/ambiente local descartável, sem credenciais de produção e sem mutação real; se indisponíveis, registrar não executado. Não reservar número de migration.

## 2. Inventário obrigatório
| Domínio | Investigar | Evidência esperada |
|---|---|---|
| Representantes | Gate 1C/1C.1, docs, commits, branch, rota, UI, convite, atribuição automática, percentuais, estado de testes | arquivo:linha/commit, provas de implementação e lacunas |
| Expansão | /expansao, flag EXPANSION_LANDING_ENABLED se existente, candidaturas, aprovação, território, QR/indicação | rastrear candidatura até perfil, eventos e dados |
| Portal do Anunciante | PORTAL-0..10, /anunciar, flag ADVERTISE_LANDING_ENABLED se existente, titularidade, verificação, análise, contrato, checkout, ativação | fluxo real e estados, autoridade de cada transição |
| CRM e cadastro | leads vs empresas ativas, importadores XLSX/CSV, Smart Import, busca, agenda, auditoria | entidades e componentes reaproveitáveis, duplicidades |
| Segurança | autenticação, perfis, master, tenant admins, RLS, RPCs/service role, políticas permissivas/restritivas, grants e guards | matriz de autoridade atual e ameaças |
| Financeiro | planos, Asaas ou gateway atual, webhooks, recebíveis, parcelas, reembolso/chargeback, atribuição comercial, comissões existentes | fonte canônica, identidade de evento, risco de duplicidade |
| Operação | flags, jobs, logs, notificações, testes, CI, configuração local | baseline e dependências (sem expor segredos) |

Identificar presença/ausência e estado por item: comprovado localmente, comprovado remoto autorizado, incompleto, legado, não encontrado ou não verificável. Não presumir Gate 1C.1 publicado. Cruzar histórico das migrations com branches, conflitos numéricos e rollbacks; só propor caminho incremental após confronto.

## 3. Análises de arquitetura
- Mapear modelo atual (ERD e fluxos), fontes canônicas, fronteiras e interfaces. Propor reuso/adaptação/substituição com justificativa por entidade.
- Isolamento multi-tenant e regional: distinguir master global ativo de admin local; verificar RLS/guards; não confiar em filtros de UI nem actor enviado pelo cliente. Identificar riscos de acesso por IDs diretos, serviços privilegiados e cross-region.
- Avaliar identidade empresarial, dedup conservador, conflito concorrente de reserva e importação idempotente, histórico e regras vencidas em tempo real.
- Identificar semântica de pagamentos; eventos fidedignos, ledger idempotente, regras existentes e possibilidade de modo simulação sem efeitos.
- Propor roadmap exequível com dependências, feature flags (nomes sujeitos ao padrão real), testes, migrações futuras, estratégia de rollback e backfill auditado.
- Propor limites claros entre área territorial e tenant; internacionalização de identificadores, moedas, localização e contratos sem ativar países.

## 4. Entregáveis do agente
Na pasta documental definida conforme convenções do repo:
- COM-0-RELATORIO.md: diagnóstico, escopo, branch/worktree/HEAD, ambiente e inventário com evidências; matriz existente/reuso/lacuna.
- COM-0-ARQUITETURA.md: diagrama Mermaid ou texto, fontes canônicas, modelo preliminar com cardinalidades, fronteiras de transação, políticas, flags, eventos e riscos.
- COM-0-MATRIZ-SEGURANCA.md: atores, papéis, escopos, operações, controles atuais/lacunas, casos de teste.
- COM-0-PLANO-GATES.md: sequência revisada, dependências, arquivos e alterações futuras estimadas, plano de migrations sem numeração, critérios de aceitação/rollback por gate.
- COM-0-EVIDENCIAS.md: comandos relevantes, data, SHA, artefatos e resultado de testes, se realizados; mascarar contatos, CNPJ/CPF, chaves, tokens e URLs sensíveis.
- COM-0-PARECER.md: GO / GO condicionado / NO-GO para COM-1 com bloqueios, decisões pendentes, responsável, impacto, próximo passo. Não iniciar COM-1.

## 5. Critérios de aceite
[ ] AGENTS/RTK/docs observados; branches/worktrees e situação local evidenciadas.
[ ] Gate 1C/1C.1 e dependências auditados ou indisponibilidade comprovada.
[ ] Fontes canônicas de identidades, contrato e recebimentos mapeadas.
[ ] Invariantes 7/30 dias, histórico, transição e territorialidade refletidos na arquitetura.
[ ] Simulação isolada de financeiro real e política de não retroatividade definida.
[ ] Matriz de acesso e plano de testes negativos/concorrência/idempotência.
[ ] Roadmap revisado sem duplicação e sem números fictícios de migration.
[ ] Nenhum efeito funcional ou externo; mudanças documentais isoladas e relatadas.

Decisões pendentes de COM-0: gate/base/worktree real; fonte canônica; tecnologia de importação e jobs; critérios exatos de evolução e autoridade de prorrogação; marco D06; permissões excepcionais; condições financeiras, jurídicas e internacionais. A aprovação do COM-0 não aprova produção.
