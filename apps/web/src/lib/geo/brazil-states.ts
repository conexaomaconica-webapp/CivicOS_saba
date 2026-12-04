export interface BrazilStateOption {
  uf: string;
  name: string;
}

export const BRAZIL_STATES: readonly BrazilStateOption[] = [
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

export function buildCitiesByState(
  businesses: Array<{ city?: string | null; state?: string | null }>,
  fallbackCities: string[] = [],
): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};

  for (const item of businesses) {
    const city = typeof item.city === 'string' ? item.city.trim() : '';
    const uf = typeof item.state === 'string' ? item.state.trim().toUpperCase() : '';
    if (!city || uf.length !== 2) continue;
    if (!map[uf]) map[uf] = new Set();
    map[uf]!.add(city);
  }

  for (const rawCity of fallbackCities) {
    const city = typeof rawCity === 'string' ? rawCity.trim() : '';
    if (!city) continue;
    const alreadyMapped = Object.values(map).some((set) => set.has(city));
    if (!alreadyMapped && city.toLowerCase() === 'feira de santana') {
      if (!map.BA) map.BA = new Set();
      map.BA.add(city);
    }
  }

  const out: Record<string, string[]> = {};
  for (const [uf, set] of Object.entries(map)) {
    out[uf] = Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }
  return out;
}

