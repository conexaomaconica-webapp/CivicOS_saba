# Validação Técnica — Bolão Conexão entre Irmãos (Mega da Virada)

**Status da Campanha:** `draft` (rascunho — inscrições bloqueadas até conclusão das configurações pendentes).

## 1. Ambiente e Situação da Migration `278_bolao_da_virada.sql`
- **Conflito de Project Ref detectado (aplicação remota interrompida por segurança — `AGENTS.md` §6):**
  - `supabase/.temp/project-ref`: `hvrsegakpwylodbswnzl`
  - `.env.local` e `apps/web/.env.local` (`NEXT_PUBLIC_SUPABASE_URL`): `https://rwvztwsjcjljphqttiws.supabase.co` (Project Ref: `rwvztwsjcjljphqttiws`)
- **Ação tomada:** A migration [278_bolao_da_virada.sql](../supabase/migrations/278_bolao_da_virada.sql) **não foi aplicada remotamente** devido à divergência entre o vínculo CLI local e a URL de produção no `.env.local`.
- **Antes de aplicar:** Alinhar o vínculo do Supabase CLI para o Project Ref oficial (`rwvztwsjcjljphqttiws`) e conferir `supabase migration list`.

## 2. Segurança das Server Actions e Isolamento
Revisado em [bolao-service.ts](../apps/web/src/lib/bolao/bolao-service.ts) e [278_bolao_da_virada.sql](../supabase/migrations/278_bolao_da_virada.sql):
- **Autenticação/Autorização admin:** Todas as ações administrativas exigem `resolveCanonicalAdminTenant()` (valida `platform_admin` + domínio verificado) e filtram por `tenant_id`.
- **Acesso público a solicitações e upload:** Exigem `referenceCode` + `accessToken` conferido via `crypto.timingSafeEqual` contra `SHA-256(accessToken)`, com escopo no `tenant_id`.
- **Privacidade:** Nenhum `console.log` de CPF, tokens, comprovantes ou credenciais; CPF sempre mascarado na listagem; bucket `bolao-receipts` privado (`public = false`) com URLs assinadas de 120s apenas para admins.
- **Idempotência:** Adicionada chave `idempotency_key` (`uq_bolao_entries_idempotency`) no cadastro e verificação de idempotência na conferência administrativa (`reviewAdminBolaoEntryAction`) para evitar duplicidade em reenvios/refresh.
- **Risco residual documentado:** O rate limit atual (`rateLimitMap`) é em memória por instância serverless; para proteção distribuída em múltiplas instâncias na Vercel, recomenda-se evoluir para store compartilhado (ex.: Redis/Upstash ou tabela/RPC no Supabase).

## 3. Configurações Confirmadas (em `draft`) vs. Pendentes
**Já configuradas no rascunho:**
- Nome: `Bolão Conexão entre Irmãos — Mega da Virada`
- Valor unitário confirmado: `R$ 50,00` (`5000` centavos, `price_confirmed = true`)
- Múltiplas cotas inteiras positivas permitidas
- Data de encerramento prevista: `28/12/2026` (fuso `America/Bahia`)
- Lotérica parceira: `Trevo Loterias` (tarifa de serviço: zero)
- Pix direto para a lotérica com conferência manual (QR Code estático sem confirmação automática)

**Campos ainda pendentes para abertura:**
- Horário exato de encerramento em `28/12/2026` (`closing_at`)
- Responsável operacional da lotérica (`lottery_operator_name`) e CNPJ (`lottery_document`, opcional)
- Chave Pix oficial da lotérica (`pix_key`), nome empresarial do favorecido (`pix_beneficiary_name`) e banco opcional (`pix_bank_name`)
- Contato de atendimento (`support_contact`)
- Link do grupo de WhatsApp (`whatsapp_group_link`)
- Os 7 textos obrigatórios de regras + aviso de privacidade completo

## 4. Testes Executados
- `apps/web/test/bolao-domain.test.ts` — 9 testes (cálculo em centavos, CPF, bloqueio de abertura, prazo no servidor, indicadores confirmados, pagamento divergente, WhatsApp opt-in, validação de comprovante, BR Code Pix).
- `apps/web/test/bolao-flow-validation.test.ts` — 4 suítes de validação de fluxo, CRC-16 + imagem QR Code real (`qrcode.toDataURL`), invariantes de segurança das Server Actions e da migration `278`.
- `pnpm --filter web typecheck` e `pnpm --filter mobile typecheck`: 0 erros.
- **Falha pré-existente no mobile (`apps/mobile/src/business-results.test.tsx`):** Arquivo não rastreado (`??`) anterior às alterações do bolão falha com `TypeError: window.matchMedia is not a function` em `apps/mobile/src/App.tsx:92` (jsdom não implementa `window.matchMedia`). Não foi alterado nem ignorado.

