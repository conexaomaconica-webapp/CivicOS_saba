import { describe, expect, it } from 'vitest';
import { buildMobileCitiesByState, filterMobileLocations } from './location-selector';

describe('mobile location selector helpers', () => {
  it('mapeia cidades para seus respectivos estados a partir das empresas cadastradas', () => {
    const map = buildMobileCitiesByState(
      [
        { city: 'Salvador', state: 'ba' },
        { city: 'Feira de Santana', state: 'BA' },
        { city: 'Campinas', state: 'SP' },
      ],
      ['São Paulo'],
      { SP: ['São Paulo'] },
    );

    expect(map.BA).toEqual(['Feira de Santana', 'Salvador']);
    expect(map.SP).toEqual(['Campinas', 'São Paulo']);
  });

  it('permite buscar Brasil, estado ou cidade ignorando acentos e maiúsculas', () => {
    const map = {
      BA: ['Feira de Santana', 'Salvador'],
      SP: ['São Paulo'],
    };

    const byCity = filterMobileLocations('sao paulo', map);
    expect(byCity.matchedCities).toEqual([
      { city: 'São Paulo', uf: 'SP', stateName: 'São Paulo' },
    ]);
    expect(byCity.matchedStates).toEqual([
      { uf: 'SP', name: 'São Paulo', cityCount: 1 },
    ]);

    const byState = filterMobileLocations('bahia', map);
    expect(byState.matchedCities.map((c) => c.city)).toEqual(['Feira de Santana', 'Salvador']);
    expect(byState.matchedStates).toEqual([
      { uf: 'BA', name: 'Bahia', cityCount: 2 },
    ]);

    const byBrazil = filterMobileLocations('brasil', map);
    expect(byBrazil.matchesBrazil).toBe(true);
  });
});

