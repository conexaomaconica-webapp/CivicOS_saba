# IMPULSO-1 — Rotatividade Automática e Painel Administrativo

## 1. Visão Geral
O **IMPULSO-1** substitui a ordenação estática alfabética por uma distribuição cíclica determinística no backend (`ensure_business_rotation_cycle` em `supabase/migrations/276_business_smart_rotation.sql`), garantindo que empresas de páginas posteriores alcancem a primeira página ao longo dos ciclos.

## 2. Chaves Administrativas (`/admin/visibilidade`)
- **`rotation_enabled` (padrão `false`):** Liga/desliga a rotatividade. Quando desligada, preserva integralmente a ordenação original da Migration 259 e desativa automaticamente `smart_boost_enabled`, invalidando ciclos ativos.
- **`renewal_interval_hours` (padrão `3`):** Opções `1, 2, 3, 4, 6, 12, 24` horas.
- **`apply_on_home` (padrão `true`)** e **`apply_on_directory_without_search` (padrão `false`)**.
- **Plataformas:** `apply_on_web`, `apply_on_android`, `apply_on_ios`.
- **Ações:** Salvar configurações, Restaurar padrões, Visualizar prévia (dry-run sem gravar métricas ou ciclos) e Gerar nova distribuição (com modal de confirmação).

## 3. Paginação Estável
`public_businesses_search` retorna `rotation_cycle_id` na raiz do JSONB. A Web (`guia-home.tsx`, `DirectoryAllBusinesses.tsx`, `guia/empresas/page.tsx`, `BusinessDirectoryClient.tsx`) propaga `?cycle=<uuid>` na paginação, permitindo que o usuário navegue para a página 2+ mesmo após a virada de ciclo sem duplicidades ou saltos. Ciclos substituídos permanecem consultáveis por 24h (e são limpos após 48h).

## 4. Concorrência e Idempotência
A geração de ciclo utiliza `pg_advisory_xact_lock(hashtext('business_rotation:' || tenant_id || ':' || context_key))` dentro da transação PostgreSQL, evitando geração duplicada sob requisições simultâneas e protegendo contra falhas parciais.

