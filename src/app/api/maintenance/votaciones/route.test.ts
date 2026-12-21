import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiputadoCamara, VotacionDetalle, VotacionResumen } from '@/lib/external/camara';
import { aFormatoRpc } from '@/lib/votaciones-rpc';

const h = vi.hoisted(() => {
  const rpc = vi.fn();
  const from = vi.fn(() => {
    throw new Error('La ruta no debe hacer consultas directas a tablas');
  });
  const fetchDiputadosVigentes = vi.fn();
  const fetchVotacionesPorBoletin = vi.fn();
  const fetchVotacionDetalle = vi.fn();

  return {
    rpc,
    from,
    fetchDiputadosVigentes,
    fetchVotacionesPorBoletin,
    fetchVotacionDetalle,
    reset: () => {
      rpc.mockReset();
      from.mockReset();
      fetchDiputadosVigentes.mockReset();
      fetchVotacionesPorBoletin.mockReset();
      fetchVotacionDetalle.mockReset();
    },
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc: h.rpc, from: h.from }),
}));

vi.mock('@/lib/external/camara', async () => {
  const actual =
    await vi.importActual<typeof import('@/lib/external/camara')>('@/lib/external/camara');
  return {
    ...actual,
    fetchDiputadosVigentes: h.fetchDiputadosVigentes,
    fetchVotacionesPorBoletin: h.fetchVotacionesPorBoletin,
    fetchVotacionDetalle: h.fetchVotacionDetalle,
  };
});

const DIPUTADOS: DiputadoCamara[] = [
  {
    dipId: '843',
    nombre: 'René Manuel',
    nombre2: null,
    apellidoPaterno: 'García',
    apellidoMaterno: 'García',
    fechaNacimiento: '1950-05-24T00:00:00',
    sexo: 'Masculino',
  },
  {
    dipId: '915',
    nombre: 'Germán',
    nombre2: null,
    apellidoPaterno: 'Verdugo',
    apellidoMaterno: 'Soto',
    fechaNacimiento: '1948-10-05T00:00:00',
    sexo: 'Masculino',
  },
  {
    dipId: '1009',
    nombre: 'Jorge',
    nombre2: null,
    apellidoPaterno: 'Alessandri',
    apellidoMaterno: 'Vergara',
    fechaNacimiento: '1979-06-08T00:00:00',
    sexo: 'Masculino',
  },
];

const RESUMEN: VotacionResumen = {
  id: '91745',
  fecha: '2026-11-25T13:14:46',
  tipo: 'General',
  resultado: 'Aprobado',
  quorum: 'Quorum Simple',
  boletin: '17981-35',
  articulo: 'Votación general',
  tramite: 'SEGUNDO TRÁMITE',
};

const DETALLE: VotacionDetalle = {
  resumen: RESUMEN,
  totales: { afirmativos: 127, negativos: 0, abstenciones: 5, dispensados: 0 },
  votos: [
    { dipId: '803', nombre: 'René Alinco Bustos', opcion: 'Afirmativo' },
    { dipId: '815', nombre: 'Sergio Bobadilla Muñoz', opcion: 'Afirmativo' },
    { dipId: '843', nombre: 'René Manuel García García', opcion: 'Afirmativo' },
  ],
  informe: 'PRIMER INFORME',
};

function solicitud(body: Record<string, unknown>): Request {
  return new Request('http://localhost/api/maintenance/votaciones', {
    method: 'POST',
    headers: { 'x-sweep-key': 'sweep-key', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  h.reset();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  process.env.SWEEP_KEY = 'sweep-key';
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/maintenance/votaciones · diputados', () => {
  it('importa el padrón en una sola RPC con nombre normalizado y sexo', async () => {
    h.fetchDiputadosVigentes.mockResolvedValue(DIPUTADOS);
    h.rpc.mockResolvedValue({
      data: { diputados: 3, creados: 3, vinculados: 3, nuevosDiputados: 3 },
      error: null,
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'diputados' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.from).not.toHaveBeenCalled();
    expect(body).toMatchObject({ ok: true, diputados: 3, creados: 3, vinculados: 3 });

    const args = h.rpc.mock.calls[0][1] as { datos: Array<Record<string, unknown>> };
    expect(args.datos).toHaveLength(3);
    expect(args.datos[0]).toEqual({
      dip_id: '843',
      nombre: 'René Manuel García García',
      nombre_normalizado: 'rene manuel garcia garcia',
      apellido_paterno: 'García',
      apellido_materno: 'García',
      fecha_nacimiento: '1950-05-24T00:00:00',
      sexo: 'Masculino',
    });
  });

  it('propaga candidatosDuplicados del padrón de diputados', async () => {
    h.fetchDiputadosVigentes.mockResolvedValue(DIPUTADOS.slice(0, 1));
    h.rpc.mockResolvedValue({
      data: {
        diputados: 1,
        creados: 0,
        vinculados: 0,
        nuevosDiputados: 1,
        candidatosDuplicados: [
          {
            nombrPadron: 'René Manuel García García',
            politicianId: 'politico-manual',
            nombrePolitico: 'René García',
          },
        ],
      },
      error: null,
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'diputados' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      creados: 0,
      candidatosDuplicados: [
        {
          nombrPadron: 'René Manuel García García',
          politicianId: 'politico-manual',
          nombrePolitico: 'René García',
        },
      ],
    });
  });

  it('devuelve 500 con detalle, código y hint si la RPC falla', async () => {
    h.fetchDiputadosVigentes.mockResolvedValue(DIPUTADOS);
    h.rpc.mockResolvedValue({
      data: null,
      error: { message: 'subrequests limit exceeded', code: 'XX000', hint: 'usa una RPC' },
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'diputados' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toMatchObject({
      detalle: 'subrequests limit exceeded',
      codigo: 'XX000',
      hint: 'usa una RPC',
    });
  });

  it('no toca la base si el padrón llega vacío', async () => {
    h.fetchDiputadosVigentes.mockResolvedValue([]);
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'diputados' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(body).toMatchObject({ ok: true, diputados: 0, aviso: expect.stringMatching(/vacío/i) });
  });
});

describe('POST /api/maintenance/votaciones · boletín', () => {
  it('guarda la votación y sus votos, y es idempotente al repetir la llamada', async () => {
    h.fetchVotacionesPorBoletin.mockResolvedValue([RESUMEN]);
    h.fetchVotacionDetalle.mockResolvedValue(DETALLE);
    h.rpc.mockResolvedValue({ data: { votos: 3, vinculados: 2 }, error: null });
    const { POST } = await import('./route');

    const primera = await POST(solicitud({ accion: 'boletin', boletin: '17981-35' }));
    const cuerpoPrimera = (await primera.json()) as Record<string, unknown>;

    expect(primera.status).toBe(200);
    expect(cuerpoPrimera).toEqual({
      ok: true,
      accion: 'boletin',
      boletin: '17981-35',
      votaciones: 1,
      guardadas: 1,
      votos: 3,
      vinculados: 2,
      pendientes: [],
    });
    expect(h.rpc).toHaveBeenCalledWith('guardar_votacion', {
      datos: aFormatoRpc(DETALLE),
    });

    const segunda = await POST(solicitud({ accion: 'boletin', boletin: '17981-35' }));
    const cuerpoSegunda = (await segunda.json()) as Record<string, unknown>;

    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect(h.rpc.mock.calls[1]).toEqual(h.rpc.mock.calls[0]);
    expect(cuerpoSegunda).toEqual(cuerpoPrimera);
  });

  it('devuelve ok: false si la RPC guarda 0 votos con totales > 0', async () => {
    h.fetchVotacionesPorBoletin.mockResolvedValue([RESUMEN]);
    h.fetchVotacionDetalle.mockResolvedValue(DETALLE);
    h.rpc.mockResolvedValue({ data: { votos: 0, vinculados: 0 }, error: null });
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'boletin', boletin: '17981-35' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(body).toMatchObject({
      ok: false,
      detalle: expect.stringMatching(/no guardó votos/i),
      contexto: { boletin: '17981-35', votacionId: '91745' },
    });
  });

  it('no guarda una votación con totales > 0 y cero votos nominales', async () => {
    h.fetchVotacionesPorBoletin.mockResolvedValue([RESUMEN]);
    h.fetchVotacionDetalle.mockResolvedValue({ ...DETALLE, votos: [] });
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'boletin', boletin: '17981-35' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(body).toMatchObject({
      ok: false,
      detalle: expect.stringMatching(/totales/i),
      contexto: { boletin: '17981-35', votacionId: '91745' },
    });
  });

  it('devuelve 502 accionable si el WS del listado falla', async () => {
    h.fetchVotacionesPorBoletin.mockRejectedValue(
      new Error('La Cámara respondió HTTP 500 al pedir el listado')
    );
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'boletin', boletin: '17981-35' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(502);
    expect(body).toMatchObject({
      detalle: expect.stringMatching(/HTTP 500/),
      contexto: { boletin: '17981-35' },
    });
  });

  it('devuelve 400 si falta el boletín', async () => {
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'boletin' }));
    expect(response.status).toBe(400);
  });
});

describe('POST /api/maintenance/votaciones · lote', () => {
  it('procesa como máximo 10 boletines y deja el resto en pendientes', async () => {
    h.fetchVotacionesPorBoletin.mockResolvedValue([]);
    const { POST } = await import('./route');

    const boletines = Array.from({ length: 11 }, (_, indice) => `17981-${indice + 1}`);
    const response = await POST(solicitud({ accion: 'lote', boletines }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(h.fetchVotacionesPorBoletin).toHaveBeenCalledTimes(10);
    expect(body).toMatchObject({ ok: true, boletines: 10, pendientes: ['17981-11'] });
  });

  it('continúa con los demás boletines y reporta el error en pendientes', async () => {
    h.fetchVotacionesPorBoletin.mockImplementation(async (boletin: string) => {
      if (boletin === '17981-2') throw new Error('fallo temporal');
      return [];
    });
    const { POST } = await import('./route');

    const response = await POST(
      solicitud({ accion: 'lote', boletines: ['17981-1', '17981-2', '17981-3'] })
    );
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: false,
      boletines: 2,
      pendientes: ['17981-2'],
    });
    expect(body.errores).toEqual([
      expect.objectContaining({
        detalle: 'fallo temporal',
        contexto: { boletin: '17981-2' },
      }),
    ]);
  });

  it('rechaza una lista vacía con 400', async () => {
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'lote', boletines: [] }));
    expect(response.status).toBe(400);
  });
});

describe('autenticación y validación', () => {
  it('exige la cabecera x-sweep-key', async () => {
    const { POST } = await import('./route');
    const response = await POST(
      new Request('http://localhost/api/maintenance/votaciones', {
        method: 'POST',
        body: JSON.stringify({ accion: 'diputados' }),
      })
    );
    expect(response.status).toBe(401);
  });

  it('rechaza una acción desconocida con 400', async () => {
    const { POST } = await import('./route');

    const response = await POST(solicitud({ accion: 'otra' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body).toMatchObject({ error: 'Acción no reconocida' });
  });
});
