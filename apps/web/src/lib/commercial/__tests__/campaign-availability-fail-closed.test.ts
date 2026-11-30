import { describe, expect, it, vi } from 'vitest';
import { validateCampaignEnrollment } from '../campaign-availability-service';

const input = { tenantId: 'tenant', targetDocument: '123', targetEmail: 'test@example.test' };
const campaign = {
  id: 'campaign', tenant_id: 'tenant', code: 'PEDRA_FUNDAMENTAL',
  status: 'active', allow_admin_exception: true, allow_pending_completion: true,
};
const exception = {
  id: 'exception', campaign_id: 'campaign', status: 'authorized',
  target_document: '123', target_email: 'other@example.test',
};

function client(campaignResult: () => unknown = () => ({ data: campaign }), rpc = vi.fn()) {
  const records = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue({ data: [exception] }),
    maybeSingle: vi.fn().mockImplementation(campaignResult),
  };
  return { from: vi.fn().mockReturnValue(records), rpc };
}

describe('Pedra Fundamental availability fails closed', () => {
  it.each([
    ['missing campaign', () => ({ data: null })],
    ['PostgREST error', () => ({ data: campaign, error: { code: 'PGRST000' } })],
    ['unknown state', () => ({ data: { ...campaign, status: null } })],
    ['timeout', () => { throw new Error('timeout'); }],
  ] as const)('blocks %s', async (_name, source) => {
    const db = client(source);
    await expect(validateCampaignEnrollment(db, input)).resolves.toMatchObject({ allowed: false });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['PostgREST error', { data: [{ allowed: true }], error: { code: 'PGRST000' } }],
    ['empty response', { data: [] }],
    ['invalid confirmation', { data: [{ allowed: 'true' }] }],
    ['exception consumption refusal', { data: [{ allowed: false, reason: 'CAMPAIGN_PAUSED' }] }],
  ])('blocks reservation on %s', async (_name, response) => {
    const rpc = vi.fn().mockResolvedValue(response);
    await expect(validateCampaignEnrollment(client(undefined, rpc), { ...input, consumeSlot: true }))
      .resolves.toMatchObject({ allowed: false });
  });

  it('blocks a reservation timeout even if a read would allow enrollment', async () => {
    const rpc = vi.fn().mockRejectedValue(new Error('timeout'));
    await expect(validateCampaignEnrollment(client(undefined, rpc), { ...input, consumeSlot: true }))
      .resolves.toMatchObject({ allowed: false });
  });

  it('requires all bindings to match even with the exception ID', async () => {
    const db = client(() => ({ data: { ...campaign, status: 'paused' } }));
    await expect(validateCampaignEnrollment(db, { ...input, exceptionId: exception.id }))
      .resolves.toMatchObject({ allowed: false });
  });
});
