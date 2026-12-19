import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  type Fila = Record<string, unknown>;
  type Tabla = Fila[];

  const estado: Record<string, Tabla> = {
    politicians: [],
    sources: [],
    ai_reports: [],
    parliamentarians: [],
  };

  class Consulta {
    private tabla: string;
    private modo: 'select' | 'update' | 'delete' = 'select';
    private filtros: Array<{ tipo: 'eq' | 'in'; columna: string; valor: unknown }> = [];
    private valores: Fila | null = null;

    constructor(tabla: string) {
      this.tabla = tabla;
    }

    select() {
      return this;
    }

    update(valores: Fila) {
      this.modo = 'update';
      this.valores = valores;
      return this;
    }

    delete() {
      this.modo = 'delete';
      return this;
    }

    eq(columna: string, valor: unknown) {
      this.filtros.push({ tipo: 'eq', columna, valor });
      return this;
    }

    in(columna: string, valor: unknown[]) {
      this.filtros.push({ tipo: 'in', columna, valor });
      return this;
    }

    private coincide(fila: Fila): boolean {
      return this.filtros.every(({ tipo, columna, valor }) =>
        tipo === 'eq'
          ? fila[columna] === valor
          : Array.isArray(valor) && valor.includes(fila[columna])
      );
    }

    private ejecutar() {
      const filas = estado[this.tabla] ?? [];
      const afectadas = filas.filter((fila) => this.coincide(fila));

      if (this.modo === 'update') {
        if (this.valores) {
          for (const fila of afectadas) Object.assign(fila, this.valores);
        }
        return { data: afectadas.map((fila) => ({ ...fila })), error: null };
      }

      if (this.modo === 'delete') {
        estado[this.tabla] = filas.filter((fila) => !afectadas.includes(fila));
        return { data: null, error: null };
      }

      return { data: afectadas.map((fila) => ({ ...fila })), error: null };
    }

    then(
      resolver: (valor: { data: unknown; error: null }) => unknown,
      rechazar?: (motivo: unknown) => unknown
    ) {
      try {
        resolver(this.ejecutar());
      } catch (error) {
        rechazar?.(error);
      }
    }
  }

  return {
    estado,
    from: (tabla: string) => new Consulta(tabla),
    reset: () => {
      estado.politicians = [];
      estado.sources = [];
      estado.ai_reports = [];
      estado.parliamentarians = [];
    },
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from: h.from }),
}));

function solicitud(body: unknown): Request {
  return new Request('http://localhost/api/maintenance/politicians/merge', {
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

describe('POST /api/maintenance/politicians/merge', () => {
  it('mueve fuentes y ai_reports y elimina el origen vacío', async () => {
    h.estado.politicians.push(
      { id: 'origen', full_name: 'Gonzalo Winter' },
      { id: 'destino', full_name: 'Gonzalo Winter Etcheberry' }
    );
    h.estado.sources.push(
      { id: 's1', politician_id: 'origen' },
      { id: 's2', politician_id: 'origen' }
    );
    h.estado.ai_reports.push(
      { id: 'r1', source_id: 's1', politician_id: 'origen' },
      { id: 'r2', source_id: 's2', politician_id: 'origen' }
    );
    h.estado.parliamentarians.push({
      id: 'parl1',
      politician_id: 'destino',
      dip_id: '1086',
    });

    const { POST } = await import('./route');
    const response = await POST(solicitud({ origenId: 'origen', destinoId: 'destino' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, fuentesMovidas: 2, origenEliminado: true });
    expect(h.estado.sources.every((fila) => fila.politician_id === 'destino')).toBe(true);
    expect(h.estado.ai_reports.every((fila) => fila.politician_id === 'destino')).toBe(true);
    expect(h.estado.politicians.map((fila) => fila.id)).toEqual(['destino']);
    expect(h.estado.parliamentarians[0]).toMatchObject({ politician_id: 'destino', dip_id: '1086' });
  });

  it('rechaza 400 si origen y destino tienen fuentes', async () => {
    h.estado.politicians.push(
      { id: 'origen', full_name: 'A' },
      { id: 'destino', full_name: 'B' }
    );
    h.estado.sources.push(
      { id: 's1', politician_id: 'origen' },
      { id: 's2', politician_id: 'destino' }
    );

    const { POST } = await import('./route');
    const response = await POST(solicitud({ origenId: 'origen', destinoId: 'destino' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(400);
    expect(body.error).toMatch(/fuentes/i);
    expect(h.estado.sources.map((fila) => fila.politician_id)).toEqual(['origen', 'destino']);
    expect(h.estado.politicians).toHaveLength(2);
  });

  it('rechaza 400 si son iguales o alguno no existe', async () => {
    h.estado.politicians.push({ id: 'origen', full_name: 'A' });
    const { POST } = await import('./route');

    const igual = await POST(solicitud({ origenId: 'origen', destinoId: 'origen' }));
    expect(igual.status).toBe(400);

    const inexistente = await POST(solicitud({ origenId: 'origen', destinoId: 'fantasma' }));
    expect(inexistente.status).toBe(400);
    const body = (await inexistente.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ origenExiste: true, destinoExiste: false });
  });

  it('elimina un origen vacío aunque el destino ya tenga fuentes', async () => {
    h.estado.politicians.push(
      { id: 'origen', full_name: 'A' },
      { id: 'destino', full_name: 'B' }
    );
    h.estado.sources.push({ id: 's2', politician_id: 'destino' });

    const { POST } = await import('./route');
    const response = await POST(solicitud({ origenId: 'origen', destinoId: 'destino' }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true, fuentesMovidas: 0, origenEliminado: true });
    expect(h.estado.politicians.map((fila) => fila.id)).toEqual(['destino']);
  });
});
