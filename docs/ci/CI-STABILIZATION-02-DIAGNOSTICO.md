# Diagnóstico do cadastro administrativo e Portal do Anunciante

Base reproduzida na worktree isolada: e236be569a2836f3755e7bc36c66795129df6a5b, a mesma da [execução 48991909586](https://github.com/conexaomaconica-webapp/CivicOS_saba/actions/runs/48991909586). A reprodução direcionada registrou 5 arquivos com falha, 5 testes falhos e 26 aprovados.

| Teste | Mensagem | Contrato, causa e impacto |
|---|---|---|
| advertiser-results-etapa-c | TestingLibraryElementError: Unable to find an element with the text: /Ver meu anúncio no Guia/i. This could be because the text is broken up by multiple elements. In this case, you can provide a function for your text matcher to make your matcher more flexible. | A fixture omitia is_published. O componente abre o preview para rascunhos e o slug público para publicados. A expectativa de link público era incorreta nesse estado. |
| checkpoint etapa 3 | AssertionError: expected false to be true // Object.is equality | A consulta de titularidade devolvia um serviço com ID srv-1 no lugar da empresa biz_001. A autorização rejeitava a edição. O mock antigo permitia que o teste de inativação passasse com a empresa errada. |
| checkpoint etapa 4 | AssertionError: expected +0 to be 3 // Object.is equality | O mock só devolvia empresa via maybeSingle. O contexto consulta a lista ordenada por titular e os vínculos em business_members. Sem empresa válida, a action devolvia o DTO vazio antes de agregar analytics_events. |
| checkpoint etapa 6 | AssertionError: expected [] to have a length of 2 but got +0 | O mock de empresas não implementava a ordenação da consulta de titularidade e o de membros não implementava eq. O catch devolvia a lista vazia antes de consultar as notificações. A mesma fixture mascarava as verificações condicionais de cobrança. |
| no-silent-db-writes | AssertionError: Gravações sem tratar erro (use .throwOnError() ou guarde { error }): linha 241: business_responsibles.insert; linha 255: business_responsibles.insert; linha 269: business_responsibles.insert; linha 283: business_responsibles.insert: expected [ …(4) ] to deeply equal [] | Defeito funcional. As quatro operações consecutivas pertenciam à mesma execução, depois da criação da empresa e antes do provisionamento. try/catch ignorava a resposta PostgREST com error e também permitia continuar após exceções. |

## Fluxo e causalidade

O formulário administrativo e a conversão de convite chamam createAdminAdvertiserAction. O servidor resolve o tenant, localiza o documento nesse tenant, identifica a conta pelo e-mail do responsável e grava businesses.owner_id. A linha de business_responsibles descreve a pessoa apresentada pela empresa. Não concede acesso à conta. O cadastro tenta depois vincular a categoria, provisionar a associação ao tenant e finalizar a campanha quando aplicável. O administrador é o ator da operação.

As migrations 083 e 095 definem name, business_role, community_label, organization, avatar_url e whatsapp. Não definem email, phone ou is_primary enviados pelos quatro inserts. Contra esse schema, o payload é inválido. A restrição única (tenant_id, business_id) impediria gravar quatro linhas mesmo com um payload válido. A chave estrangeira composta impede associar a linha a uma empresa de outro tenant.

| Sintoma | Evidência e limite |
|---|---|
| Empresa sem responsável válido | O serviço podia retornar sucesso mesmo após as quatro rejeições. O caminho é comprovado no código. A ocorrência em alguma empresa de produção não foi verificada. |
| Nenhuma empresa vinculada | O portal resolve a lista por businesses.owner_id e business_members. Ausência do registro descritivo não remove esses vínculos. Uma relação direta com o sintoma não foi identificada. |
| Dados pessoais do administrador | Relação possível se o owner já for administrador. A consulta anterior pedia colunas ausentes do schema e o fallback podia usar seu perfil quando não encontrava responsável. Os inserts não atribuem por si mesmos o owner ao administrador. |
| Vínculo pendente após pagamento | Aprovação de vínculo, aceite do contrato e confirmação financeira são etapas distintas. O cadastro não confirma cobrança Asaas nem aprova vínculo maçônico. Não há evidência de que a falha de gravação altere um pagamento confirmado. |

## Cadastros históricos e atomicidade

Uma falha depois do insert da empresa deixa conta e rascunho existentes. Não se pode garantir atomicidade com duas requisições PostgREST independentes. Para exigir empresa e responsável no mesmo commit, a proposta é uma RPC transacional com verificação do tenant e do titular, chave composta e retorno idempotente. A criação da conta em Auth permanece uma etapa separada. Isso requer decisão de escopo e testes de concorrência antes de qualquer migration.

Para eventual intervenção histórica, distinguir ausência de responsável, owner administrativo e ausência de vínculo de acesso, verificar titularidade por evidência independente e pedir autorização específica antes de corrigir registros. Nenhum incidente individual foi atribuído a estes inserts com base em dados reais.
