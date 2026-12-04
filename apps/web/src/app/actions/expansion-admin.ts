'use server';

import { revalidatePath } from 'next/cache';
import {
  createExpansionMediaSignedUpload,
  getExpansionAdminOverview,
  saveExpansionEditorialMedia,
  updateExpansionLeadStage,
  upsertExpansionLodge,
  type ExpansionAdminFilters,
  type ExpansionLodgeRecord,
} from '@/lib/expansion/admin-expansion-service';
import type { ExpansionPipelineStage } from '@/lib/expansion/expansion-leads-service';

export async function getExpansionAdminOverviewAction(filters?: ExpansionAdminFilters) {
  return getExpansionAdminOverview(filters);
}

export async function updateExpansionLeadStageAction(
  leadId: string,
  nextStage: ExpansionPipelineStage,
  note?: string,
) {
  const res = await updateExpansionLeadStage(leadId, nextStage, note);
  revalidatePath('/admin/expansao');
  return res;
}

export async function upsertExpansionLodgeAction(input: {
  lodgeName: string;
  potency?: string;
  city: string;
  state?: string;
  contactStatus: ExpansionLodgeRecord['contact_status'];
  notes?: string;
}) {
  const res = await upsertExpansionLodge(input);
  revalidatePath('/admin/expansao');
  return res;
}

export async function createExpansionMediaSignedUploadAction(input: {
  kind: 'video' | 'map';
  contentType: string;
  regionSlug?: string;
}) {
  return createExpansionMediaSignedUpload(input);
}

export async function saveExpansionEditorialMediaAction(input: {
  regionSlug?: string;
  heroVideoUrl?: string | null;
  conceptualMapImageUrl?: string | null;
  officialPdfUrl?: string | null;
}) {
  const res = await saveExpansionEditorialMedia(input);
  revalidatePath('/admin/expansao');
  revalidatePath('/expansao');
  return res;
}

