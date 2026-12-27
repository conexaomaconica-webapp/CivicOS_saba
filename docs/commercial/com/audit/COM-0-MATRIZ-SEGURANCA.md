# COM-0 — Matriz de Segurança, Permissões e Casos de Teste Obrigatórios

**Base auditada:** `233_commercial_security_audit.sql`, `234_commercial_authorization.sql`, `235_commercial_rls_policies.sql`, `236_commercial_storage_policies.sql`, `237_commercial_authorization_audit.sql`, `apps/web/src/lib/commercial/commercial-auth.ts`.

---

## 1. Controles Existentes vs. Lacunas

| Controle | Estado Atual | Lacuna para COM-1..9 |
|---|---|---|
| **Isolamento por `tenant_id`** | RLS ativo nas tabelas `commercial_*` (`235`) e validação estrita por domínio (`tenant-policy.ts`). | Garantir `tenant_id` + `territory_id` em todas as novas tabelas de carteira, importação e expansão. |
| **Autorização comercial granular** | `commercial_access_grants` (`228`, `234`) separa admin comum de acesso comercial; `master` tem acesso global. | Adicionar escopo territorial vigente (`territory_memberships`) e permissão explícita para `shared_hq_portfolio` (Eduardo, Henrique e Douglas — D01) e `log_activity_for_other_partner` (D05). |
| **Storage privado** | Bucket privado e políticas (`236`). | Manter anexos comerciais e planilhas de importação em bucket privado com URLs assinadas curtas. |
| **Auditoria** | `233` e `237` auditam alterações comerciais. | Garantir trilha append-only com `actor_user_id` ≠ `credited_representative_id` (D05) e motivo obrigatório em transferências/prorrogações. |
| **Simulação isolada (D10)** | Ainda não existe namespace de simulação separado. | Criar store/tabelas de simulação sem FK de disparo para `commercial_ledger_entries` ou `commercial_payouts`. |

---

## 2. Matriz de Permissões Alvo

| Operação | Master / Admin Comercial Central | Sócio Comercial Sede (D01) | Gestor Territorial | Representante | Financeiro Autorizado |
|---|---|---|---|---|---|
| Carteira compartilhada da sede | Sim (tenant) | Sim (sede) | Não (só seu território) | Não (só próprias) | Leitura mínima |
| Consulta de disponibilidade fora do escopo | Completa (tenant) | Mínima (livre/indisponível) | Mínima (sem PII) | Mínima (sem PII) | Não |
| Importar XLSX/CSV em lote | Sim | Sim (se autorizado) | Território autorizado | Não | Não |
| Reservar (7d) / Proteger (30d) | Sim | Sim | Território autorizado | Próprias | Não |
| Registrar visita de outro sócio (D05) | Sim (com auditoria) | Sim (com auditoria) | Não | Não | Não |
| Gerenciar territórios / exclusividade (D08) | Permissão específica | Não por padrão | Não | Não | Não |
| Simular política comercial (D10) | Sim | Se autorizado | Não | Não | Sim |
| Aprovar política / repasse financeiro | Autoridade segregada | Não automático | Não | Não | Autoridade específica |

---

## 3. Casos de Teste Negativos e de Concorrência Obrigatórios (PostgreSQL / PGlite)
1. **Cross-tenant:** usuário do Tenant A tenta ler/alterar lead, lote ou território do Tenant B por ID direto, RPC ou API → **negado**.
2. **Cross-region:** gestor da Região A tenta ler leads ou equipe da Região B → **negado** (consulta de disponibilidade retorna apenas status mínimo sem PII).
3. **Revogação / expiração de vínculo:** `territory_membership` expirado ou revogado perde acesso imediatamente no servidor.
4. **Ator forjado:** cliente envia `actor_user_id` ou `credited_representative_id` arbitrário sem permissão D05 → **rejeitado no servidor**.
5. **Concorrência de claim/reserva:** duas requisições simultâneas tentando reservar o mesmo lead livre → **exatamente 1 vence**, a outra recebe conflito transacional.
6. **Dedup & reimportação:** reimportar a mesma planilha XLSX/CSV não duplica leads nem sobrescreve proteção/histórico.
7. **Expiração com bloqueio contratual:** lead com contrato/checkout ativo não é liberado automaticamente ao vencer 30d.
8. **Simulação isolada:** executar simulação de política (D10) gera zero registros em `commercial_ledger_entries` e `commercial_payouts`.

