import { describe, expect, it } from 'vitest';
import { buildCitiesByState, filterBrazilLocations } from '@/lib/geo/brazil-states';

describe('filterBrazilLocations', () => {
  const citiesByState = buildCitiesByState([
    { city: 'Feira de Santana', state: 'BA' },
    { city: 'Salvador', state: 'BA' },
    { city: 'São Paulo', state: 'SP' },
  ]);

  it('filtra cidades e estados sem depender de acentuação', () => {
    const res = filterBrazilLocations('sao paulo', citiesByState);
    expect(res.matchedCities).toEqual([
      { city: 'São Paulo', uf: 'SP', stateName: 'São Paulo' },
    ]);
    expect(res.matchedStates).toEqual([
      { uf: 'SP', name: 'São Paulo', cityCount: 1 },
    ]);
  });

  it('identifica Todo o Brasil e estados com contagem de cidades', () => {
    const res = filterBrazilLocations('brasil', citiesByState);
    expect(res.matchesBrazil).toBe(true);

    const baRes = filterBrazilLocations('BA', citiesByState);
    expect(baRes.matchedStates[0]).toEqual({ uf: 'BA', name: 'Bahia', cityCount: 2 });
    expect(baRes.matchedCities.map((c) => c.city)).toEqual(['Feira de Santana', 'Salvador']);
  });
});

