# COM-MVP-02 — Plano de Configuração do Preview Isolado

## 1. Pré-requisitos Obrigatórios (Antes de Publicar Preview)
1. **Projeto Supabase de Homologação Isolado:** Nunca reutilizar credenciais do Supabase de produção em Preview com gravação.
2. **Variáveis de Ambiente Exclusivas do Preview (Vercel):**
   - `NEXT_PUBLIC_SUPABASE_URL` → URL do projeto Supabase de homologação.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` → Anon key do projeto de homologação.
   - `SUPABASE_SERVICE_ROLE_KEY` → Service role key do projeto de homologação.
   - `FEATURE_COMMERCIAL_MODULE_ENABLED=true`
   - `FEATURE_COM_TERRITORIAL_FOUNDATION_ENABLED=true`
   - `FEATURE_COM_CRM_PORTFOLIO_ENABLED=true`
3. **Proteção e Isolamento:**
   - **Vercel Deployment Protection:** habilitada (acesso autenticado apenas aos sócios/homologadores).
   - **Indexação:** todas as rotas `/comercial/*` exportam `robots: { index: false, follow: false }`.
   - **Dados:** exclusivamente sintéticos (zero planilhas reais).
   - **Integrações externas:** gateways financeiros (Asaas), disparos de e-mail/WhatsApp/push e cron de produção **desativados**.

## 2. Alternativa Local Caso Não Haja Supabase de Homologação Remoto
Caso não deseje criar um segundo projeto Supabase remoto agora:
1. Iniciar o **Docker Desktop** localmente.
2. Subir o banco descartável local (`supabase start` ou container `postgres:16`) e aplicar `282 → 288`.
3. Rodar `pnpm --filter web dev` apontando `.env.local` exclusivamente para o Postgres local e realizar a homologação visual das 4 telas (`/comercial/painel`, `/comercial/carteira`, `/comercial/importacao`, `/comercial/agenda`).
