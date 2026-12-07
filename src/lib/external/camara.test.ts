import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CAMARA_USER_AGENT,
  fetchDiputadosVigentes,
  fetchVotacionDetalle,
  fetchVotacionesPorBoletin,
  nombreCompletoDiputado,
  parsearDiputadosXml,
  parsearVotacionDetalleXml,
  parsearVotacionesXml,
} from './camara';

function fixture(nombre: string): string {
  return readFileSync(new URL(`./__fixtures__/${nombre}`, import.meta.url), 'utf8');
}

const XML_DIPUTADOS = fixture('diputados-muestra.xml');
const XML_VOTACIONES = fixture('votaciones-boletin.xml');
const XML_DETALLE = fixture('detalle-muestra.xml');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('parsearDiputadosXml', () => {
  it('extrae los 3 diputados con dipId y sexo', () => {
    const diputados = parsearDiputadosXml(XML_DIPUTADOS);

    expect(diputados).toHaveLength(3);
    expect(diputados[0]).toEqual({
      dipId: '843',
      nombre: 'René Manuel',
      nombre2: null,
      apellidoPaterno: 'García',
      apellidoMaterno: 'García',
      fechaNacimiento: '1950-05-24T00:00:00',
      sexo: 'Masculino',
    });
    expect(diputados.map((d) => d.dipId)).toEqual(['843', '915', '1009']);
    expect(diputados.every((d) => d.sexo === 'Masculino')).toBe(true);
  });

  it('arma el nombre completo sin el segundo nombre vacío', () => {
    const [primero] = parsearDiputadosXml(XML_DIPUTADOS);
    expect(nombreCompletoDiputado(primero)).toBe('René Manuel García García');
  });

  it('lanza un error accionable si no viene el padrón', () => {
    expect(() => parsearDiputadosXml('<html>Mantenimiento</html>')).toThrow(/diputados/i);
  });
});

describe('parsearVotacionesXml', () => {
  it('extrae al menos una votación del boletín', () => {
    const votaciones = parsearVotacionesXml(XML_VOTACIONES);

    expect(votaciones.length).toBeGreaterThanOrEqual(1);
    expect(votaciones[0]).toEqual({
      id: '91745',
      fecha: '2026-11-25T13:14:46',
      tipo: 'General',
      resultado: 'Aprobado',
      quorum: 'Quorum Simple',
      boletin: '17981-35',
      articulo: 'Votación general',
      tramite: 'SEGUNDO TRÁMITE',
    });
  });

  it('lanza un error accionable si no viene el listado', () => {
    expect(() => parsearVotacionesXml('<html>Error</html>')).toThrow(/votaciones/i);
  });
});

describe('parsearVotacionDetalleXml', () => {
  it('parsea el resumen, los totales y los 3 votos nominales', () => {
    const detalle = parsearVotacionDetalleXml(XML_DETALLE);

    expect(detalle.resumen.id).toBe('91745');
    expect(detalle.resumen.boletin).toBe('17981-35');
    expect(detalle.informe).toBe('PRIMER INFORME');
    expect(detalle.totales).toEqual({
      afirmativos: 127,
      negativos: 0,
      abstenciones: 5,
      dispensados: 0,
    });
    expect(detalle.votos).toHaveLength(3);
    expect(detalle.votos[0]).toEqual({
      dipId: '803',
      nombre: 'René Alinco Bustos',
      opcion: 'Afirmativo',
    });
    expect(detalle.votos.map((v) => v.dipId)).toEqual(['803', '815', '843']);
  });

  it('lanza un error si un voto trae una opción desconocida', () => {
    const xml = XML_DETALLE.replace('>Afirmativo<', '>Inventado<');
    expect(() => parsearVotacionDetalleXml(xml)).toThrow(/opción de voto desconocida/i);
  });
});

describe('fetch del WS de la Cámara', () => {
  it('pide el padrón con User-Agent identificable y decodifica UTF-8', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new TextEncoder().encode(XML_DIPUTADOS), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchMock);

    const diputados = await fetchDiputadosVigentes();

    expect(diputados).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('getDiputados_Vigentes');
    const opciones = fetchMock.mock.calls[0][1] as RequestInit;
    expect((opciones.headers as Record<string, string>)['User-Agent']).toBe(
      CAMARA_USER_AGENT
    );
  });

  it('usa el parámetro prmBoletin en el listado de votaciones', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(XML_VOTACIONES, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const votaciones = await fetchVotacionesPorBoletin('17981-35');

    expect(votaciones[0].id).toBe('91745');
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      'getVotaciones_Boletin?prmBoletin=17981-35'
    );
  });

  it('usa prmVotacionID en el detalle', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(XML_DETALLE, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const detalle = await fetchVotacionDetalle('91745');

    expect(detalle.votos).toHaveLength(3);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      'getVotacion_Detalle?prmVotacionID=91745'
    );
  });

  it('propaga un error accionable cuando el servicio responde HTTP 500', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Falta el parámetro: prmBoletin', { status: 500 }))
    );

    await expect(fetchVotacionesPorBoletin('17981-35')).rejects.toThrow(/HTTP 500/i);
  });
});
