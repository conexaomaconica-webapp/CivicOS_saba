# COM-0 — Parecer Final (Gate COM-1)

**Data:** 25/12/2026  
**Base auditada:** `main` @ `a00bfc6`  
**Efeito externo / funcional:** **Nenhum.**

---

## Parecer para iniciar `COM-1`: **GO CONDICIONADO**

**Justificativa:**
1. A fundação comercial anterior (Gates 1A–1E, migrations `228`–`243`), a Expansão Regional (`268`) e o Smart Import (`271`–`273`) já estão consolidados na `main`, reduzindo drasticamente o risco e o esforço — **não há necessidade de recriar** representantes, permissões base, contratos ou estrutura financeira.
2. O escopo de `COM-1` (fundação territorial com internacionalização D07, `territory_memberships`, escopo compartilhado dos 3 sócios D01, flags off por padrão e testes negativos RLS em PostgreSQL/PGlite) é estritamente aditivo e não afeta produção.

### Condições / Decisões Pendentes Antes de Avançar
| # | Pendência | Responsável | Impacto | Bloqueia COM-1? |
|---|---|---|---|---|
| 1 | Autorização expressa para iniciar `COM-1` em branch/worktree isolada (ex.: `feature/com-1-foundation`) | Eduardo | Governança de gates | **Sim** |
| 2 | Confirmar regra de corte dos prazos 7d / 30d (corridos exatos em UTC ou `23:59:59` no fuso do território) | Eduardo | Máquina de disponibilidade (`COM-2E`) | Não (bloqueia `COM-2E`) |
| 3 | Definir eventos elegíveis de "evolução comprovada" e autoridade para prorrogação excepcional | Eduardo | Máquina de disponibilidade (`COM-2E`) | Não (bloqueia `COM-2E`) |
| 4 | Registrar data formal de aprovação para marco D06 (contatos históricos) | Sócios | Transição D06 (`COM-2E`) | Não (bloqueia ativação D06) |
| 5 | Alinhar `supabase/.temp/project-ref` (`hvrsegakpwylodbswnzl`) com o projeto oficial (`.env.local`: `rwvztwsjcjljphqttiws`) antes de qualquer migration remota | Eduardo / Engenharia | Segurança de ambiente (`AGENTS.md` §6) | Não (bloqueia deploy/migration remota) |

### Status dos Demais Gates
- **Produção:** **NO-GO** (até homologação e autorização explícita de release).
- **Política financeira nova / repasses reais (`COM-7`/`COM-8`):** **NO-GO** (permanece em simulação D10 até aprovação societária).
- **Ativação internacional (`COM-9`):** **NO-GO** (arquitetura preparada em `COM-1`, ativação por país em gate próprio).

**Próximo passo:** Aguardar sua autorização expressa para iniciar o **Gate COM-1**.

