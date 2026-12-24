// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { BusinessResults } from './App';
import type { MobileGuideSponsoredBusiness } from './guide-data';

it('alterna entre lista, grade e mapa preservando as empresas e o selo no modo grade', async () => {
  const business: MobileGuideSponsoredBusiness = {
    id: '1', slug: 'oficina', name: 'Oficina', city: null, state: null, logo_url: null,
    cover_url: null, description: null, category_name: null, category_slug: null,
    plan_tier: 'acacia', is_featured: false, is_pedra_fundamental: true,
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  const select = async (label: string) => {
    const button = Array.from(container.querySelectorAll<HTMLButtonElement>('[aria-pressed]'))
      .find((element) => element.textContent === label);
    expect(button).toBeDefined();
    await act(async () => button!.click());
    expect(button!.getAttribute('aria-pressed')).toBe('true');
  };
  try {
    await act(async () => root.render(<BusinessResults businesses={[business]} onSelectBusiness={vi.fn()} />));
    expect(container.querySelector('.directory-results-list')?.textContent).toContain('Oficina');
    expect(container.querySelector('.card-pedra-seal-img')).toBeNull();
    await select('Grade');
    expect(container.querySelector('.directory-results-grid .card-pedra-seal-img')).toBeTruthy();
    await select('Mapa');
    expect(container.querySelector('.map-leaflet-box')).toBeTruthy();
    expect(container.textContent).toContain('Nenhuma empresa encontrada para este filtro no mapa.');
    await select('Lista');
    expect(container.querySelector('.directory-results-list')?.textContent).toContain('Oficina');
  } finally {
    await act(async () => root.unmount());
  }
});
