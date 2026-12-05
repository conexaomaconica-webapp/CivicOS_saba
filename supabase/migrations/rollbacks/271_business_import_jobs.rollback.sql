-- Rollback for candidate migration 271_business_import_jobs.sql
drop table if exists public.business_import_items cascade;
drop table if exists public.business_import_jobs cascade;

