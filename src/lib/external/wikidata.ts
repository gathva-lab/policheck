// Cliente mínimo de Wikidata para obtener la foto oficial de un político y su
// página de atribución en Wikimedia Commons. No descarga ni re-aloja imágenes:
// solo resuelve el nombre de archivo y construye URLs públicas de Commons.

export interface EntidadWikidata {
  id: string;
  label: string;
  description: string | null;
}

export type ResultadoBusqueda =
  | { ambiguo: false; entidad: EntidadWikidata | null }
  | { ambiguo: true; candidatos: EntidadWikidata[] };

export const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
export const WIKIDATA_TIMEOUT_MS = 12000;
export const WIKIDATA_USER_AGENT =
  'PolicheckBot/1.0 (https://policheck.gathva.workers.dev)';

// Cada grupo cuenta como una coincidencia aunque aparezcan varias variantes en
// la misma descripción. Así "senador chileno" suma dos y "futbolista argentino"
// suma cero. Se incluyen variantes en inglés porque Wikidata mezcla idiomas.
const GRUPOS_CONTEXTO: readonly string[][] = [
  ['chile', 'chileno', 'chilena', 'chilean'],
  ['politico', 'politica', 'politician', 'political'],
  ['senador', 'senadora', 'senator'],
  ['diputado', 'diputada', 'deputy', 'diputada'],
  ['ministro', 'ministra', 'minister'],
  ['presidente', 'presidenta', 'president'],
];

function sinTildes(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizarTexto(texto: string): string {
  return sinTildes(texto).toLowerCase();
}

// Wikidata suele usar el label corto («Iván Moreira»), no el nombre completo
// del padrón («Iván Moreira Barros»). Se prueban en orden, sin duplicados:
// completo, nombre + primer apellido y esa misma variante sin tildes.
export function variantesNombre(nombreCompleto: string): string[] {
  const completo = nombreCompleto.trim().replace(/\s+/g, ' ');
  if (completo.length === 0) return [];

  const variantes = [completo];
  const partes = completo.split(' ');
  if (partes.length >= 3) {
    const nombreCorto = partes.slice(0, -1).join(' ');
    variantes.push(nombreCorto);
    variantes.push(sinTildes(nombreCorto));
  }

  return [...new Set(variantes)];
}

export function esPoliticoChileno(entidad: EntidadWikidata): boolean {
  if (!entidad.description) return false;
  const descripcion = normalizarTexto(entidad.description);

  const coincidencias = GRUPOS_CONTEXTO.filter((variantes) =>
    variantes.some((variante) => descripcion.includes(variante))
  ).length;

  return coincidencias >= 2;
}

function entidadDesdeRespuesta(valor: unknown): EntidadWikidata | null {
  if (!valor || typeof valor !== 'object') return null;
  const raw = valor as Record<string, unknown>;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) return null;

  const label = typeof raw.label === 'string' ? raw.label : '';
  const description =
    typeof raw.description === 'string' && raw.description.trim().length > 0
      ? raw.description
      : null;

  return { id: raw.id.trim(), label, description };
}

async function consultarWikidata(url: string): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WIKIDATA_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        'User-Agent': WIKIDATA_USER_AGENT,
      },
    });

    if (!response.ok) {
      console.error('[wikidata] Respuesta HTTP no válida:', {
        status: response.status,
        url,
      });
      return null;
    }

    const data = (await response.json()) as unknown;
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch (error) {
    console.error('[wikidata] Error consultando la API:', {
      error: error instanceof Error ? error.message : error,
      url,
    });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Devuelve todas las entidades de la búsqueda que pasan la verificación, sin
// deducir nada más. La decisión de asignar (o abstenerse por ambigüedad) se
// toma fuera, para que el endpoint pueda auditar el Q-ID elegido.
export async function buscarEntidades(nombre: string): Promise<EntidadWikidata[]> {
  const busqueda = nombre.trim();
  if (busqueda.length === 0) return [];

  const params = new URLSearchParams({
    action: 'wbsearchentities',
    search: busqueda,
    language: 'es',
    uselang: 'es',
    format: 'json',
    limit: '5',
  });

  const data = await consultarWikidata(`${WIKIDATA_API}?${params.toString()}`);
  if (!data || !Array.isArray(data.search)) return [];

  const entidades: EntidadWikidata[] = [];
  const vistos = new Set<string>();

  for (const item of data.search) {
    const entidad = entidadDesdeRespuesta(item);
    if (!entidad || vistos.has(entidad.id)) continue;
    vistos.add(entidad.id);
    entidades.push(entidad);
  }

  return entidades;
}

export async function buscarEntidadConAmbiguedad(
  nombre: string
): Promise<ResultadoBusqueda> {
  for (const variante of variantesNombre(nombre)) {
    const validas = (await buscarEntidades(variante)).filter(esPoliticoChileno);
    if (validas.length > 1) {
      return { ambiguo: true, candidatos: validas };
    }
    if (validas.length === 1) {
      return { ambiguo: false, entidad: validas[0] };
    }
  }
  return { ambiguo: false, entidad: null };
}

// Contrato simple del alcance original: primera entidad válida o null. Ante
// ambigüedad se abstiene para no asignar la foto de otra persona.
export async function buscarEntidad(nombre: string): Promise<EntidadWikidata | null> {
  const resultado = await buscarEntidadConAmbiguedad(nombre);
  return resultado.ambiguo ? null : resultado.entidad;
}

export async function obtenerImagen(qid: string): Promise<string | null> {
  const entidad = qid.trim();
  if (entidad.length === 0) return null;

  const params = new URLSearchParams({
    action: 'wbgetclaims',
    entity: entidad,
    property: 'P18',
    format: 'json',
  });

  const data = await consultarWikidata(`${WIKIDATA_API}?${params.toString()}`);
  const claims = data?.claims;
  if (!claims || typeof claims !== 'object') return null;

  const p18 = (claims as Record<string, unknown>).P18;
  if (!Array.isArray(p18)) return null;

  for (const claim of p18) {
    if (!claim || typeof claim !== 'object') continue;
    const mainsnak = (claim as Record<string, unknown>).mainsnak;
    if (!mainsnak || typeof mainsnak !== 'object') continue;
    const datavalue = (mainsnak as Record<string, unknown>).datavalue;
    if (!datavalue || typeof datavalue !== 'object') continue;
    const value = (datavalue as Record<string, unknown>).value;
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
}

export function urlImagenCommons(nombreArchivo: string, ancho = 400): string {
  const archivo = encodeURIComponent(nombreArchivo.trim());
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${archivo}?width=${ancho}`;
}

export interface CreditosCommons {
  pagina: string;
  licencia: string;
}

// La licencia concreta vive en la página del archivo y puede variar entre
// imágenes. No se inventa aquí: se enlaza a la página donde están autor y
// licencia para cumplir la atribución de CC BY-SA.
export function creditosCommons(nombreArchivo: string): CreditosCommons {
  const archivo = encodeURIComponent(nombreArchivo.trim());
  return {
    pagina: `https://commons.wikimedia.org/wiki/File:${archivo}`,
    licencia: 'Wikimedia Commons (ver página del archivo)',
  };
}
