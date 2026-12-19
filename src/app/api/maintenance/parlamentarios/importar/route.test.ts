import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const rpc = vi.fn();
  // Si la ruta intenta consultar tabla por tabla, este mock lo delata:
  // la importación debe resolverse en una sola llamada RPC.
  const from = vi.fn(() => {
    throw new Error('La ruta no debe hacer consultas directas a tablas');
  });
  return {
    rpc,
    from,
    reset: () => {
      rpc.mockReset();
      from.mockReset();
    },
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc: h.rpc, from: h.from }),
}));

function solicitud(): Request {
  return new Request('http://localhost/api/maintenance/parlamentarios/importar', {
    method: 'POST',
    headers: { 'x-sweep-key': 'sweep-key' },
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

describe('POST /api/maintenance/parlamentarios/importar', () => {
  it('llama a la RPC una sola vez y no hace insert/update directos', async () => {
    h.rpc.mockResolvedValue({
      data: {
        creados: 15,
        vinculados: 31,
        totalPoliticos: 46,
        sinVincular: 0,
      },
      error: null,
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith('importar_parlamentarios');
    expect(h.from).not.toHaveBeenCalled();
    expect(body).toEqual({
      creados: 15,
      vinculados: 31,
      totalPoliticos: 46,
      sinVincular: 0,
    });
  });

  it('devuelve candidatosDuplicados sin crear duplicados', async () => {
    h.rpc.mockResolvedValue({
      data: {
        creados: 0,
        vinculados: 0,
        candidatosDuplicados: [
          {
            nombrPadron: 'Gonzalo Winter Etcheberry',
            politicianId: 'politico-manual',
            nombrePolitico: 'Gonzalo Winter',
          },
        ],
      },
      error: null,
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as {
      creados: number;
      candidatosDuplicados: Array<Record<string, unknown>>;
    };

    expect(response.status).toBe(200);
    expect(body.creados).toBe(0);
    expect(body.candidatosDuplicados).toEqual([
      {
        nombrPadron: 'Gonzalo Winter Etcheberry',
        politicianId: 'politico-manual',
        nombrePolitico: 'Gonzalo Winter',
      },
    ]);
  });

  it('devuelve 500 con el detalle, código y hint cuando la RPC falla', async () => {
    h.rpc.mockResolvedValue({
      data: null,
      error: {
        message: 'subrequests limit exceeded',
        code: 'XX000',
        hint: 'ejecuta la importación dentro de una función RPC',
      },
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.from).not.toHaveBeenCalled();
    expect(body).toMatchObject({
      detalle: 'subrequests limit exceeded',
      codigo: 'XX000',
      hint: 'ejecuta la importación dentro de una función RPC',
    });
  });

  it('también expone el detalle si la llamada lanza una excepción', async () => {
    h.rpc.mockRejectedValue(new Error('fallo de red'));
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(500);
    expect(body).toMatchObject({ detalle: 'fallo de red' });
  });
});
