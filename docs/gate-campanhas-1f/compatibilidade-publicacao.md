# Gate Campanhas 1F — Compatibilidade e janela de corte

A branch permanece feature/campaigns-gate-1f em 09deea9. Após fetch, a 261 não apareceu em 50 referências nem nos worktrees ativos. A 260 ainda não aplicada foi revisada e a 261 foi reservada para a contração. As 205 e a 257 histórica permanecem intactas.

## Auditoria somente leitura

No Dashboard do Supabase, abra o SQL Editor do projeto rwvztwsjcjljphqttiws e confirme o Project Ref antes de executar. Rode separadamente os três SELECTs de auditoria-205.sql. Em cada grade, copie o resultado com cabeçalhos ou baixe o CSV. Envie as três grades, incluindo resultados vazios ou erros. Preserve version, name e hash dos statements; preserve a definição, as opções e o nome das rotinas; e preserve a definição dos gatilhos. Os SELECTs leem apenas tabelas de catálogo e histórico e usam funções nativas de consulta. Eles não escrevem, não executam as rotinas inspecionadas, não alteram grants e não consultam dados de clientes ou chaves. Se uma definição customizada contiver valor sensível inesperado, oculte esse valor antes de compartilhá-la.

A reconciliação da 205 fica pendente desses resultados. A CLI já demonstrou o conflito de descoberta. O plano confirmado depende do registro oficial e dos efeitos efetivamente presentes, incluindo as redefinições posteriores de quotas.

## Proteções operacionais

FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED fica desligada quando ausente. A visibilidade do controle de campanha depende dessa flag. As Server Actions que mudam status ou exceções verificam flag, modo Preview, autorização canônica de administrador/tenant e prontidão no banco. As RPCs novas são de service_role e não executam escrita enquanto a RPC antiga estiver executável por service_role. A disponibilidade comercial continua sendo a janela e capacidade da campanha, independentemente da flag administrativa.

Preview (VERCEL_ENV=preview ou PEDRA_CAMPAIGN_READ_ONLY=true) desabilita os controles e bloqueia no servidor as escritas de campanha, criação de anunciante e edição de plano pelas ações que atendem essas páginas. Esta proteção é do escopo do Gate e não equivale a isolar todas as rotas da plataforma ou os tokens do navegador. Publicar Preview conectado ao projeto oficial continua condicionado a proteção Vercel, ausência de credenciais de escrita e sandbox para integrações. Usar fixtures ou credencial genuinamente somente leitura para as jornadas visuais. A flag não participa da autorização e não é consultada para assinatura, cobrança, pagamentos, renovação ou webhook.

## Matriz

| Web | Schema | Novas adesões promocionais | Controles novos |
| --- | --- | --- | --- |
| Atual | Atual (257) | Fluxo legado | Comportamento atual |
| Atual | Expandido (260) | Fluxo legado, com a mesma concessão que tinha antes | Rotinas novas bloqueadas |
| Novo | Expandido (260) | Suspensas pelo preflight antes de criar conta/rascunho | Desativados ou bloqueados pela prontidão |
| Novo | Expandido, flag ligada | Suspensas | Leitura; alterações recusadas no servidor |
| Novo | Contraído (261), flag desligada | Fluxo transacional conforme janela/cota | Desativados |
| Novo | Contraído (261), flag ligada | Fluxo transacional conforme janela/cota | Escrita somente para administrador autorizado fora de Preview |
| Atual | Contraído (261) | Incompatível. Retirar esse Web do tráfego antes da contração | Incompatível |
| Novo | Anterior à 260 | Promoção bloqueada por prontidão ausente | Escrita bloqueada |

O legado reserva uma vaga antes de gravar empresa, termos e reconhecimento em chamadas separadas. Além disso, seu cliente pode continuar por fallback quando perde a RPC. A coexistência com dois escritores não é segura e não foi habilitada. A 260 preserva os grants legados temporariamente e o gatilho de auditoria novo permanece passivo até a contração, evitando duplicar a auditoria anterior. A 261 exige a rotina de prontidão e revoga as permissões legadas em uma transação. A matriz foi testada no nível de SQL e das flags; o corte de tráfego do Web antigo é requisito operacional. Reserve uma janela somente para novas admissões promocionais, drene requisições em voo e retire ou proteja também URLs de deploys antigos antes da contração.

## Rota /admin/campanhas

A main já inclui a página /admin/campanhas. Ela apresenta a campanha Pedra Fundamental, status, regras, ocupação, reconhecimento e atalhos para planos e cadastro. Seu controle é o mesmo PedraCampaignControlCard de /admin/planos. Usa commercial_campaigns e commercial_campaign_exceptions, com a ocupação também apresentada pela consulta institucional. O card oferece pausa, retomada, encerramento confirmado, reativação justificada, concessão e revogação de exceções. A página não cadastra campanhas genéricas nem edita regras comerciais de campanhas futuras. O módulo permanente ainda precisará de criação/edição, listagem de campanhas, agendamento e permissões específicas. Nenhuma segunda rota ou CRUD foi criado.

## CI e limites

O workflow manual gate-campaign-auth.yml prepara Supabase local em runner Linux padrão e dura no máximo 15 minutos. Usa Docker e credenciais geradas pela CLI, três contas Auth fictícias, dois tenants e schema reduzido. O roteiro previsto comprova login real e emissão de JWT pelo Supabase Auth e testa acesso direto ao PostgREST. Os papéis nas contas são metadados fictícios, não comprovam as jornadas Web autenticadas, autorização administrativa fim a fim ou capturas. A execução efetiva permanece pendente de autorização e de disponibilidade do runner. Em repositórios privados, o job usa a franquia de minutos; o saldo da organização não foi verificado. Nenhum projeto remoto será criado. [CI Supabase](https://github.com/supabase/setup-cli) · [Cobrança e franquia GitHub Actions](https://docs.github.com/en/actions/concepts/billing-and-usage)

## Publicação e rollback

1. Obter auditoria oficial da 205 e conferir 257, 260 e 261 em leitura. Aprovar plano incremental e janela. Preservar efeitos existentes e evitar db push integral.
2. Obter autorização para checkpoint, commit e push. Executar o job manual e homologar os papéis e a interface em Preview protegido. Manter a flag administrativa desligada na publicação inicial.
3. Aplicar a expansão 260 de forma aditiva e confirmar o funcionamento do fluxo legado. Pausar somente novas adesões promocionais no corte. Drenar completamente o Web antigo, publicar o novo Web e confirmar que nenhum endpoint antigo continua aceitando novas adesões.
4. Aplicar a 261 e conferir a revogação, a prontidão e os fluxos regulares. Fazer smoke tests autorizados. Só então liberar controles administrativos; a condição comercial permanece com o status existente. Encerramento posterior é uma ação manual do administrador.
5. Antes de 261, com os novos controles desabilitados, é possível retirar as rotinas/gatilho adicionados usando a reversão 260. Após a 261, manter as permissões restritas e suspender novas adesões promocionais antes de reverter rotinas. Não religar o Web legado como escritor. A reversão 260 não elimina termos, exceções, auditoria nem reconhecimentos.

GO para checkpoint local e auditoria 205 somente leitura. NO-GO para publicação até confirmar o histórico, executar a homologação Auth e validar a janela operacional.

## Evidência parcial do projeto oficial

A consulta do histórico retornou 42P01 para supabase_migrations.schema_migrations. O erro demonstra indisponibilidade daquela relação, sem permitir concluir quais scripts foram executados por outro mecanismo. O corpo de _trg_enforce_business_benefit_quota, MD5 3ce4909a181e90808ef2d9e1ad92ec91, contém o fallback e a leitura de entitlements da 255. Os gatilhos de cota de serviços e benefícios aparecem ativos. A presença do gatilho de serviços não comprova o corpo atualizado da rotina. A saída compartilhada ainda não contém a definição da RPC de RSVP ou o estado das rotinas da Pedra Fundamental. O complemento retorna uma linha por assinatura, presença, hash e marcadores mínimos sem exportar corpos SQL. Caso falte um marcador, revisar contextualmente a definição antes de propor uma correção aditiva. Mantém-se o bloqueio do db push integral.

## Reconciliação 205 confirmada em 30/11/2026

A segunda grade confirma que o histórico da CLI não existe neste banco. O marcador qualificado RETURNING event_registrations.id, event_registrations.checkin_token está presente na RPC de inscrições (MD5 f8fe22e1627e4363a32a1c4e03e9a491). O efeito corretivo do arquivo 205 de RSVP está presente. A rotina de cota de benefícios corresponde à 255, com search_path vazio, e não precisa de alteração.

A cota de serviços do projeto oficial (MD5 cc7655642e71e5684086f85aaf13b53a) foi identificada por reprodução local do pg_get_functiondef em PGlite. A definição original da 042 com CRLF e sem cláusula SET search_path produziu exatamente o mesmo MD5. A mesma reprodução da 255 com CRLF também reproduziu exatamente o hash da cota de benefícios. A rotina de serviços vigente só reconhece ouro, prata e bronze. Esquadro, Compasso e Acácia podem cair no limite zero se a resolução efetiva devolver esses aliases. A correspondência verifica o estado atual da definição, sem atribuir data ou método de aplicação.

Plano para aprovação específica:

1. Criar uma migration aditiva independente, com versão a reservar. Alterar somente public._trg_enforce_business_service_quota(), levando o mapeamento de aliases da 205 para a rotina vigente e endurecendo o search_path para vazio conforme a 212. Preservar limite 25/10/3, lock da empresa, filtragem por tenant, regra de serviços ativos, gatilho, ACL e proprietário. Preservar a 255, a RPC de RSVP e os dois arquivos históricos 205.
2. Guardar a aplicação com checagem da definição esperada desta auditoria ou estado alvo já instalado, falhando de modo seguro diante de drift. Validar em PostgreSQL os seis códigos, tenant, limite, concorrência, atualização de serviço existente, ACL e reaplicação. Registrar o resultado e a operação aprovada sem criar entradas retroativas para 205.
3. Preparar a entrega das 260/261 com lista explícita e validação de pré-condições, fora do db push da árvore inteira. A 205 não é dependência SQL delas. O banco tem o consumidor legado ativo, executável por service_role, e ainda não expõe as três rotinas novas verificadas. Antes da expansão, ainda é necessário confirmar os objetos dependentes da 257 e os demais pré-requisitos do plano, além de revisar a janela da contração já documentada.

Resultado: diagnóstico dos dois efeitos 205 concluído; correção de serviços e autorização de produção pendentes. Nenhuma operação oficial foi executada a partir desta análise.
