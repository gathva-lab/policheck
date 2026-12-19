import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  const filas = { politicos: [] as Array<Record<string, unknown>> };

  class Consulta {
    select() {
      return this;
    }

    order() {
      return this;
    }

    then(
      resolver: (valor: { data: unknown; error: null }) => unknown,
      rechazar?: (motivo: unknown) => unknown
    ) {
      try {
        resolver({ data: filas.politicos.map((fila) => ({ ...fila })), error: null });
      } catch (error) {
        rechazar?.(error);
      }
    }
  }

  return {
    filas,
    from: () => new Consulta(),
    reset: () => {
      filas.politicos = [];
    },
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from: h.from }),
}));

function solicitud(): Request {
  return new Request('http://localhost/api/maintenance/politicians/duplicates', {
    method: 'GET',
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

describe('GET /api/maintenance/politicians/duplicates', () => {
  it('lista el duplicado de Gonzalo Winter y no los homónimos de apellido', async () => {
    h.filas.politicos = [
      { id: 'w1', full_name: 'Gonzalo Winter' },
      { id: 'w2', full_name: 'Gonzalo Winter Etcheberry' },
      { id: 'a1', full_name: 'Pedro Araya Guerrero' },
      { id: 'a2', full_name: 'Jaime Araya Guerrero' },
      { id: 'b1', full_name: 'Karim Bianchi' },
      { id: 'b2', full_name: 'Carlos Bianchi' },
    ];
    const { GET } = await import('./route');

    const response = await GET(solicitud());
    const body = (await response.json()) as {
      ok: boolean;
      total: number;
      duplicados: Array<{ a: { id: string }; b: { id: string }; coincidencia: string }>;
    };

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.total).toBe(1);
    expect(body.duplicados).toHaveLength(1);
    expect(body.duplicados[0]).toMatchObject({
      a: { id: 'w1' },
      b: { id: 'w2' },
      coincidencia: 'apellidos',
    });
  });

  it('exige la clave de mantenimiento', async () => {
    const { GET } = await import('./route');
    const response = await GET(
      new Request('http://localhost/api/maintenance/politicians/duplicates')
    );
    expect(response.status).toBe(401);
  });
});
