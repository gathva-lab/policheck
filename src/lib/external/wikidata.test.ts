import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buscarEntidad,
  buscarEntidadConAmbiguedad,
  buscarEntidadDetallada,
  buscarImagenesEnLote,
  creditosCommons,
  esPoliticoChileno,
  obtenerImagen,
  SPARQL_ENDPOINT,
  urlImagenCommons,
  variantesNombre,
  WIKIDATA_USER_AGENT,
  type EntidadWikidata,
} from './wikidata';

const fetchMock = vi.fn();

function jsonResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('variantesNombre', () => {
  it('devuelve completo, nombre + primer apellido y sin tildes en orden', () => {
    expect(variantesNombre('Iván Moreira Barros')).toEqual([
      'Iván Moreira Barros',
      'Iván Moreira',
      'Ivan Moreira',
    ]);
  });

  it('no duplica la variante sin tildes cuando el nombre ya las omite', () => {
    expect(variantesNombre('Ximena Ordenes Neira')).toEqual([
      'Ximena Ordenes Neira',
      'Ximena Ordenes',
    ]);
  });

  it('con dos palabras no recorta el apellido', () => {
    expect(variantesNombre('Yasna Provoste')).toEqual(['Yasna Provoste']);
  });
});

describe('esPoliticoChileno', () => {
  it('acepta una entidad con «senador chileno»', () => {
    const entidad: EntidadWikidata = {
      id: 'Q1',
      label: 'Persona',
      description: 'senador chileno',
    };
    expect(esPoliticoChileno(entidad)).toBe(true);
  });

  it('rechaza una entidad con «futbolista argentino»', () => {
    const entidad: EntidadWikidata = {
      id: 'Q2',
      label: 'Otra persona',
      description: 'futbolista argentino',
    };
    expect(esPoliticoChileno(entidad)).toBe(false);
  });

  it('acepta descripciones en inglés como «Chilean politician»', () => {
    expect(
      esPoliticoChileno({
        id: 'Q7',
        label: 'Persona',
        description: 'Chilean politician',
      })
    ).toBe(true);
  });

  it('rechaza descripciones en inglés de otro ámbito', () => {
    expect(
      esPoliticoChileno({
        id: 'Q8',
        label: 'Otra persona',
        description: 'Argentine footballer',
      })
    ).toBe(false);
  });

  it('es case-insensitive y tolera tildes', () => {
    expect(
      esPoliticoChileno({
        id: 'Q3',
        label: 'Persona',
        description: 'SENADOR CHILENO',
      })
    ).toBe(true);
    expect(
      esPoliticoChileno({
        id: 'Q4',
        label: 'Persona',
        description: 'político chileno',
      })
    ).toBe(true);
  });

  it('exige al menos dos coincidencias de contexto', () => {
    expect(
      esPoliticoChileno({ id: 'Q5', label: 'Persona', description: 'senador' })
    ).toBe(false);
    expect(
      esPoliticoChileno({ id: 'Q6', label: 'Persona', description: 'político argentino' })
    ).toBe(false);
  });
});

describe('urlImagenCommons', () => {
  it('codifica el nombre del archivo y usa width 400', () => {
    expect(urlImagenCommons('Yasna Provoste Campillay.jpg')).toBe(
      'https://commons.wikimedia.org/wiki/Special:FilePath/Yasna%20Provoste%20Campillay.jpg?width=400'
    );
  });

  it('permite configurar el ancho y codifica caracteres especiales', () => {
    expect(urlImagenCommons('Foto (oficial) & más.jpg', 200)).toBe(
      'https://commons.wikimedia.org/wiki/Special:FilePath/Foto%20(oficial)%20%26%20m%C3%A1s.jpg?width=200'
    );
  });

  it('creditosCommons enlaza a la página del archivo sin inventar licencia', () => {
    expect(creditosCommons('Yasna Provoste Campillay.jpg')).toEqual({
      pagina:
        'https://commons.wikimedia.org/wiki/File:Yasna%20Provoste%20Campillay.jpg',
      licencia: 'Wikimedia Commons (ver página del archivo)',
    });
  });
});

describe('buscarEntidadConAmbiguedad', () => {
  it('devuelve ambiguo con los candidatos cuando hay dos entidades válidas', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        search: [
          { id: 'Q100', label: 'Persona A', description: 'senador chileno' },
          { id: 'Q200', label: 'Persona B', description: 'política chilena' },
        ],
      })
    );

    const resultado = await buscarEntidadConAmbiguedad('Persona');

    expect(resultado).toEqual({
      ambiguo: true,
      candidatos: [
        { id: 'Q100', label: 'Persona A', description: 'senador chileno' },
        { id: 'Q200', label: 'Persona B', description: 'política chilena' },
      ],
    });
  });

  it('ignora las entidades que no pasan la verificación', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        search: [
          { id: 'Q100', label: 'Persona A', description: 'futbolista argentino' },
          { id: 'Q200', label: 'Persona B', description: 'senador chileno' },
        ],
      })
    );

    const resultado = await buscarEntidadConAmbiguedad('Persona');

    expect(resultado).toEqual({
      ambiguo: false,
      entidad: { id: 'Q200', label: 'Persona B', description: 'senador chileno' },
    });
  });

  it('buscarEntidad se abstiene (null) ante ambigüedad', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        search: [
          { id: 'Q100', label: 'Persona A', description: 'senador chileno' },
          { id: 'Q200', label: 'Persona B', description: 'ministro chileno' },
        ],
      })
    );

    await expect(buscarEntidad('Persona')).resolves.toBeNull();
  });

  it('usa limit 5 y el User-Agent identificable de Policheck', async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(jsonResponse({ search: [] }));

    const promesa = buscarEntidadConAmbiguedad('Yasna Provoste');
    await vi.runAllTimersAsync();
    await promesa;

    const [url, opciones] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('action=wbsearchentities');
    expect(url).toContain('limit=5');
    expect(opciones.headers).toMatchObject({ 'User-Agent': WIKIDATA_USER_AGENT });
    vi.useRealTimers();
  });
});

describe('tolerancia al rate limit', () => {
  it('reintenta ante una respuesta vacía y termina encontrando la entidad', async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ search: [] }))
      .mockResolvedValueOnce(
        jsonResponse({
          search: [
            {
              id: 'Q5788711',
              label: 'Iván Moreira',
              description: 'senador chileno',
            },
          ],
        })
      );

    const promesa = buscarEntidad('Iván Moreira');
    await vi.runAllTimersAsync();
    const entidad = await promesa;

    expect(entidad).toEqual({
      id: 'Q5788711',
      label: 'Iván Moreira',
      description: 'senador chileno',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('marca rate_limit tras esperar y reintentar una vez', async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response('ratelimited', { status: 429 }))
    );

    const promesa = buscarEntidadDetallada('Iván Moreira Barros');
    await vi.runAllTimersAsync();
    const resultado = await promesa;

    expect(resultado.estado).toBe('rate_limit');
    expect(resultado.resultado).toEqual({ ambiguo: false, entidad: null });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

describe('buscarImagenesEnLote', () => {
  it('parsea la respuesta SPARQL en un mapa por nombre', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        results: {
          bindings: [
            {
              item: { value: 'http://www.wikidata.org/entity/Q5788711' },
              label: { value: 'Iván Moreira' },
              description: { value: 'senador chileno' },
              image: {
                value:
                  'http://commons.wikimedia.org/wiki/Special:FilePath/Iv%C3%A1n%20Moreira.jpg',
              },
            },
            {
              item: { value: 'http://www.wikidata.org/entity/Q123456' },
              label: { value: 'Loreto Carvajal' },
              description: { value: 'senadora chilena' },
            },
          ],
        },
      })
    );

    const mapa = await buscarImagenesEnLote(['Iván Moreira', 'Loreto Carvajal']);

    expect(mapa.get('Iván Moreira')).toEqual({
      qid: 'Q5788711',
      imagen: 'Iván Moreira.jpg',
      descripcion: 'senador chileno',
    });
    expect(mapa.get('Loreto Carvajal')).toEqual({
      qid: 'Q123456',
      imagen: null,
      descripcion: 'senadora chilena',
    });
  });

  it('hace un POST con User-Agent y cuerpo form-urlencoded', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ results: { bindings: [] } }));

    await buscarImagenesEnLote(['Iván Moreira', 'Iván Moreira']);

    const [url, opciones] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(SPARQL_ENDPOINT);
    expect(opciones.method).toBe('POST');
    expect(opciones.headers).toMatchObject({
      'User-Agent': WIKIDATA_USER_AGENT,
      Accept: 'application/sparql-results+json',
    });
    expect(String(opciones.body)).toContain(
      'VALUES+%3Flabel+%7B+%22Iv%C3%A1n+Moreira%22%40es+%7D'
    );
  });
});

describe('obtenerImagen', () => {
  it('devuelve el nombre de archivo de la propiedad P18', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        claims: {
          P18: [
            {
              mainsnak: {
                datavalue: { value: 'Senador Iván Moreira Barros (2022).jpg' },
              },
            },
          ],
        },
      })
    );

    await expect(obtenerImagen('Q123')).resolves.toBe(
      'Senador Iván Moreira Barros (2022).jpg'
    );
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toContain('action=wbgetclaims');
    expect(url).toContain('property=P18');
  });

  it('devuelve null cuando la entidad no tiene P18', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ claims: {} }));

    await expect(obtenerImagen('Q123')).resolves.toBeNull();
  });
});
