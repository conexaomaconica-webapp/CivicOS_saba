# Gate Campanhas — Pacotes e execução futura

## Parecer

Pacote A, GO técnico para commit e push isolados mediante aprovação específica e confirmação de qualquer publicação automática associada à branch. Pacote B, GO para preparar commit exclusivo e push controlado destinado ao CI após garantir que não acione implantação com credenciais oficiais. NO-GO para publicação, migrations remotas e retomada ou encerramento da Pedra Fundamental.

## Pré-condições do Pacote B

O host oficial rwvztwsjcjljphqttiws foi verificado pelo valor canônico e por GET com limite zero. Retornaram HTTP 200 as colunas requeridas em businesses, commercial_campaigns, commercial_campaign_exceptions, business_commercial_terms, business_recognitions, commercial_leads e admin_audit_logs. O registro de configuração da Pedra Fundamental está pausado, sem ends_at, com conclusão pendente e exceções habilitadas. A auditoria oficial anterior confirmou o consumidor legado com EXECUTE para service_role e as três rotinas novas ausentes. A implantação deve preservar a pausa atual. Uma retomada é independente e manual.

Ainda é necessário o resultado dos SELECTs em precondicoes-campanhas.sql no SQL Editor oficial, sob a role prevista para implantação. A Data API não fornece catálogo, constraints, políticas RLS ou acessos de auth.users. Revisar se RLS está habilitada nas duas tabelas de campanha, se a role que criará as funções SECURITY DEFINER pode ler auth.users, selecionar e bloquear as linhas da empresa/campanha, gravar reconhecimento, termos, exceção, ocupação e auditoria, e se constraints, unicidade e estados comerciais aceitam as operações aprovadas. Confirmar que a role service_role e seus grants legados correspondem à fase do deploy. Os GETs não comprovam esses pontos.

## Lista explícita para futuras aplicações

- Pacote A: somente 262_service_quota_plan_aliases.sql, em sua própria operação aprovada. O teste do pacote A usa apenas empresas, serviços e resolvedor de planos sintéticos.
- Pacote B: 260_pedra_campaign_transactional_signup.sql, seguido da janela de troca do Web e, somente após a drenagem, 261_pedra_campaign_contract_legacy_access.sql. O ensaio local de B usa 257, 260 e 261 sem instalar 262. A correção da cota não é chamada por essas rotinas, pois elas tratam da reserva da vaga da campanha, termos, reconhecimento e auditoria. Os pacotes podem ser aprovados e executados separadamente.

Conferir arquivos e hashes, registrar as operações no controle de mudanças e preservar o histórico original. O plano não inclui reparo retroativo ou db push da cadeia completa. Os arquivos históricos 205 e a 257 ficam preservados.

## Janela operacional do Pacote B

1. Fixar versão Web e artefatos, mapear o domínio oficial, aliases e URLs de cada deployment antigo, e conferir destinos do PostgREST e gateway. Preparar Web novo com FEATURE_PEDRA_CAMPAIGN_ADMIN_ENABLED ausente/desligada e Preview protegido sem credenciais produtivas de escrita, gateway ou entregas.
2. Aplicar a expansão 260 sob autorização futura enquanto o Web antigo ainda atende. Confirmar em leitura que a compatibilidade legada está preservada e a prontidão retorna false. O fluxo novo de admissão não deve escrever nesse estado.
3. Antes do corte, restringir toda URL direta ou alias antigo que possa receber Server Actions/API com acesso ao Supabase oficial. A proteção deve negar usuários clientes e operadores de negócio nas URLs antigas, inclusive quando tenham cookies/autenticação válidos da plataforma. Confirmar efetivamente a negativa para a origem antiga. Se não for possível restringir o deploy antigo, parar antes da 261.
4. Trocar o roteamento do domínio oficial para o Web novo ainda com prontidão false. O preflight barra novas adesões promocionais, inclusive exceções, antes de criar rascunhos. Navegação, Acácia regular, contratos, assinatura, pagamentos, webhooks, renovação e apps continuam no tráfego normal. A pausa operacional não muda a linha da campanha.
5. Drenar desde a última admissão aceita pelo Web antigo pelo tempo máximo configurado para uma requisição dessas, incluindo retries já admitidos. Conferir nos logs de ingress/API e auditoria o fim das execuções legadas. Verificar chamadas pendentes, anotar o instante de corte e confirmar novamente a rejeição de POSTs para aliases antigos. Se existir outro consumidor legado, retirar também seu acesso antes de prosseguir.
6. Aplicar somente 261, confirmar prontidão true, negativas nos grants legados, e rodar smoke de leitura do estado pausado. Habilitar a flag administrativa só após autorização, com Auth e permissões verificados. A prontidão da RPC e o status comercial são controles separados. Adesões promocionais comuns continuam indisponíveis enquanto a campanha estiver pausada. Uma reativação exige decisão manual.

Para reverter antes da contração, desabilitar os novos controles, drenar o Web novo e usar a reversão de 260 se autorizada. Depois da contração, usar o plano de reversão conservadora e manter os acessos legados revogados. Suspender novas admissões promocionais antes de retirar as rotinas. Preservar termos, pagamentos, exceções, reconhecimentos e auditoria.

## Homologação autenticada

Commit exclusivo de homologação: .github/workflows/gate-campaign-auth.yml e scripts/verify-campaign-auth-ci.mjs. O workflow depende de os arquivos 257, 260, 261 e o fixture de campanhas já estarem no mesmo ref ou entrarem antes no pacote B. É manual, em Ubuntu com limite de 15 minutos. O projeto de teste é inicializado em diretório descartável, fora da árvore de configuração da aplicação. Auth, PostgREST e PostgreSQL usam credenciais efêmeras, usuários example.test, tenants fictícios e URL local. A etapa encerra a stack ao sair. A configuração não recebe secrets de produção nem usa gateway/entregas oficiais. O script recusa redirecionamentos.

Quando disparado com autorização, o job comprova sessões Supabase Auth reais para três usuários sintéticos e negação de acesso direto para anônimo e autenticados, incluindo chamada de mutação. Também comprova isolamento da RPC entre tenants quando chamada pelo servidor sintético. O job não foi disparado. Papéis de conta no fixture não demonstram, sozinhos, autorização ou interface do Web.

Cobertura Web autenticada complementar a executar em ambiente isolado com o schema real representativo: administrador autorizado e sem permissão, usuário comum, anônimo e administradores de dois tenants. Conferir páginas existentes, comportamento da flag desligada/ligada e negação de Server Actions diretas, fluxo regular do Acácia, pausa/retomada/encerramento com confirmação, exceção e revogação, nova adesão e retomada pendente. Esperar ausência de escrita em Preview. Exercitar os três tamanhos de jornada desktop/mobile e capturar evidências da operação autorizada com dados fictícios. Nenhuma dessas jornadas deve usar registros comerciais reais.

## Página definitiva

Manter /admin/campanhas com o card compartilhado da Pedra Fundamental. A evolução posterior inclui criação de campanhas, edição de condições, agenda, públicos elegíveis, cotas, descontos/preços, vínculo com planos e indicadores. O pacote atual mantém a estrutura existente.
