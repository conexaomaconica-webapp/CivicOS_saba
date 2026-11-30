# Pacote A — Cota de serviços

A versão 262 foi verificada após fetch em 50 referências locais/remotas, na origin/main em 09deea9 e nas migrations dos worktrees ativos. A migration é independente da feature flag, de campanhas e da cadeia 260/261.

| Estado | Definição | MD5 de pg_get_functiondef |
| --- | --- | --- |
| Origem oficial | Função da 042, corpo CRLF, comparações de ouro/prata/bronze | cc7655642e71e5684086f85aaf13b53a |
| Alvo | Mesmo corpo com pares acacia/ouro, compasso/prata e esquadro/bronze e search_path vazio | 5e554bba3005398d0f657c2fcfe94a8d |
| Reversão | Comparações da 042 e search_path vazio preservado | 848880e57311f3d086398f5d31bce2a8 |

A 262 conserva as outras linhas da definição verificada no catálogo. Os estados de origem e reversão são aceitos para aplicação, o alvo permite reaplicação e um hash inesperado aborta o bloco. O rollback só aceita o alvo ou seu próprio estado final. A operação e o rollback compartilham um advisory lock transacional. A janela de publicação também deve serializar DDL da mesma função feita por outros operadores. O gatilho, OID da função, proprietário, ACL e SECURITY DEFINER permanecem iguais. A correção não executa alteração de serviços, inclusive quando a empresa já está acima da cota. Mantém a regra que valida atualizações de registros ativos contra a cota vigente.

## Arquivos do pacote

- supabase/migrations/262_service_quota_plan_aliases.sql
- supabase/rollbacks/commercial/262_rollback.sql
- scripts/verify-service-quota-262.mjs
- docs/gate-campanhas-1f/cota-servicos-262.md
- docs/gate-campanhas-1f/validacao-cota-262.txt

## Execução futura e reversão

Após autorização, conferir o projeto e o hash de origem em leitura, aplicar somente o arquivo 262 e conferir o hash alvo, ACL, proprietário, gatilho e search_path. Registrar a operação aprovada. A numeração é um identificador do artefato, não uma autorização para aplicar outras versões. O rollback conserva search_path vazio e todos os registros, mas retira novamente a aceitação dos aliases novos. Considerar esse efeito sobre novas gravações antes de autorizar a reversão.

O teste A inicializa PostgreSQL 15 em loopback com embedded-postgres e pg instalados em diretório temporário. Reproduzir da raiz com node scripts/verify-service-quota-262.mjs CAMINHO_DAS_FERRAMENTAS. O harness Windows verifica dois tenants, concorrência via duas conexões e os estados realistas da definição oficial com CRLF.
