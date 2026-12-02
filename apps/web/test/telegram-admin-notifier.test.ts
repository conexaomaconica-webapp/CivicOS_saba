import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  escapeTelegramHtml,
  notifyTelegramChangeRequestPending,
  notifyTelegramInviteSubmitted,
  notifyTelegramPreviewApproved,
} from '../src/lib/notifications/telegram-admin-notifier';

describe('telegram-admin-notifier', () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://conexaomaconica.com.br';
  });

  afterEach(() => {
    process.env = originalEnv;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('não falha e não chama fetch quando variáveis do Telegram não estão configuradas', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as any;

    const result = await notifyTelegramInviteSubmitted({
      inviteId: 'inv-1',
      businessName: 'Padaria Central',
    });

    expect(result).toEqual({ sent: false, reason: 'missing_env' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('envia os 3 tipos de alerta com HTML escapado e links corretos', async () => {
    process.env.TELEGRAM_BOT_TOKEN = '123456:ABC-TEST';
    process.env.TELEGRAM_CHAT_ID = '-100999888';

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    globalThis.fetch = fetchMock as any;

    const r1 = await notifyTelegramInviteSubmitted({
      inviteId: 'inv-42',
      businessName: 'Silva & Filhos <LTDA>',
      responsibleName: 'João Silva',
      responsiblePhone: '75999990000',
      city: 'Salvador',
      state: 'BA',
      planInterest: 'acacia',
    });
    expect(r1).toEqual({ sent: true });

    const r2 = await notifyTelegramChangeRequestPending({
      requestId: 'req-1',
      businessId: 'biz-10',
      businessName: 'Clínica Esperança',
      entityType: 'service',
      action: 'update',
    });
    expect(r2).toEqual({ sent: true });

    const r3 = await notifyTelegramPreviewApproved({
      businessId: 'biz-10',
      businessName: 'Clínica Esperança',
      slug: 'clinica-esperanca',
      approverName: 'Maria Souza',
      notes: 'Tudo certo',
      autoPublished: true,
    });
    expect(r3).toEqual({ sent: true });

    expect(fetchMock).toHaveBeenCalledTimes(3);

    const [url1, init1] = fetchMock.mock.calls[0]!;
    expect(url1).toBe('https://api.telegram.org/bot123456:ABC-TEST/sendMessage');
    const body1 = JSON.parse(init1.body);
    expect(body1.chat_id).toBe('-100999888');
    expect(body1.parse_mode).toBe('HTML');
    expect(body1.text).toContain('Convite preenchido pelo anunciante');
    expect(body1.text).toContain('Silva &amp; Filhos &lt;LTDA&gt;');
    expect(body1.text).toContain('https://conexaomaconica.com.br/admin/empresas/convites/inv-42');

    const body2 = JSON.parse(fetchMock.mock.calls[1]![1].body);
    expect(body2.text).toContain('Pendência de aprovação do anunciante');
    expect(body2.text).toContain('Alteração — Serviço');
    expect(body2.text).toContain('https://conexaomaconica.com.br/admin/aprovacoes');

    const body3 = JSON.parse(fetchMock.mock.calls[2]![1].body);
    expect(body3.text).toContain('Página aprovada e publicada automaticamente');
    expect(body3.text).toContain('https://conexaomaconica.com.br/guia/clinica-esperanca');
  });

  it('nunca lança exceção em caso de erro de rede ou HTTP', async () => {
    process.env.TELEGRAM_BOT_TOKEN = '123456:ABC-TEST';
    process.env.TELEGRAM_CHAT_ID = '-100999888';

    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down')) as any;
    const res = await notifyTelegramPreviewApproved({
      businessId: 'biz-1',
      businessName: 'Empresa Teste',
      autoPublished: true,
    });
    expect(res).toEqual({ sent: false, reason: 'network_error' });

    expect(escapeTelegramHtml('A & B < C > D')).toBe('A &amp; B &lt; C &gt; D');
  });
});

