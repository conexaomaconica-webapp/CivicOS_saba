# IMPULSO — Arquitetura Técnica

## 1. Camadas
- **PostgreSQL / Supabase (`supabase/migrations/276_business_smart_rotation.sql`):**
  - `business_rotation_settings`
  - `business_rotation_cycles`
  - `business_rotation_items`
  - `business_rotation_history`
  - `ensure_business_rotation_cycle(...)`
  - `public_businesses_search(...)` (retrocompatível, 3 parâmetros opcionais com `DEFAULT NULL`)
- **Backend TypeScript (`apps/web/src/lib/directory/`):**
  - `smart-rotation-engine.ts`: motor puro determinístico, validação de pesos, dry-run preview e simulador multi-escala.
  - `smart-rotation-service.ts`: Server Actions administrativas autenticadas com auditoria em `admin_audit_logs` e invalidação de cache (`revalidatePath`).
- **Interface Administrativa (`apps/web/src/app/admin/visibilidade/`):**
  - `page.tsx` + `visibilidade-client.tsx` + item em `AdminSidebar.tsx`.
- **Consumo Público:**
  - Web Home (`guia-home.tsx` + `DirectoryAllBusinesses.tsx`)
  - Web Diretório (`guia/empresas/page.tsx` + `BusinessDirectoryClient.tsx`)
  - Live Search (`api/directory/live-search/route.ts`, `p_origin: 'live_search'` — sem rotação)
  - Mobile BFF (`api/mobile/guide/route.ts`, detecção `android`/`ios`) e `apps/mobile/src/guide-data.ts` (compatível sem alteração obrigatória).

## 2. Isolamento Territorial e Multi-Tenant
Cada ciclo é chaveado por `(tenant_id, context_key)`, onde `context_key` normaliza `state` e `city` (`'all'`, `'state=ba'`, `'city=salvador'`, `'state=ba|city=salvador'`). Cidades e tenants distintos possuem filas e históricos independentes.

