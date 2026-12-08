export interface MobileBrazilStateOption {
  uf: string;
  name: string;
}

export const MOBILE_BRAZIL_STATES: readonly MobileBrazilStateOption[] = [
  { uf: 'AC', name: 'Acre' },
  { uf: 'AL', name: 'Alagoas' },
  { uf: 'AP', name: 'Amapá' },
  { uf: 'AM', name: 'Amazonas' },
  { uf: 'BA', name: 'Bahia' },
  { uf: 'CE', name: 'Ceará' },
  { uf: 'DF', name: 'Distrito Federal' },
  { uf: 'ES', name: 'Espírito Santo' },
  { uf: 'GO', name: 'Goiás' },
  { uf: 'MA', name: 'Maranhão' },
  { uf: 'MT', name: 'Mato Grosso' },
  { uf: 'MS', name: 'Mato Grosso do Sul' },
  { uf: 'MG', name: 'Minas Gerais' },
  { uf: 'PA', name: 'Pará' },
  { uf: 'PB', name: 'Paraíba' },
  { uf: 'PR', name: 'Paraná' },
  { uf: 'PE', name: 'Pernambuco' },
  { uf: 'PI', name: 'Piauí' },
  { uf: 'RJ', name: 'Rio de Janeiro' },
  { uf: 'RN', name: 'Rio Grande do Norte' },
  { uf: 'RS', name: 'Rio Grande do Sul' },
  { uf: 'RO', name: 'Rondônia' },
  { uf: 'RR', name: 'Roraima' },
  { uf: 'SC', name: 'Santa Catarina' },
  { uf: 'SP', name: 'São Paulo' },
  { uf: 'SE', name: 'Sergipe' },
  { uf: 'TO', name: 'Tocantins' },
] as const;

const STATE_NAME_BY_UF: Record<string, string> = Object.fromEntries(
  MOBILE_BRAZIL_STATES.map((s) => [s.uf, s.name]),
);

export function normalizeLocationText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function buildMobileCitiesByState(
  businesses: Array<{ city?: string | null; state?: string | null }>,
  availableCities: string[] = [],
  fallbackCitiesByState: Record<string, string[]> = {},
): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};

  for (const item of businesses) {
    const city = typeof item.city === 'string' ? item.city.trim() : '';
    const uf = typeof item.state === 'string' ? item.state.trim().toUpperCase() : '';
    if (!city || uf.length !== 2) continue;
    if (!map[uf]) map[uf] = new Set();
    map[uf]!.add(city);
  }

  for (const rawCity of availableCities) {
    const city = typeof rawCity === 'string' ? rawCity.trim() : '';
    if (!city) continue;
    const alreadyMapped = Object.values(map).some((set) =>
      Array.from(set).some((c) => c.toLowerCase() === city.toLowerCase()),
    );
    if (alreadyMapped) continue;

    let inferredUf = '';
    const normCity = normalizeLocationText(city);
    for (const [uf, cities] of Object.entries(fallbackCitiesByState)) {
      if (cities.some((c) => normalizeLocationText(c) === normCity)) {
        inferredUf = uf;
        break;
      }
    }
    if (!inferredUf && normCity === 'feira de santana') {
      inferredUf = 'BA';
    }
    if (inferredUf) {
      if (!map[inferredUf]) map[inferredUf] = new Set();
      map[inferredUf]!.add(city);
    }
  }

  const out: Record<string, string[]> = {};
  for (const [uf, set] of Object.entries(map)) {
    out[uf] = Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  return out;
}

export interface MobileLocationFilterResult {
  matchesBrazil: boolean;
  matchedCities: Array<{ city: string; uf: string; stateName: string }>;
  matchedStates: Array<{ uf: string; name: string; cityCount: number }>;
}

export function filterMobileLocations(
  query: string,
  citiesByState: Record<string, string[]>,
): MobileLocationFilterResult {
  const norm = normalizeLocationText(query);
  if (!norm) {
    return {
      matchesBrazil: true,
      matchedCities: [],
      matchedStates: [],
    };
  }

  const matchesBrazil =
    'todo o brasil todas as cidades'.includes(norm) || 'brasil'.includes(norm);

  const matchedCities: Array<{ city: string; uf: string; stateName: string }> = [];
  for (const [uf, cities] of Object.entries(citiesByState)) {
    const stateName = STATE_NAME_BY_UF[uf] || uf;
    for (const city of cities) {
      if (
        normalizeLocationText(city).includes(norm) ||
        normalizeLocationText(stateName).includes(norm) ||
        uf.toLowerCase() === norm
      ) {
        matchedCities.push({ city, uf, stateName });
      }
    }
  }
  matchedCities.sort((a, b) => a.city.localeCompare(b.city, 'pt-BR'));

  const matchedStates = MOBILE_BRAZIL_STATES.filter(
    (st) =>
      normalizeLocationText(st.name).includes(norm) ||
      st.uf.toLowerCase().includes(norm),
  ).map((st) => ({
    uf: st.uf,
    name: st.name,
    cityCount: (citiesByState[st.uf] || []).length,
  }));

  return { matchesBrazil, matchedCities, matchedStates };
}

