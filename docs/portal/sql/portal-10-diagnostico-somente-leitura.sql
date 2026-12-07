-- PORTAL-10I — Diagnóstico Somente Leitura de Titularidade, Vínculos e Pagamentos
-- Executar manualmente no SQL Editor do Supabase oficial (somente leitura).

BEGIN READ ONLY;

-- 1. Empresas sem owner_id vinculado
SELECT id, tenant_id, name, commercial_status, publication_status, created_at
FROM public.businesses
WHERE owner_id IS NULL
ORDER BY created_at DESC;

-- 2. Empresas cujo owner_id aponta para conta administrativa (conflito potencial de titularidade)
SELECT b.id AS business_id, b.name AS business_name, b.tenant_id, p.role AS owner_role,
       b.commercial_status, b.publication_status
FROM public.businesses b
JOIN public.profiles p ON p.id = b.owner_id
WHERE LOWER(COALESCE(p.role, '')) IN ('admin', 'superadmin', 'platform_admin', 'master', 'socio_admin')
ORDER BY b.created_at DESC;

-- 3. Empresas com pagamento confirmado (payments/invoices) mas commercial_status inconsistente
SELECT b.id, b.name, b.commercial_status, b.publication_status,
       COUNT(DISTINCT p.id) FILTER (WHERE LOWER(p.status) IN ('paid', 'confirmed', 'received', 'approved')) AS paid_payments,
       COUNT(DISTINCT i.id) FILTER (WHERE LOWER(i.status) = 'paid') AS paid_invoices
FROM public.businesses b
LEFT JOIN public.payments p ON p.business_id = b.id
LEFT JOIN public.invoices i ON i.business_id = b.id
GROUP BY b.id, b.name, b.commercial_status, b.publication_status
HAVING (COUNT(DISTINCT p.id) FILTER (WHERE LOWER(p.status) IN ('paid', 'confirmed', 'received', 'approved')) > 0
     OR COUNT(DISTINCT i.id) FILTER (WHERE LOWER(i.status) = 'paid') > 0)
   AND COALESCE(b.commercial_status, '') NOT IN ('pagamento_confirmado', 'publicado');

-- 4. Empresas com vínculo maçônico aprovado mas ainda marcadas como pendentes em commercial_status
SELECT b.id, b.name, b.commercial_status, bml.status AS masonic_link_status
FROM public.businesses b
JOIN public.business_masonic_links bml ON bml.business_id = b.id
WHERE LOWER(bml.status) IN ('approved', 'active', 'verified')
  AND COALESCE(b.commercial_status, '') IN ('', 'pre_cadastro', 'em_analise');

-- 5. Empresas sem plano reconhecido (plan_tier nulo ou legado)
SELECT id, name, plan_tier, commercial_status, publication_status
FROM public.businesses
WHERE plan_tier IS NULL OR LOWER(plan_tier) NOT IN ('esquadro', 'compasso', 'acacia');

-- 6. Divergências de tenant entre businesses e business_members
SELECT bm.business_id, b.tenant_id AS business_tenant_id, bm.user_id
FROM public.business_members bm
JOIN public.businesses b ON b.id = bm.business_id
JOIN public.profiles p ON p.id = bm.user_id
WHERE p.tenant_id IS NOT NULL AND p.tenant_id <> b.tenant_id;

COMMIT;
