// Búsqueda en cliente sin dependencias: normaliza mayúsculas, tildes y
// puntuación para comparar nombres y partidos.

const REEMPLAZO_TILDES: Record<string, string> = {
  á: 'a',
  à: 'a',
  ä: 'a',
  â: 'a',
  ã: 'a',
  å: 'a',
  é: 'e',
  è: 'e',
  ë: 'e',
  ê: 'e',
  í: 'i',
  ì: 'i',
  ï: 'i',
  î: 'i',
  ó: 'o',
  ò: 'o',
  ö: 'o',
  ô: 'o',
  õ: 'o',
  ú: 'u',
  ù: 'u',
  ü: 'u',
  û: 'u',
  ñ: 'n',
  ç: 'c',
};

// Devuelve el texto listo para comparar: minúsculas, sin tildes, sin
// puntuación y con espacios colapsados.
export function normalizarBusqueda(texto: string): string {
  return texto
    .toLowerCase()
    .split('')
    .map((caracter) => REEMPLAZO_TILDES[caracter] ?? caracter)
    .join('')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface PoliticoBuscable {
  full_name: string;
  political_party: string | null;
}

// Un político coincide si el término aparece en su nombre o en su partido.
export function coincideConBusqueda(
  politico: PoliticoBuscable,
  consulta: string
): boolean {
  const termino = normalizarBusqueda(consulta);
  if (!termino) return true;

  const nombre = normalizarBusqueda(politico.full_name);
  const partido = normalizarBusqueda(politico.political_party ?? '');

  return nombre.includes(termino) || partido.includes(termino);
}

export function filtrarPoliticos<T extends PoliticoBuscable>(
  politicos: readonly T[],
  consulta: string
): T[] {
  const termino = normalizarBusqueda(consulta);
  if (!termino) return [...politicos];

  return politicos.filter((politico) => {
    const nombre = normalizarBusqueda(politico.full_name);
    const partido = normalizarBusqueda(politico.political_party ?? '');
    return nombre.includes(termino) || partido.includes(termino);
  });
}
