# Bolão Conexão entre Irmãos — ajustes consolidados e encerramento

## Instrução para execução no Antigravity

Corrigir e incrementar o módulo existente, seguindo este documento e as instruções vigentes do repositório. Ler primeiro `AGENTS.md`, `docs/`, migrations e implementação atual. Não recriar o módulo nem substituir decisões documentadas sem apontar o conflito.

Este arquivo é uma especificação de trabalho; não comprova que o código foi inspecionado, que correções foram aplicadas ou que dados foram migrados.

## 1. Contexto e decisões

- Campanha: **Bolão Conexão entre Irmãos — Mega da Virada**.
- Cota: **R$ 50**; permitir uma ou mais cotas inteiras.
- Pix diretamente à Trevo Loterias; conferência manual.
- Cenário relatado: 100 cotas confirmadas no Bolão 1 e outras 5 cotas pendentes. Conferir o estado real antes de agir.
- Novas compras deverão ser destinadas ao Bolão 2 quando as vendas forem retomadas.
- Cada bolão possui apostas, recibos e rateio próprios, além de link de WhatsApp específico.
- A mesma pessoa pode participar de mais de um bolão.
- Vendas foram pausadas para os ajustes. Não retomar automaticamente ao instalar esta alteração.
- Prazo anteriormente definido: 28/12/2026. **O horário exato não foi fornecido neste documento:** conferir a configuração administrativa; não inventar nem assumir 23h59.
- Fuso de apresentação: `America/Bahia`. Persistir instantes sem ambiguidade, conforme os padrões do projeto.
- Tempo individual para pagar o Pix: configurável; duração final ainda depende de definição administrativa.

## 2. Prioridade: duplicação ao anexar comprovante

Reproduzir: cadastrar → visualizar Pix → sair → retornar → acessar participação → anexar comprovante.

O retorno deve abrir a mesma solicitação, mantendo identificador, bolão, cotas, valor, pagamento, comprovantes e histórico. Consultar, atualizar a página, repetir requisição ou anexar comprovante não pode criar compra nem reserva adicional.

Separar ações de criação, consulta, upload, alteração de preferência, solicitação de transferência e compra adicional. Implementar idempotência nas operações relevantes. Compra adicional deve exigir a ação explícita **“Adquirir mais cotas”**, informando o destino antes da confirmação.

## 3. Acesso privado que não funcionava

Investigar a geração, entrega, persistência e validação do código/link que falhou. Corrigir a causa; não apenas trocar o nome ou esconder a informação.

- Oferecer **“Continuar minha participação”** no mesmo navegador.
- Permitir acesso pelo link privado e recuperação segura em outro dispositivo, reutilizando mecanismos estabelecidos do projeto.
- Preservar links antigos válidos ou oferecer recuperação compatível para seus titulares.
- Não exibir HMAC, hashes ou outros termos técnicos ao participante; manter a proteção nos bastidores.
- CPF e telefone isoladamente não autorizam acesso a dados ou alterações.
- Falha de acesso deve oferecer recuperação, nunca iniciar automaticamente outra compra.
- Não expor credenciais, CPF ou comprovantes em URLs públicas, logs ou analytics.

## 4. Estrutura de múltiplos bolões

Vincular cada bolão à campanha e ao tenant. Configurar nome, descrição, preço, capacidade, prazo, estado de vendas, estado de emissão das apostas, WhatsApp, jogos, recibos e auditoria.

Usar **Bolão 1/Bolão 2** para as participações; reservar “grupo” para WhatsApp. A capacidade deve ser validada pela lotérica conforme a configuração das apostas, sem presumir que toda configuração aceita 100 cotas.

Separar compra/pagamento de alocações por bolão e recibos. Uma compra de 10 cotas pode ficar distribuída em 5 + 5 mediante transferência autorizada, conservando 10 cotas e R$ 500, sem duplicar pagamento ou arrecadação.

Preservar o preço original e a compatibilidade dos registros existentes. Não alterar preços retroativamente.

## 5. Capacidade, reservas e concorrência

Controlar confirmadas, reservas válidas, em conferência, expiradas/canceladas e disponíveis. Documentar quais estados ocupam capacidade.

Criar reservas, confirmar pagamentos e transferir cotas em operações atômicas no banco, com controle de concorrência e idempotência. Não exceder a capacidade por ações simultâneas.

Bolão 1 lotado não recebe novas confirmações excedentes. Novas compras seguem o bolão disponível informado previamente. Se não couber a quantidade inteira, solicitar ajuste ou escolha de outro bolão; não dividir silenciosamente.

Vagas liberadas por transferência não reabrem automaticamente o Bolão 1. A administração controla o destino das novas compras.

## 6. Prazo individual do Pix

Adicionar duração configurável. O vencimento efetivo será o menor entre o prazo individual e o encerramento geral; prazo próprio de bolão, quando existente, também limita a compra.

- Servidor é a fonte de verdade; exibir data, hora e contagem regressiva.
- Expirar solicitações sem confirmação e sem comprovante em análise.
- Não excluir fisicamente: preservar histórico como **Expirada**.
- Não expirar automaticamente pagamentos confirmados ou comprovantes em análise pelo simples decurso do prazo.
- Em expirada, oferecer **“Já fiz o pagamento”**, para upload na mesma solicitação, e nova compra explícita somente quando vendas estiverem abertas.
- Conferir o horário do crédito, não apenas o envio do comprovante.
- Se a reserva foi liberada e ocupada por outra pessoa, encaminhar pagamento identificado depois para resolução manual, transferência consentida ou devolução; nunca exceder capacidade.
- Pix estático pode continuar recebendo depois do prazo. Não afirmar que a expiração bloqueia o banco.

## 7. Conferência e indicadores

Preservar e adaptar estados existentes para solicitação, pagamento pendente, em conferência, divergente, confirmado, expirado, cancelado, devolução e recibos disponibilizados.

Upload não confirma pagamento; pagamento confirmado não equivale a aposta registrada. Registrar valor, horário do crédito, identificador bancário quando disponível, conferente e observações. Impedir uso duplicado da mesma transação.

Separar valores esperados, confirmados, devolvidos e alocados. Arrecadação total não pode duplicar quando uma compra é distribuída entre bolões.

## 8. Página pública e consulta

Preservar identidade visual, efeitos existentes e formulário. Enquanto aberta para novas compras no Bolão 2, mostrar:

> **Inscrições abertas para o Bolão 2 — R$ 50 por cota**
>
> Cada bolão possui seus próprios jogos. Eventuais prêmios serão divididos exclusivamente entre os participantes daquele bolão, proporcionalmente às cotas.
>
> Esta compra corresponde ao Bolão 2. Ela não altera suas cotas já confirmadas no Bolão 1.

Identificar o bolão antes da criação e do pagamento, no Pix, consulta, confirmação, recibos e convite do WhatsApp. Disponibilidade deve refletir dados reais.

Consulta privada deve mostrar compras, alocações por bolão, cotas, valores, status, comprovantes, prazo, transferências e próxima ação. Permitir solicitar transferência sem redistribuição irrestrita pelo participante.

## 9. Admin e filtros

Permitir criar/configurar bolões, preço/capacidade dentro das regras, prazo, WhatsApp, destino das novas compras, pausar/encerrar vendas e registrar emissão de apostas/recibos.

Filtros: todos, Bolão 1, Bolão 2, demais, status, período, participante/identificador e transferência aguardando aceite.

Indicadores por bolão: capacidade, confirmadas, reservadas, em conferência, disponíveis e valores atribuídos. Exportações devem identificar alocações sem dupla contagem. Restringir dados pessoais e mascarar CPF em listagens.

## 10. Cinco cotas pendentes e duplicidades existentes

Apresentar diagnóstico real antes de qualquer alteração: identificadores, datas, quantidades, valores, destino informado, comprovantes e crédito eventualmente identificado. Falta de aprovação não comprova falta de pagamento.

Disponibilizar transferência para Bolão 2 preservando solicitação, acesso, pagamento e comprovantes. Exigir comunicação e aceite individual; enquanto pendente, não apresentar migração como concluída nem prometer vaga no Bolão 1 cheio. Sem aceite, tratar administrativamente conforme regras, inclusive eventual devolução.

Permitir preparar ações em lote, mantendo validação e aceite individuais. Não migrar automaticamente dados reais durante a implantação.

Relatório de possíveis duplicidades não pode considerar todo CPF repetido como erro: compras adicionais legítimas existem. Não excluir, fundir ou cancelar registros automaticamente.

## 11. Transferências parciais

Ação administrativa **“Transferir cotas entre bolões”** com origem, destino, quantidade, motivo, referência da solicitação, aceite, responsável e data. Apresentar distribuição antes/depois.

Validar quantidade inteira positiva, saldo na origem, capacidade do destino, preço compatível e ausência de operação conflitante. Manter o total comprado e pago.

Transferência comum somente antes da emissão das apostas/recibos nos bolões envolvidos. Se emitidos, bloquear e orientar conferência com a lotérica; não criar alocação incompatível com recibos oficiais.

Redução e aumento devem ocorrer na mesma transação com idempotência e auditoria. Uma falha não pode deixar saldo negativo, operação parcial ou cotas duplicadas.

## 12. WhatsApp e som

### WhatsApp por bolão

- Configurar link independente no admin.
- Pagamento confirmado: mostrar botão correspondente ao bolão.
- Participação nos dois: dois botões identificados.
- Permitir atualizar preferência sem nova compra ou alteração financeira.
- Não transformar escolhas anteriores em autorização.
- Abrir convite não comprova entrada; não adicionar/remover membros automaticamente.
- Sinalizar eventual ajuste manual de grupos após transferência.

Texto da opção:

> Quero receber o convite para o grupo de avisos do bolão.

Texto de apoio:

> Somente os administradores enviam informações sobre jogos, recibos e resultados. Ao entrar, seu número ficará visível aos demais integrantes. Participação opcional.

### Som

Corrigir persistência da preferência no navegador. Se reprodução automática exigir interação, manter a escolha salva e oferecer **“Toque para ouvir”**, sem voltar a desativado. Não iniciar para quem nunca ativou nem duplicar players.

## 13. NOVO: encerramento automático e popup

### Regra de encerramento

Ao atingir o instante final configurado, impedir imediatamente novas compras, inclusive em páginas abertas antes do prazo. Usar o servidor para a decisão; não depender de cron, contador visual, cache ou ação manual para bloquear.

Revalidar o prazo na criação e na transação que efetiva a reserva. Se expirar durante o envio, recusar nova compra com mensagem de encerramento, sem gerar registro ou cobrança indevidos.

Não é necessário alterar status de pagamentos ou de registro de apostas para encerrar vendas. Se houver atualização persistida do estado de vendas, deve ser idempotente e auditável; a regra temporal deve funcionar mesmo sem essa atualização.

Prazo geral encerra novas compras em todos os bolões. Não abrir Bolão 3 automaticamente para contornar o prazo. Encerramento de apenas um bolão não deve declarar toda a campanha encerrada se outro estiver legitimamente aberto.

Configuração incompleta não autoriza vendas nem deve ser confundida com encerramento definitivo. Conferir o horário final cadastrado; não inventar um.

### Diferenciar pausa de encerramento

| Situação | Comportamento |
| --- | --- |
| Rascunho/pausa temporária antes do prazo | Aviso de pausa/preparação; sem mensagem de encerramento definitivo. |
| Prazo final atingido | Popup e aviso permanente de vendas encerradas. |
| Encerramento definitivo manual explícito | Mesmo popup, com auditoria. |
| Um bolão lotado e outro disponível | Informar qual bolão está disponível; sem encerrar a campanha inteira. |

Não presumir que o status legado `closed` significa encerramento definitivo se ele já foi usado como pausa. Inspecionar semântica e dados antes de mapear. Qualquer ajuste de estados deve ser incremental e compatível.

### Conteúdo do popup

**Título:**

> Vendas encerradas 🍀

**Mensagem:**

> As vendas do Bolão Conexão entre Irmãos — Mega da Virada foram encerradas.
>
> Agradecemos a todos os irmãos que participaram. Desejamos boa sorte a todos que adquiriram suas cotas!
>
> Quem já possui uma solicitação pode continuar consultando sua participação. Os detalhes dos jogos e dos recibos serão informados pela organização nos canais do respectivo bolão.

**Botão principal:** “Consultar minha participação”.

**Botão secundário:** “Continuar na página”.

O botão principal deve fechar o popup e abrir o fluxo privado de consulta existente. Nunca criar compra nem divulgar dados. Manter fechamento pelo botão X e pela tecla Esc.

Não apresentar botão genérico de WhatsApp que encaminhe todos ao mesmo grupo: os acessos específicos ficam na consulta privada autorizada, conforme participação confirmada.

### Página após fechar o popup

- Manter aviso permanente: **“Vendas encerradas. Boa sorte aos participantes!”**.
- Retirar ou desabilitar CTAs de compra, seletor e formulário de nova solicitação.
- Preservar “Já tenho uma solicitação”, regras, consulta e informações relevantes.
- Não exibir Pix ou instruções como convite a novos pagamentos.
- Na consulta existente, manter upload para quem declara já ter pago, sujeito à conferência; não prorrogar o prazo nem autorizar novo pagamento automaticamente.
- Não cancelar pagamentos confirmados, expirar comprovantes em análise, remover participantes ou alterar alocações por causa do popup.
- Agradecimento público não equivale à confirmação individual de pagamento ou registro da aposta.

### Exibição e acessibilidade

- Abrir ao acessar a página pública após encerramento e ao cruzar o prazo com a página já aberta.
- Revalidar ao retornar à aba; não depender apenas de timers suspensos pelo navegador.
- Evitar reabertura em todo render. Após dispensado, não repetir na mesma sessão para a mesma campanha/encerramento; aviso permanente continua visível.
- Não abrir automaticamente sobre upload ou consulta privada em andamento; preservar dados digitados e priorizar o aviso persistente nesses fluxos.
- Não causar flash do formulário aberto durante a hidratação.
- Modal responsivo com título/descrição acessíveis, foco controlado, navegação por teclado e restauração de foco adequada.
- Respeitar movimento reduzido; sem áudio automático, confetes contínuos ou bloqueio da página depois de fechar.

### Controle administrativo

- Mostrar prazo final com fuso e situação efetiva: aberta, pausada ou encerrada por prazo.
- Mostrar indicadores sem confundir encerramento de vendas, pagamento e emissão de recibos.
- Permitir prévia do popup sem alterar campanha ou dados reais.
- Se suportar reabertura, exigir ação explícita e autorizada, prazo futuro válido e auditoria; mudar apenas o rótulo do status não pode contornar prazo vencido.
- Não reabrir ao instalar a alteração nem redefinir pagamentos/recibos ao reabrir.

## 14. Segurança e implementação

Manter isolamento por tenant, autorização no servidor e Storage privado. Revisar ações com service role: RLS não substitui autorização nessas ações. Reutilizar mecanismos seguros estabelecidos.

Criar migrations incrementais se necessárias, preservando dados e acessos. Não excluir participantes, comprovantes, pagamentos ou auditoria. Não aplicar alterações no projeto remoto errado.

Relacionar recibos a bolão, participante e cotas. Não calcular eventual rateio a partir do total de todos os bolões.

## 15. Critérios de aceite e testes

Executar testes adequados ao impacto e demonstrar o fluxo completo em ambiente apropriado, sem cadastrar pessoas fictícias nem fazer pagamentos reais em produção.

### Fluxos existentes e múltiplos bolões

- Cadastro → sair → acesso privado → upload na mesma solicitação → confirmação → consulta com WhatsApp correto.
- Clique duplo, atualização e repetição de requisição não duplicam compras/reservas.
- Acessos antigos válidos e recuperação em outro dispositivo funcionam.
- Compra adicional explícita é permitida e identificada por bolão.
- Bolão cheio não recebe confirmação excedente; concorrência respeita capacidade.
- Expiração preserva histórico e trata comprovante tardio sem exceder capacidade.
- Transferência 10 → 5 + 5 conserva cotas e R$ 500; repetição e falha não duplicam ou deixam operação parcial.
- Falta de aceite impede transferência; recibos emitidos bloqueiam transferência comum.
- Indicadores e exportações não duplicam arrecadação.
- Preferência de WhatsApp e som persistem sem gerar pedido.
- Usuário sem autorização não acessa nem altera dados de terceiros.

### Encerramento

- Antes do instante final: regras normais, conforme estado de vendas.
- No instante final e depois: servidor bloqueia nova compra, inclusive com página antiga aberta ou requisição repetida.
- Popup correto em desktop/mobile e ao retornar à aba.
- Fechamento acessível e sem reabertura contínua; aviso permanece.
- Consulta e upload de comprovante de pagamento anterior continuam disponíveis, sujeitos à conferência.
- Pausa/rascunho não exibe mensagem definitiva indevida.
- Apenas um bolão lotado não encerra todos os outros.
- Encerramento não altera pagamentos, cotas e recibos existentes.
- Cache e hidratação não apresentam venda disponível indevidamente.
- Prévia administrativa não altera registros; reabertura autorizada, se existente, respeita prazo e auditoria.

## 16. Entrega esperada

Apresentar causas dos defeitos, correções, arquivos/migrations, testes e resultados, prévias público/admin e pendências. Documentar este trabalho em `docs/` conforme as convenções reais do repositório.

Incluir diagnóstico das 5 cotas pendentes e possíveis duplicidades. Não transferir registros reais em massa, excluir histórico ou alterar cotas confirmadas durante testes. Deixar operações administrativas concretas disponíveis para conferência e aceite.

Antes da retomada, conferir: prazo geral e horário exato, duração individual do Pix, capacidade validada pela lotérica e link do WhatsApp do Bolão 2. Retomada depende da decisão administrativa; não é efeito automático da implantação.

Não declarar o módulo corrigido sem validar o retorno para anexar comprovante e o encerramento efetivo no servidor.
