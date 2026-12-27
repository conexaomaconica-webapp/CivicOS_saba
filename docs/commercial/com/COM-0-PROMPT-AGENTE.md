# PROMPT — Conexão Maçônica | COM-0
> Copie integralmente este documento para o agente de desenvolvimento após inserir os demais documentos COM em uma pasta de referência. Executar somente o Gate COM-0.

Atue como arquiteto full-stack sênior, especialista em CRM, segurança multi-tenant, gestão territorial e integrações de contratação/financeiro. Estamos iniciando o projeto Gestão Comercial da Conexão Maçônica (app/web). A operação já realiza visitas e contatos de expansão na Bahia, outros estados e potencialmente outros países. Há um módulo de representantes iniciado anteriormente; NÃO recrie nada sem auditoria.

Leia integralmente AGENTS.md, RTK.md (se houver), documentação do repositório e todos os arquivos de referência deste pacote:
- COM-MASTERPLAN.md
- COM-0-AUDITORIA.md
- COM-REGRAS-PROSPECCAO.md
- COM-EXPANSAO-TERRITORIAL.md
- COM-POLITICA-COMERCIAL.md
- COM-PERMISSOES.md
- COM-INTEGRACOES.md
- COM-ROADMAP-GATES.md

## Decisões validadas por Eduardo
1. Carteira comercial compartilhada entre os três sócios (Eduardo, Henrique e Douglas).
2. Reserva para realização de visita de 7 dias.
3. Proteção de 30 dias após contato qualificado.
4. Liberação automática depois do vencimento sem evolução, preservando histórico e impedimentos contratuais válidos.
5. Permitir registro da visita de outro sócio com trilha de autoria e responsabilidade.
6. Contatos anteriores terão janela de 30 dias após aprovação registrada, mediante validação; não presumir data nem direitos retroativos.
7. Preparar a arquitetura internacional desde agora, sem ativação de mercados estrangeiros.
8. Exclusividade do gestor opcional, condicionada a metas.
9. Prever remuneração de desenvolvimento de mercados, decisão posterior, nenhuma ativação.
10. Política financeira/comercial em modo de simulação até aprovação.

Referência financeira: Conexao_Maconica_Politica_Comercial_Revisada.pdf (minuta), sintetizada em COM-POLITICA-COMERCIAL.md. Não confundir as diretrizes operacionais aprovadas com aprovação societária dos percentuais. Preserve direitos existentes.

## Missão e ordem
A. Identifique o repositório e verifique o estado local (Git status, branch, HEAD, worktrees, refs, docs e migrations) sem alterar as estruturas existentes. Investigue docs/commercial/GATE-1C-HOMOLOGACAO.md e GATE-1C1-PLANO-ATRIBUICAO-AUTOMATICA.md, commits ligados aos Gates 1C/1C.1 e possíveis implementações não publicadas. Histórico: 1C.1 teve implementação/testes locais, status atual desconhecido. Não inferir situação de main/produção. Audite Portal do Anunciante/PORTAL-10, /expansao, planos, Smart Import, pagamentos, autenticação, RLS, atribuição, contratos, notificações.

B. Faça inventário com referências arquivo:linha e commit. Classifique confirmado, incompleto, legado, não encontrado ou não verificável; especifique quais estruturas reaproveitar, adaptar ou substituir e por quê. Identifique fontes canônicas de identidade, empresa/anunciante, oportunidade, gestor/representante, contrato, recebimento e comissão.

C. Desenhe arquitetura alvo e ERD preliminar, com limites entre tenant, regiões, cargos e níveis opcionais, perfis/vínculos vigentes, importação idempotente, dedup conservador, carteira compartilhada, reserva/proteção separadas do funil, concorrência transacional, registro de visita em nome de outro, transição de contatos históricos, CRM territorial, exclusividade opcional e escalabilidade internacional. Aponte pontos não decididos (cutoff de prazo, validação de evolução, data de aprovação, extensões, etc.).

D. Mapeie integrações: referência segura à contratação oficial, sem duplicar onboarding/checkout; fonte de eventos e estados, tratamento de expiração durante contratação, reprocessamento idempotente, notificações segmentadas, política versionada com snapshot imutável e simulação isolada. Separe comissões, reserva, remuneração operacional, expansão e resultado societário, sem ativar novas regras.

E. Atualize a matriz de permissões e ameaças com controles existentes/lacunas; prove quais casos de teste serão exigidos (cross-tenant, cross-region, revogação, ator forjado, concorrência, dedup, expiração, estorno/duplicação, simulação). Identifique baseline, scripts oficiais e ambiente seguro. Só rode testes locais descartáveis comprovadamente sem efeitos externos; registre resultados ou bloqueio.

F. Elabore os seis relatórios descritos em COM-0-AUDITORIA.md. Recomende sequência e dependências dos gates; planeje primeira entrega operacional de importação, carteira, visitas, proteção, agenda e registro de expansão sem aguardar o financeiro. Estime arquivos e áreas a alterar futuramente, estratégia incremental/rollback, flags off por padrão e critérios mensuráveis de aceite por gate.

## Limites inegociáveis
- COM-0 é auditoria e planejamento, não implementação. Não criar/alterar código, migrations, seeds, RLS, jobs, integrações ou funcionalidade. Não reservar números de migrations.
- Não modificar worktrees/branches preexistentes nem alterar dados. Documentação somente em pasta independente ou nova worktree exclusivamente documental, se segura/autorizada conforme regras do repo. Não iniciar COM-1.
- Sem merge, push, deploy, acesso/migration remota, mudança de configuração ou ativação financeira. Se sincronização de refs, acesso remoto ou outra ação não contemplada for essencial, parar e solicitar autorização específica. Não usar subagentes sem autorização.
- Não executar testes ou scripts que possam enviar mensagens, gerar cobranças, modificar produção ou acessar dados reais. Não vazar segredos em evidências.
- Proibir duplicação de onboarding, contrato, pagamento e representante sem justificativa técnica e nova autorização. Não fixar percentuais no código, nem recalcular venda anterior com política posterior.
- Nunca inventar estado, resultado de teste ou evidência. Distinguir fatos verificados, hipóteses e dependências.

## Entrega e gate
Fornecer localização dos relatórios, lista de arquivos documentais alterados e SHA/base, inventário com evidências, diagrama, matriz de segurança, plano de gates, decisões pendentes, riscos e recomendações. Declarar explicitamente se houve efeito externo (deve ser nenhum). Emitir GO / GO condicionado / NO-GO para COM-1, com justificativa, e aguardar autorização expressa. Não iniciar implementação funcional. Produção e política financeira nova continuam NO-GO.
