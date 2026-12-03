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

export interface ImagenEnLote {
  qid: string;
  imagen: string | null;
  descripcion: string | null;
}

export const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
export const SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';
export const WIKIDATA_TIMEOUT_MS = 12000;
export const WIKIDATA_USER_AGENT =
  'PolicheckBot/1.0 (https://policheck.gathva.workers.dev)';

// Wikidata responde vacío cuando se satura en vez de devolver un error. Se
// reintenta con espera creciente y se deja una pausa entre políticos del lote
// para no provocar ese límite.
export const ESPERAS_REINTENTO_VACIO_MS = [800, 2000, 4000] as const;
export const ESPERA_RATE_LIMIT_MS = 5000;
export const PAUSA_ENTRE_POLITICOS_MS = 1200;

export type EstadoBusqueda = 'ok' | 'sin_resultado' | 'rate_limit' | 'error';

export interface ResultadoBusquedaDetallada {
  resultado: ResultadoBusqueda;
  estado: EstadoBusqueda;
}

export function dormir(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

type RespuestaWikidata =
  | { ok: true; data: Record<string, unknown> | null }
  | { ok: false; motivo: 'rate_limit' | 'error' };

function esLimiteExplicito(status: number, cuerpo: string): boolean {
  if (status === 429) return true;
  const texto = cuerpo.toLowerCase();
  return texto.includes('ratelimited') || texto.includes('too many');
}

async function consultarWikidata(url: string): Promise<RespuestaWikidata> {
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

    const cuerpo = await response.text();

    if (esLimiteExplicito(response.status, cuerpo)) {
      console.error('[wikidata] Límite de peticiones de Wikidata:', {
        status: response.status,
        url,
      });
      return { ok: false, motivo: 'rate_limit' };
    }

    if (!response.ok) {
      console.error('[wikidata] Respuesta HTTP no válida:', {
        status: response.status,
        url,
      });
      return { ok: false, motivo: 'error' };
    }

    try {
      const data = JSON.parse(cuerpo) as unknown;
      return {
        ok: true,
        data: data && typeof data === 'object' ? (data as Record<string, unknown>) : null,
      };
    } catch {
      console.error('[wikidata] Respuesta JSON no válida:', { url });
      return { ok: false, motivo: 'error' };
    }
  } catch (error) {
    console.error('[wikidata] Error consultando la API:', {
      error: error instanceof Error ? error.message : error,
      url,
    });
    return { ok: false, motivo: 'error' };
  } finally {
    clearTimeout(timeout);
  }
}

interface BusquedaInterna {
  entidades: EntidadWikidata[];
  estado: EstadoBusqueda;
}

async function buscarEntidadesInterno(nombre: string): Promise<BusquedaInterna> {
  const busqueda = nombre.trim();
  if (busqueda.length === 0) return { entidades: [], estado: 'sin_resultado' };

  const params = new URLSearchParams({
    action: 'wbsearchentities',
    search: busqueda,
    language: 'es',
    uselang: 'es',
    format: 'json',
    limit: '5',
  });

  const url = `${WIKIDATA_API}?${params.toString()}`;
  let reintentosVacios = 0;
  let reintentadoLimite = false;

  while (true) {
    const respuesta = await consultarWikidata(url);

    if (!respuesta.ok) {
      // Un 429 o un cuerpo con ratelimited se espera una vez; si insiste, el
      // político queda pendiente para que el siguiente bucle lo reintente.
      if (respuesta.motivo === 'rate_limit') {
        if (!reintentadoLimite) {
          reintentadoLimite = true;
          await dormir(ESPERA_RATE_LIMIT_MS);
          continue;
        }
        return { entidades: [], estado: 'rate_limit' };
      }
      return { entidades: [], estado: 'error' };
    }

    const lista =
      respuesta.data && Array.isArray(respuesta.data.search) ? respuesta.data.search : [];
    const entidades: EntidadWikidata[] = [];
    const vistos = new Set<string>();

    for (const item of lista) {
      const entidad = entidadDesdeRespuesta(item);
      if (!entidad || vistos.has(entidad.id)) continue;
      vistos.add(entidad.id);
      entidades.push(entidad);
    }

    if (entidades.length > 0) {
      return { entidades, estado: 'ok' };
    }

    // Una respuesta vacía puede ser un rate limit silencioso. Se reintenta
    // antes de concluir que la persona no existe en Wikidata.
    if (reintentosVacios < ESPERAS_REINTENTO_VACIO_MS.length) {
      const espera = ESPERAS_REINTENTO_VACIO_MS[reintentosVacios];
      reintentosVacios += 1;
      console.warn('[wikidata] Búsqueda vacía, se reintenta:', {
        nombre: busqueda,
        espera,
      });
      await dormir(espera);
      continue;
    }

    return { entidades: [], estado: 'sin_resultado' };
  }
}

// Devuelve todas las entidades de la búsqueda que pasan la verificación, sin
// deducir nada más. La decisión de asignar (o abstenerse por ambigüedad) se
// toma fuera, para que el endpoint pueda auditar el Q-ID elegido.
export async function buscarEntidades(nombre: string): Promise<EntidadWikidata[]> {
  return (await buscarEntidadesInterno(nombre)).entidades;
}

// Variante detallada que además informa si la búsqueda falló por límite o por
// red. El endpoint la usa para no marcar filas que deben reintentarse.
export async function buscarEntidadDetallada(
  nombre: string
): Promise<ResultadoBusquedaDetallada> {
  let estadoFinal: EstadoBusqueda = 'sin_resultado';

  for (const variante of variantesNombre(nombre)) {
    const { entidades, estado } = await buscarEntidadesInterno(variante);

    if (estado === 'rate_limit' || estado === 'error') {
      return { resultado: { ambiguo: false, entidad: null }, estado };
    }

    estadoFinal = estado === 'ok' ? 'sin_resultado' : estado;

    const validas = entidades.filter(esPoliticoChileno);
    if (validas.length > 1) {
      return {
        resultado: { ambiguo: true, candidatos: validas },
        estado: 'ok',
      };
    }
    if (validas.length === 1) {
      return {
        resultado: { ambiguo: false, entidad: validas[0] },
        estado: 'ok',
      };
    }
  }

  return {
    resultado: { ambiguo: false, entidad: null },
    estado: estadoFinal,
  };
}

export async function buscarEntidadConAmbiguedad(
  nombre: string
): Promise<ResultadoBusqueda> {
  return (await buscarEntidadDetallada(nombre)).resultado;
}

// Contrato simple del alcance original: primera entidad válida o null. Ante
// ambigüedad se abstiene para no asignar la foto de otra persona.
export async function buscarEntidad(nombre: string): Promise<EntidadWikidata | null> {
  const resultado = await buscarEntidadConAmbiguedad(nombre);
  return resultado.ambiguo ? null : resultado.entidad;
}

function escaparLiteralSparql(valor: string): string {
  return valor
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function valorTexto(valor: unknown): string | null {
  if (!valor || typeof valor !== 'object') return null;
  const texto = (valor as Record<string, unknown>).value;
  return typeof texto === 'string' ? texto : null;
}

function nombreArchivoDesdeSparql(valor: string | null): string | null {
  if (!valor) return null;
  const limpio = valor.trim();
  if (limpio.length === 0) return null;

  const marca = '/Special:FilePath/';
  const indice = limpio.indexOf(marca);
  const resto = indice >= 0 ? limpio.slice(indice + marca.length) : limpio;
  const sinParametros = resto.split('?')[0];

  if (/^https?:\/\//i.test(sinParametros)) {
    const ultimo = sinParametros.split('/').filter(Boolean).pop();
    if (!ultimo) return null;
    try {
      return decodeURIComponent(ultimo);
    } catch {
      return ultimo;
    }
  }

  try {
    return decodeURIComponent(sinParametros);
  } catch {
    return sinParametros;
  }
}

// Una sola petición SPARQL para todo el lote. Devuelve un mapa por label con
// el Q-ID, el nombre de archivo de Commons (si existe) y la descripción.
export async function buscarImagenesEnLote(
  nombres: string[]
): Promise<Map<string, ImagenEnLote>> {
  const etiquetas = [
    ...new Set(nombres.map((nombre) => nombre.trim()).filter((nombre) => nombre.length > 0)),
  ];
  if (etiquetas.length === 0) return new Map();

  const valores = etiquetas
    .map((etiqueta) => `"${escaparLiteralSparql(etiqueta)}"@es`)
    .join(' ');
  const query = `SELECT ?item ?label ?description ?image WHERE {
  VALUES ?label { ${valores} }
  ?item rdfs:label ?label .
  ?item wdt:P31 wd:Q5 .
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?item schema:description ?description .
             FILTER(lang(?description) IN ("es","en")) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
}
LIMIT 200`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), WIKIDATA_TIMEOUT_MS);

  try {
    const response = await fetch(SPARQL_ENDPOINT, {
      method: 'POST',
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/sparql-results+json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': WIKIDATA_USER_AGENT,
      },
      body: new URLSearchParams({ query, format: 'json' }).toString(),
    });

    if (!response.ok) {
      console.error('[wikidata] Respuesta SPARQL no válida:', {
        status: response.status,
      });
      return new Map();
    }

    const data = (await response.json()) as unknown;
    const resultados =
      data && typeof data === 'object'
        ? (data as Record<string, unknown>).results
        : null;
    const bindings =
      resultados && typeof resultados === 'object'
        ? (resultados as Record<string, unknown>).bindings
        : null;
    if (!Array.isArray(bindings)) return new Map();

    const mapa = new Map<string, ImagenEnLote>();
    for (const binding of bindings) {
      if (!binding || typeof binding !== 'object') continue;
      const raw = binding as Record<string, unknown>;
      const label = valorTexto(raw.label);
      const item = valorTexto(raw.item);
      if (!label || !item) continue;

      const qid = item.split('/').filter(Boolean).pop();
      if (!qid) continue;

      if (!mapa.has(label)) {
        mapa.set(label, {
          qid,
          imagen: nombreArchivoDesdeSparql(valorTexto(raw.image)),
          descripcion: valorTexto(raw.description),
        });
      }
    }

    return mapa;
  } catch (error) {
    console.error('[wikidata] Error consultando SPARQL:', {
      error: error instanceof Error ? error.message : error,
    });
    return new Map();
  } finally {
    clearTimeout(timeout);
  }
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

  const respuesta = await consultarWikidata(`${WIKIDATA_API}?${params.toString()}`);
  if (!respuesta.ok) return null;

  const claims = respuesta.data?.claims;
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
