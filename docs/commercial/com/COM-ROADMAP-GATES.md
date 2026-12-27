# COM — Gates e critérios de homologação

## 1. Sequência
| Gate | Escopo | Dependências e aceite |
|---|---|---|
| COM-0 | Auditoria e arquitetura | Documentos/evidências, riscos, fonte canônica, GO/NO-GO. Sem código. |
| COM-1 | Fundação comercial/territorial | Reuso de papéis/vínculos, tenant/território, estrutura internacional, flags off, RLS + testes negativos reais, compatibilidade legada. |
| COM-2A | Importação | XLSX/CSV, prévia/mapeamento, dedup/revisão, lote, reprocessamento, casos concorrentes, sem anunciante automático. |
| COM-2B | Carteira | Busca/paginação/filtros, tabela/Kanban, consulta mínima, estados separados. |
| COM-2C | Atribuições | Individual/em massa, assumir/transferir, colaboração e locks/transações. |
| COM-2D | Visitas | Mobile-first, hábitos de retorno, registro de outro sócio com autoria, histórico/ajustes. |
| COM-2E | Proteção | Reserva 7d, proteção 30d, evolução, transição histórica, liberação automática segura, concorrência e expiração. |
| COM-2F | Agenda e indicadores | Alertas segmentados, filtros, visitas e conversões, sem dados fictícios em produção. |
| COM-2G | Mapa/roteiro | Evolução posterior, consentimento/endereços e navegação; não bloqueia P0. |
| COM-3 | CRM expansão territorial | Candidaturas /expansao, origem, histórico, implantação e exclusividade com metas; preparar remuneração não ativa. |
| COM-4 | Integração contratação | Referência segura, contrato/checkout canônicos, eventos idempotentes, regressões PORTAL. |
| COM-5 | Portal comercial | Reaproveitar representante, painéis responsivos, carteira/equipe/metas, permissões e isolamento. |
| COM-6 | Motor de política | Versões/snapshots/validadores/simulador separado; nenhum lançamento financeiro real. |
| COM-7 | Comissões/repasses | Após aprovação: apuração por recebimento, estornos, conflitos, idempotência, autorização e conciliação. |
| COM-8 | Gestão financeira/societária | Após aprovação: despesas, reserva, remuneração operacional, ledger/fechamento por moeda e distribuição auditada. |
| COM-9 | Homologação ampliada e ativação territorial | Regressões, segurança, capacidade; países individualmente após validações de pagamentos, contratos, privacidade, operação e moeda. |

COM-2G pode seguir após P0. COM-3 pode avançar após COM-1 e interfaces compartilhadas do COM-2, desde que sem conflitos de branches/schema; COM-4 e COM-5 dependem do mapeamento real. COM-6 simulação pode ocorrer paralelamente após COM-1/4 conforme auditoria, sem ativar. Não romper numeração histórica de gates existentes; usar namespace COM- para este projeto.

## 2. Critérios de entrega por gate
- Base/branch/worktree e dependências validadas; implementar apenas gate autorizado, com diff/arquivos de escopo. Respeitar AGENTS/RTK/docs; não usar subagentes sem autorização.
- Plano de schema incremental compatível com banco, migrations numeradas somente após inspeção; rollback testado sem destruir dados preexistentes, plano de backup/restore, reexecução segura. Nunca reinstalar etapas anteriores indevidamente.
- Evidências de typecheck, lint, testes unitários, integração PostgreSQL/RLS/concorrência, E2E web/mobile quando aplicável, build, CI e regressões. Utilizar scripts reais verificados no package.json; se necessário comparar baseline para distinguir falhas preexistentes e novas. Falha não deve ser maquiada. Nenhum teste com dinheiro/PII real.
- UI com estados vazio/carregamento/erro, acesso por teclado, mobile e contraste; não inserir dados de demonstração como reais.
- Documentar testes/contagem e ambiente, decisão GO/NO-GO, impacto, flags, bloqueios, rollback, próximos passos. Documentar comandos PowerShell reais de aplicação local e validação quando houver patch; não presumir caminhos/número de migrations.
- Sempre exigir autorização separada para COM seguinte, push/merge, migration remota, deploy, ativação de política ou país. A cada disponibilização operacional, homologar local/preview isolado e autorização de release; usar fixtures e modo somente leitura se preview vinculado a produção.

## 3. Primeiro release operacional (após gates e aprovação)
COM-1 + COM-2A..F + parte de COM-3 (registro de contatos e histórico de expansão), sem depender de aprovação financeira; feature flags e acesso inicial limitado aos três sócios, com permissão de administração explícita. Importação real somente após consentimento/autorização, prévia e backup, com histórico e revisão de contatos anteriores. Se dependências de onboarding impedirem conversão, manter leitura/atribuição e integração desligada até COM-4, sem confirmar vendas manualmente.

## 4. Bloqueios atuais
COM-0: GO documental. COM-1+: aguardam parecer e autorização. Financeiro real: NO-GO até política aprovada, validações e gates. Produção: NO-GO até autorização de release. Internacional real: NO-GO até gate específico por país. 
