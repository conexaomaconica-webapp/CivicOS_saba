# COM-MVP-02.1 — Concorrência Real (Status sem Docker)

## 1. Condição do Ambiente
- Operador informou explicitamente que **Docker não está em uso** nesta estação de trabalho, e não há PostgreSQL nativo instalado (`C:\Program Files\PostgreSQL` ausente).
- Conforme diretriz de transparência técnica, **não** consideramos PGlite in-process como substituto integral de teste multi-sessão TCP em PostgreSQL real.

## 2. Evidências Disponíveis e Alternativa Sem Docker
- **Validado em PGlite:** `FOR UPDATE`, `protection_version`, `assignment_version`, `idempotency_key`, `source_activity_id`, `FOR UPDATE SKIP LOCKED` e `Promise.allSettled` (1 vencedor).
- **Alternativa sem Docker para executar [scripts/com-mvp-02-pg-concurrency.mjs](file:///F:/projetos/saas-platform-com-2a/scripts/com-mvp-02-pg-concurrency.mjs):** apontar `DATABASE_URL` para um **projeto Supabase gratuito descartável de homologação** (nunca produção) e rodar:
  ```powershell
  $env:DATABASE_URL="postgres://<user>:<pass>@<host-homologacao>:5432/postgres"
  node "F:\projetos\saas-platform-com-2a\scripts\com-mvp-02-pg-concurrency.mjs"
  ```

