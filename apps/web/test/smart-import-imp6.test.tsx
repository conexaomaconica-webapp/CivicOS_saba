// @vitest-environment jsdom
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SmartImportModal } from '@/components/admin/import/SmartImportModal';
import { listSmartImportJobs, recordSmartImportJob } from '@/lib/import/smart-import-history-service';
import * as serverValidation from '@/lib/import/smart-import-server-validation';
import * as authHelper from '@/lib/admin/admin-auth-helper';
import * as smartImportActions from '@/app/actions/smart-import';
import type { ExistingBusinessContext, ImportAnalysisState } from '@/lib/import/smart-import-types';

const BASE_CONTEXT: ExistingBusinessContext = {
  businessId: 'biz-imp6',
  businessName: 'Empresa IMP-6',
  planTier: 'ouro',
  existingLogoUrl: 'https://cdn/logo.png',
  existingCoverUrl: null,
  galleryCount: 2,
  galleryLimit: 10,
  servicesCount: 1,
  servicesLimit: 10,
  benefitsCount: 0,
  benefitsLimit: 5,
  certificationsCount: 1,
  certificationsLimit: 5,
};

const SAMPLE_ANALYSIS: ImportAnalysisState = {
  rootFolderName: 'Empresa-IMP6',
  items: [],
  services: [],
  benefits: [],
  quotas: [
    { category: 'gallery', label: 'Galeria', existingCount: 2, selectedCount: 0, limit: 10, exceeded: false },
    { category: 'services', label: 'Serviços', existingCount: 1, selectedCount: 0, limit: 10, exceeded: false },
    { category: 'benefits', label: 'Benefícios', existingCount: 0, selectedCount: 0, limit: 5, exceeded: false },
    { category: 'certifications', label: 'Certificações', existingCount: 1, selectedCount: 0, limit: 5, exceeded: false },
  ],
  summary: {
    totalFilesFound: 0,
    validFilesCount: 0,
    selectedFilesCount: 0,
    duplicatesCount: 0,
    incompatibleCount: 0,
    pendingActionsCount: 0,
    ignoredSystemFilesCount: 0,
    quotaAlerts: [],
  },
  keepExistingLogo: true,
  keepExistingCover: true,
};

describe('IMP-6 — Atualização Controlada, Idempotência e Histórico', () => {
  it('migration candidata 271 e rollback possuem tabelas, RLS e rollback limpo', () => {
    const repoRoot = path.resolve(process.cwd(), '..', '..');
    const upSql = fs.readFileSync(
      path.join(repoRoot, 'supabase', 'migrations', '271_business_import_jobs.sql'),
      'utf8',
    );
    const rollbackSql = fs.readFileSync(
      path.join(repoRoot, 'supabase', 'migrations', 'rollbacks', '271_business_import_jobs.rollback.sql'),
      'utf8',
    );

    expect(upSql).toContain('create table if not exists public.business_import_jobs');
    expect(upSql).toContain('create table if not exists public.business_import_items');
    expect(upSql).toContain('enable row level security');
    expect(upSql).toContain('has_platform_admin_access()');
    expect(rollbackSql).toContain('drop table if exists public.business_import_items');
    expect(rollbackSql).toContain('drop table if exists public.business_import_jobs');
  });

  it('recordSmartImportJob e listSmartImportJobs operam em fallback seguro sem migration 271', async () => {
    vi.spyOn(serverValidation, 'verifySmartImportBusinessContext').mockResolvedValue({
      businessId: 'biz-imp6',
      tenantId: 't-1',
      planTier: 'ouro',
      galleryCount: 0,
      galleryLimit: 10,
      servicesCount: 0,
      servicesLimit: 10,
      benefitsCount: 0,
      benefitsLimit: 5,
      certificationsCount: 0,
      certificationsLimit: 5,
      existingLogoUrl: null,
      existingCoverUrl: null,
    });
    vi.spyOn(authHelper, 'assertPlatformAdminAccess').mockResolvedValue({
      user: { id: 'admin-1' },
    } as never);

    vi.spyOn(serverValidation, 'getSmartImportAdminClient').mockReturnValue({
      from: () => ({
        insert: () => ({
          select: () => ({
            single: async () => ({
              data: null,
              error: { message: 'relation "public.business_import_jobs" does not exist' },
            }),
          }),
        }),
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({
                limit: async () => ({
                  data: null,
                  error: { message: 'relation "public.business_import_jobs" does not exist' },
                }),
              }),
            }),
          }),
        }),
      }),
    } as never);

    const rec = await recordSmartImportJob({
      businessId: 'biz-imp6',
      importMode: 'complementary',
      totalItems: 2,
      importedCount: 2,
      skippedCount: 0,
      failedCount: 0,
      items: [],
    });
    expect(rec.persisted).toBe(false);
    expect(rec.warning).toContain('migration 271');

    const listed = await listSmartImportJobs('biz-imp6');
    expect(listed.available).toBe(false);
    expect(listed.jobs).toEqual([]);
  });

  it('SmartImportModal exibe comparativo atual vs pasta e histórico sob demanda', async () => {
    vi.spyOn(smartImportActions, 'listAdminSmartImportJobsAction').mockResolvedValueOnce({
      available: true,
      jobs: [
        {
          id: 'job-1',
          import_mode: 'complementary',
          status: 'completed',
          total_items: 4,
          imported_count: 3,
          skipped_count: 1,
          failed_count: 0,
          created_at: '2026-12-05T10:00:00Z',
          completed_at: '2026-12-05T10:00:05Z',
        },
      ],
    });

    render(
      <SmartImportModal
        isOpen
        onClose={() => {}}
        businessId="biz-imp6"
        businessName="Empresa IMP-6"
        existingContext={BASE_CONTEXT}
        initialAnalysisState={SAMPLE_ANALYSIS}
      />,
    );

    expect(screen.getByText('Complementar (padrão)')).toBeTruthy();
    expect(screen.getByText('Substituição controlada')).toBeTruthy();

    fireEvent.click(screen.getByText('Comparar com cadastro atual'));
    expect(screen.getByText('Comparativo: Cadastro atual vs Pasta selecionada')).toBeTruthy();

    fireEvent.click(screen.getByText('Histórico de importações'));
    await waitFor(() => {
      expect(screen.getByText(/3 importado\(s\), 1 ignorado\(s\)/)).toBeTruthy();
    });
  });
});

