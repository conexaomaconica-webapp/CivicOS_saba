# IMP-0 — Auditoria Técnica e Planejamento: Central de Importação Inteligente de Anunciantes

**Branch isolada:** `feature/advertiser-smart-import`  
**Worktree isolado:** `F:/projetos/saas-platform-smart-import`  
**Commit base (`main`):** `e4aaa9a`  
**Status:** IMP-0 concluído (nenhuma alteração funcional aplicada ao Prontuário 360). **Produção: NO-GO.**

---

## 1. Isolamento e Verificação de Conflitos

- Worktree criado em `F:/projetos/saas-platform-smart-import` na branch `feature/advertiser-smart-import` a partir de `main` (`e4aaa9a`).
- Última migration versionada na `main`: `270_directory_banners_action_destinations.sql` (após `268_expansion_regional_module.sql` e `269_business_certifications_dedup_and_rls.sql`).
- **Conflitos potenciais com projetos em andamento:**
  - **Portal do Anunciante (`feature/portal-anunciante-contratacao`, já mesclada em `main`):** A importação no Prontuário 360 não deve alterar `publication_status`, `subscriptions`, `plan_tier`, nem regras de ativação comercial (`advertiser-contracting-state.ts`).
  - **Expansão Regional:** Compartilha o bucket `business-assets`, porém em prefixo distinto (`{tenantId}/expansion/...` vs `{tenantId}/{businessId}/...`). Sem conflito.
  - **Segurança & Multi-tenant:** Toda operação deve validar `assertPlatformAdminAccess()`, `business.tenant_id` e `resolveCanonicalAdminTenant()` no servidor.

---

## 2. Diagnóstico da Arquitetura Atual do Prontuário 360

### 2.1 Componentes e Rotas
- [page.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/app/admin/empresas/%5Bid%5D/page.tsx): Server Component que carrega `getAdminBusiness360Action(id)` e `getAdminBusinessSeoAction(id)` e renderiza `<Company360Client />` + `<BusinessSeoPanel />`.
- [company-360-client.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/app/admin/empresas/%5Bid%5D/company-360-client.tsx): Interface completa de edição manual do anunciante (dados cadastrais, logomarca, capa, galeria, vídeo, certificações de mercado, serviços, benefícios, horários, localização e ações administrativas).
- [seo-panel.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/app/admin/empresas/%5Bid%5D/seo-panel.tsx) + [admin-business-seo.ts](file:///F:/projetos/saas-platform-smart-import/apps/web/src/app/actions/admin-business-seo.ts): Painel de SEO (`seo_title`, `seo_description`, `seo_og_image_url`, `seo_indexable`).

### 2.2 Tabelas e Relacionamentos Reais
- `businesses`: Registro principal (`id`, `tenant_id`, `owner_id`, `slug`, `name`, `legal_name`, `cnpj_cpf`, `description`, `plan_tier`, `publication_status`, `is_active`, `logo_url`, `seo_title`, `seo_description`, `seo_og_image_url`, `seo_indexable`).
- `business_responsibles`: Responsável/empresário vinculado (`business_id`, `name`, `business_role`, `community_label`, `organization`, `whatsapp`, `avatar_url`).
- `business_masonic_links`: Vínculo maçônico (`business_id`, `organization_id`, `status`, `eligibility_type`, etc. — **protegido contra alteração via importação**).
- `business_categories`: Categoria principal (`is_primary = true`) e secundárias (`categories`).
- `business_locations`: Endereço e coordenadas (`street`, `number`, `complement`, `neighborhood`, `city`, `state`, `postal_code`, `latitude`, `longitude`, `is_headquarters`).
- `business_hours`: Horários de funcionamento.
- `business_contacts`: Telefone, WhatsApp, e-mail, site, redes sociais.
- `business_media`: Capa (`media_type = 'cover'` ou `image` com `display_order = 0`), Galeria (`media_type = 'image'` / `'gallery'` com `display_order >= 1`) e Vídeo institucional (`media_type = 'video'`, URL `https://`).
- `business_services`: Serviços (`title`, `description`, `image_url`, `display_order`, `is_active`).
- `business_benefits`: Benefícios/vantagens (`title`, `description`, `discount_percentage`, `external_url`, `is_active`).
- `business_certifications`: Certificações de mercado (`tenant_id`, `business_id`, `image_url`, `storage_path`, `content_hash`, `display_order`, `zoom_percent`).
- `business_attributes`: Metadados visuais (`logo_background_color`, `logo_zoom`, `logo_offset_y`, `logo_fit_mode`, `cover_zoom`, `cover_offset_y`, `cover_fit_mode`, `cover_background_color`).
- `subscriptions`, `plan_entitlements`, `plan_payment_rules`: Controle de plano e cotas.
- **Módulos NÃO existentes atualmente:** Não existem módulos de **Produtos** nem de **Documentos privados** no Prontuário 360. Conforme diretriz do projeto, não serão criados novos módulos artificiais; pastas `Produtos/` e `Documentos/` serão tratadas como não suportadas/não classificadas com aviso claro.

### 2.3 Serviços Reutilizáveis em `admin-businesses-service.ts`
- **Autorização:** `assertPlatformAdminAccess()` (`admin-auth-helper.ts`).
- **Validação de imagens:** `isSupportedImage(bytes)` (magic bytes JPEG, PNG, WebP).
- **Assets (Logo, Capa, Galeria):** `uploadAdminBusinessAssetAction` (máx. **5 MB** para logo/capa/galeria, bucket `business-assets`, caminho `{tenant_id}/{business_id}/{assetType}/{uuid}.{ext}`) + `manageAdminMediaAction` (`update_logo`, `update_cover`, `add_gallery`, `reorder_gallery`, `set_video`).
- **Serviços:** `uploadAdminServiceImageAction` (máx. **10 MB**, caminho `{tenant_id}/{business_id}/services/{uuid}.{ext}`) + `manageAdminServiceAction`.
- **Benefícios:** `manageAdminBenefitAction`.
- **Certificações:** `uploadAdminBusinessCertificationAction` (máx. **2 MB**, limite 3, exclusivo Plano Acácia, deduplicação por `content_hash` SHA-256).
- **Dados cadastrais:** `updateAdminBusinessDetailsAction`.
- **Planilha XLSX:** pacote `xlsx` (`^0.18.5`) já instalado em `apps/web/package.json`.

### 2.4 Cotas Canônicas Vigentes (`CANONICAL_FEATURE_LIMITS` + `plan_entitlements`)
- **Esquadro (`bronze`):** 1 foto na galeria, 2 serviços, 0 benefícios, 0 vídeos, 0 certificações.
- **Compasso (`prata`):** 6 fotos na galeria, 5 serviços, 3 benefícios, 0 vídeos, 0 certificações.
- **Acácia (`ouro`):** 10 fotos na galeria, 10 serviços, 5 benefícios, 1 vídeo institucional, até 3 certificações de mercado.

---

## 3. Proposta de Interface, Pastas, Classificação e Armazenamento

### 3.1 Interface no Prontuário 360
- Adicionar botão/barra discreta no topo do Prontuário 360 ([company-360-client.tsx](file:///F:/projetos/saas-platform-smart-import/apps/web/src/app/admin/empresas/%5Bid%5D/company-360-client.tsx), próximo às ações do cabeçalho), visível **apenas** quando `ADVERTISER_SMART_IMPORT_ENABLED=true`:
  - **"Importação Inteligente"** (abre drawer/modal amplo em 6 etapas: Seleção da pasta -> Análise -> Prévia e revisão -> Confirmação -> Processamento -> Resultado).
  - **"Baixar modelo de pastas"** (`modelo-importacao-anunciante.zip`).
  - **"Histórico de importações"**.
- Zero emojis; ícones `lucide-react` no padrão institucional (`#3B0B14`, `#C9A227`, fundo `#FAF7F2`).

### 3.2 Seleção de Pasta e Modelo ZIP
- Seleção principal via `<input type="file" webkitdirectory multiple />` + `webkitRelativePath` (compatível com Chrome, Edge, Firefox e Safari desktop modernos), com fallback opcional de envio via `.zip` na etapa evolutiva.
- Geração do `modelo-importacao-anunciante.zip` no servidor/cliente contendo apenas as pastas compatíveis com o Prontuário 360 atual: `Logomarca/`, `Capa/`, `Galeria/`, `Serviços/01 - Exemplo de Serviço/`, `Benefícios/01 - Exemplo de Benefício/`, `Certificações/`, `Vídeos/` e `Dados/LEIA-ME.txt` (+ `dados-anunciante.xlsx` na etapa IMP-5).

### 3.3 Estratégia de Classificação
- Normalização de segmentos de `webkitRelativePath`: remover acentos (NFD), converter para minúsculas, normalizar espaços/hífens/underscores.
- Classificação contextual por caminho da subpasta (ex.: imagens dentro de `Servicos/01 - Venda/` pertencem àquele serviço, nunca à `Logomarca/`).
- Pastas desconhecidas ou não suportadas (`Produtos/`, `Documentos/`) vão para **Arquivos não classificados**, permitindo reclassificação manual ou descarte explícito sem perda silenciosa.

### 3.4 Estratégia de Armazenamento e Otimização
- Reutilizar o bucket `business-assets` e os prefixos existentes (`{tenantId}/{businessId}/...`).
- Validação real por magic bytes no servidor (`isSupportedImage`), rejeição de SVG/executáveis, cálculo de hash SHA-256 para deduplicação, e otimização no cliente/navegador via `<canvas>` (respeitando transparência em PNG/WebP, corrigindo orientação EXIF e redimensionando antes do upload para respeitar os limites de 2 MB / 5 MB / 10 MB sem perda visual).

---

## 4. Necessidade de Migrations

- **IMP-1 a IMP-5:** **Nenhuma migration necessária** (toda persistência reutiliza `businesses`, `business_media`, `business_services`, `business_benefits`, `business_certifications` e `admin_audit_logs`).
- **IMP-6 (Histórico dedicado de importações):** Avaliar criação da tabela `public.business_import_jobs` (e `business_import_items`) com RLS restrita a `has_platform_admin_access()`, FK `(tenant_id, business_id)` para `businesses(tenant_id, id)` e índice por `(tenant_id, business_id, created_at DESC)`. A numeração da migration será verificada no momento da entrega de IMP-6 (próxima livre hoje seria `271`). Rollback: `DROP TABLE IF EXISTS public.business_import_items, public.business_import_jobs;`.

---

## 5. Segurança, Concorrência e Riscos

- **Multi-tenant & Segurança:** Todas as ações validam `assertPlatformAdminAccess()`, verificam `business.tenant_id` no servidor e nunca aceitam alteração de `tenant_id`, `plan_tier`, `publication_status` ou `subscriptions`.
- **Cotas e Concorrência:** Processamento sequencial ou com concorrência controlada (máx. 2–3 uploads paralelos) e verificação de cota no servidor antes de cada gravação; em caso de falha de insert no banco após upload no Storage, apenas o arquivo recém-enviado é removido (nunca arquivos preexistentes).
- **Riscos de Regressão:** Baixos com o uso da feature flag `ADVERTISER_SMART_IMPORT_ENABLED` (desativada por padrão em produção) e reutilização das Server Actions já homologadas.

---

## 6. Plano das Etapas IMP-1 a IMP-8

1. **IMP-1:** Feature flag `ADVERTISER_SMART_IMPORT_ENABLED`, entrada no Prontuário 360, seleção de pasta (`webkitdirectory`) e download de `modelo-importacao-anunciante.zip`.
2. **IMP-2:** Motor de normalização, classificação contextual, detecção de duplicidades/cotas/proporções e tela de prévia sem persistência.
3. **IMP-3:** Importação real de Logomarca, Capa, Galeria e Certificações reutilizando os serviços existentes + progresso e tratamento de falhas parciais.
4. **IMP-4:** Importação de subpastas de Serviços e Benefícios (leitura de título, ordem, imagem e `.txt` de descrição, com revisão de campos obrigatórios).
5. **IMP-5:** Leitura segura de `dados-anunciante.xlsx` (usando `xlsx` já instalado, sem fórmulas/macros, sem sobrescrever campos vazios ou campos protegidos).
6. **IMP-6:** Modos Complementar/Atualizar/Substituir controlado, histórico de importações (`business_import_jobs`) e reprocessamento de falhas.
7. **IMP-7:** Bateria completa de testes unitários, integração, segurança/RLS, concorrência e homologação visual.
8. **IMP-8:** Documentação final, evidências visuais e parecer GO/NO-GO para liberação controlada.

---

## 7. Recomendação Técnica

- **IMP-0:** **Concluído.**
- **IMP-1:** **GO** para iniciar na branch isolada `feature/advertiser-smart-import` (`F:/projetos/saas-platform-smart-import`).
- **Produção:** **NO-GO** (manter `ADVERTISER_SMART_IMPORT_ENABLED=false` até conclusão de IMP-7/IMP-8).

