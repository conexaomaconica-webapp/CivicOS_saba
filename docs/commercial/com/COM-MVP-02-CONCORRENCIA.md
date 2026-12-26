# COM-MVP-02 — Evidências e Limitações de Concorrência Real

## 1. Diagnóstico do Ambiente Local
- `docker.exe` instalado em `C:\Program Files\Docker\Docker\resources\bin\docker.exe`, porém o **Docker Desktop daemon encontra-se desligado** (`failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine`).
- Não há instalação nativa de PostgreSQL em `C:\Program Files\PostgreSQL`.

## 2. Posicionamento Técnico Transparente
Conforme diretriz expressa do Gate COM-MVP-02, **testes em PGlite in-process não substituem a homologação multi-sessão TCP em PostgreSQL real**. Portanto:
- **Validado (PGlite):** locks `FOR UPDATE`, `protection_version`, `assignment_version`, `idempotency_key`, `source_activity_id`, `FOR UPDATE SKIP LOCKED` em `expire_commercial_lead_protections` e `Promise.allSettled` (1 vencedor).
- **Pendente (Bloqueio Ambiental):** execução efetiva com 2 conexões TCP independentes em PostgreSQL 16+.

## 3. Script Pronto para Execução Imediata com Docker Desktop
Criado [scripts/com-mvp-02-pg-concurrency.mjs](file:///F:/projetos/saas-platform-com-2a/scripts/com-mvp-02-pg-concurrency.mjs). Assim que o Docker Desktop for iniciado na máquina, execute:

```powershell
docker run --rm -d --name pg-com-mvp02 -e POSTGRES_PASSWORD=postgres -p 54329:5432 postgres:16
$env:DATABASE_URL="postgres://postgres:postgres@127.0.0.1:54329/postgres"
node "F:\projetos\saas-platform-com-2a\scripts\com-mvp-02-pg-concurrency.mjs"
docker stop pg-com-mvp02
```
