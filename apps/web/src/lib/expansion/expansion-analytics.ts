'use client';

export type ExpansionAnalyticsEvent =
  | 'expansion_page_view'
  | 'expansion_platform_click'
  | 'expansion_android_click'
  | 'expansion_ios_click'
  | 'expansion_plans_click'
  | 'expansion_manager_cta_click'
  | 'expansion_form_start'
  | 'expansion_form_submit'
  | 'expansion_presentation_request'
  | 'expansion_whatsapp_click'
  | 'expansion_share_click'
  | 'expansion_pdf_download';

/**
 * Rastreamento institucional da página /expansao.
 * Bloqueado para envio remoto até EXP-5 (NEXT_PUBLIC_EXPANSION_ANALYTICS_ACTIVE=true).
 * Nunca envia dados pessoais nem altera contadores de visualização de empresas.
 */
export function trackExpansionEvent(
  eventName: ExpansionAnalyticsEvent,
  metadata?: Record<string, string | number | boolean | null | undefined>,
): void {
  if (typeof window === 'undefined') return;

  const isAnalyticsActive = process.env.NEXT_PUBLIC_EXPANSION_ANALYTICS_ACTIVE === 'true';
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  const entry = {
    event_name: eventName,
    source: 'expansao_bahia',
    ref: ref && /^[a-zA-Z0-9_-]{3,40}$/.test(ref) ? ref : undefined,
    metadata: metadata ?? {},
  };

  if (!isAnalyticsActive) {
    // EXP-1 / EXP-1A: apenas registro local em memória para inspeção, sem gravação no banco remoto.
    if (process.env.NODE_ENV !== 'production') {
      const win = window as unknown as { __EXPANSION_ANALYTICS_LOG__?: unknown[] };
      win.__EXPANSION_ANALYTICS_LOG__ = [...(win.__EXPANSION_ANALYTICS_LOG__ ?? []), entry];
    }
    return;
  }

  try {
    const payload = JSON.stringify(entry);
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/analytics/track', blob);
    }
  } catch {
    // Telemetria nunca bloqueia a experiência do usuário
  }
}
