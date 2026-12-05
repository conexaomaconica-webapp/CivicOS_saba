-- Rollback não-destrutivo da migration 273:
-- Remove apenas as triggers de enforce_business_quota_atomic caso necessário isolar o comportamento de cota,
-- preservando integralmente tabelas de histórico, operações e cadastros existentes.
drop trigger if exists trg_enforce_quota_business_media on public.business_media;
drop trigger if exists trg_enforce_quota_business_services on public.business_services;
drop trigger if exists trg_enforce_quota_business_benefits on public.business_benefits;
drop trigger if exists trg_enforce_quota_business_certifications on public.business_certifications;

