# COM — Papéis, autenticação, autorização e auditoria

## 1. Modelo
Tenant é fronteira de segurança, território é escopo comercial; vincular usuário a papel e escopo com vigência/estado ativos. Reusar identidade/autenticação existente. Mapear autoridade global master ativa e autoridade administrativa local reais; não transformar Eduardo/Henrique/Douglas automaticamente em master global. Administração central refere-se ao tenant/escopo autorizado da Conexão. Representantes podem ser independentes ou vinculados e gestores podem ter múltiplos territórios explicitamente autorizados. Não dar acesso por atributo textual ou parâmetro enviado pelo cliente.

## 2. Matriz-alvo (proposta técnica a validar COM-0)
| Operação | Admin comercial central | Sócio comercial sede | Gestor | Representante | Financeiro autorizado |
|---|---|---|---|---|---|
| Carteira de empresas | tenant autorizado | compartilhada na sede | territórios autorizados | própria/compartilhada autorizada | mínimo necessário |
| Consulta disponibilidade | escopo; resposta mínima fora do escopo | idem | idem | idem | não necessária |
| Importar/atribuir em lote | sim | sede, se autorizado | equipe/território se autorizado | próprios, se autorizado | não |
| Assumir/reservar/registrar próprios contatos | sim | sim | sim | sim | não |
| Registrar visita de outro sócio | sim, com auditoria | sim, com auditoria | não por padrão | não | não |
| Transferir/estender proteção | permissão específica | solicitação/perm. específica | equipe, se autorizado | solicitação | não |
| Gerenciar territórios/gestores | permissão específica | não por padrão | não | não | não |
| Gerenciar representantes | sim | conforme vínculo | equipe, se autorizado | não | não |
| Consultar metas/comissões | escopo autorizado | próprias | próprias/equipe autorizada | próprias | escopo financeiro |
| Simular políticas | permissão específica | se autorizado | não por padrão | não por padrão | sim |
| Aprovar política/repasse | autoridade segregada e aprovação formal | não automática | não | não | autoridade específica |
| Distribuição societária | permissão específica e adicional | permissão específica | não | não | se autorizado |

Nem toda autoridade central recebe dados societários ou privilégios financeiros. Aplicar menor privilégio. Consulta fora do território só retorna mínimo de disponibilidade/impedimento, nunca nome do responsável ou dados pessoais sem autorização. Se não existir acesso legítimo, negar/genérico sem revelar existência. Escopo compartilhado sediado deve ser configurado, não global.

## 3. Segurança
RLS para leitura/criação/alteração/exclusão, WITH CHECK, guards server-side para rotas/actions/APIs; verificar membership vigente e tenant da linha em toda mutação, incluindo consultas por ID, export, jobs e storage. Service role somente no servidor e escopo explícito; funções privilegiadas auditadas, grants mínimos, search_path seguro. Evitar vazamento por joins, contagens, filtros, notificações, autocomplete, URL de anexo ou logs. Políticas de retenção, propósito e minimização; anexos sensíveis privados e acesso temporário quando autorizado. Importação e exportação validadas.
Auditoria append-only ou equivalente: ator autenticado, sujeito, papel/escopo, ação, data/hora, motivo, IDs, antes/depois minimizados e correlação. Não armazenar segredo, dados completos de cartão ou informações pessoais desnecessárias; acesso a logs separado. Atribuição de visita alheia conserva ambos autor e responsável.

## 4. Critérios negativos obrigatórios
Tenant A não acessa B mesmo por ID/API/RPC/storage; admin local não se torna master; papel expirado/revogado perde acesso; gestor não herda outras regiões, representante não lê equipe nem dados societários; export e busca não vazam. Usuário não eleva papel ou forja ator/responsável, não confirma recebimento nem publica políticas. Validação de convite/links e expiração. Sessão anônima e tentativa direta com token de outro tenant. Testar transações concorrentes, autorização em background jobs, manipulação de campos de região e snapshots. Casos positivos correspondentes. Evidenciar em PostgreSQL local real quando viável, não apenas mocks de UI.
