# Correções e validação

## Cadastro e identidade

- A action administrativa valida o tenant enviado contra o tenant resolvido pelo servidor. Usa o titular da empresa no cadastro e o administrador apenas como ator. Rejeita o uso da conta do administrador como anunciante nesse fluxo.
- Um único upsert grava tenant_id, business_id e name, respeitando o schema versionado. ON CONFLICT DO NOTHING preserva a linha existente, inclusive nome, foto e dados institucionais. O índice único e a FK composta continuam sendo a proteção contra duplicidade e cruzamento de tenants.
- Erro retornado ou exceção interrompe o fluxo antes do provisionamento e da finalização comercial. O diagnóstico técnico identifica a operação sem registrar e-mail, telefone, documento ou credencial. A mensagem informa que o cadastro ficou parcial.
- Para retomar um rascunho regular sem responsável, o servidor confirma documento no tenant canônico, status de rascunho/pré-cadastro, mesmo plano e e-mail da conta do owner. Um cadastro regular com responsável existente conserva a regra de recusa por duplicidade. Campanhas mantêm seus controles de elegibilidade e confirmação.
- As consultas de identidade deixam de exigir colunas opcionais ausentes do schema versionado. Na falta de responsável, um owner administrativo em conflito não fornece dados pessoais ao DTO do anunciante. O DTO de cobrança mantém o hash do contrato e suprime o IP recebido do snapshot.

## Cobertura

O teste do estado vazio verifica texto e href para rascunho e publicado. Os checkpoints exercitam a consulta de empresas do titular anterior à edição de conteúdo, à leitura de analytics_events e à leitura das notificações. O cenário regular de Acácia simula falha na persistência, impede avanço ao provisionamento, verifica recusa de outro usuário ou tenant e retoma o mesmo rascunho. A regressão de identidade cobre o administrador sem responsável válido.

## Evidências

O primeiro rerun direcionado passou nos cinco arquivos (31/31). A execução anterior, no mesmo commit da main e com as mesmas dependências, falhou em cinco dos 31 testes. Os gates de todas as aplicações e a execução de integração do PR verificam também a interação com o restante do monorepo.

A proposta de atomicidade e a avaliação separada dos cadastros históricos estão no [diagnóstico](CI-STABILIZATION-02-DIAGNOSTICO.md).
