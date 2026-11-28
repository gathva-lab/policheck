import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  type Fila = Record<string, unknown>;
  type Filtro = { columna: string; valor: unknown };

  const tablas = {
    parliamentarians: [] as Fila[],
    politicians: [] as Fila[],
  };
  let secuencia = 0;

  class Consulta {
    private tabla: keyof typeof tablas;
    private modo: 'select' | 'insert' | 'update' = 'select';
    private filtros: Filtro[] = [];
    private valores: Fila | null = null;
    private insertado: Fila | null = null;
    private orden: { columna: string; ascendente: boolean } | null = null;
    private soloUno = false;

    constructor(tabla: keyof typeof tablas) {
      this.tabla = tabla;
    }

    select(_columnas?: string) {
      void _columnas;
      return this;
    }

    eq(columna: string, valor: unknown) {
      this.filtros.push({ columna, valor });
      return this;
    }

    order(columna: string, opciones?: { ascending?: boolean }) {
      this.orden = { columna, ascendente: opciones?.ascending ?? true };
      return this;
    }

    insert(valores: Fila) {
      this.modo = 'insert';
      this.insertado = { id: `politico-${++secuencia}`, ...valores };
      tablas[this.tabla].push(this.insertado);
      return this;
    }

    update(valores: Fila) {
      this.modo = 'update';
      this.valores = valores;
      return this;
    }

    maybeSingle() {
      this.soloUno = true;
      return this;
    }

    single() {
      this.soloUno = true;
      return this;
    }

    private coincide(fila: Fila): boolean {
      return this.filtros.every(({ columna, valor }) => fila[columna] === valor);
    }

    private ejecutar() {
      if (this.modo === 'insert') {
        const datos = this.soloUno
          ? { id: this.insertado?.id }
          : [this.insertado];
        return { data: datos, error: null };
      }

      const filas = tablas[this.tabla];

      if (this.modo === 'update') {
        for (const fila of filas.filter((actual) => this.coincide(actual))) {
          if (this.valores) Object.assign(fila, this.valores);
        }
        return { data: null, error: null };
      }

      let resultado = filas.filter((fila) => this.coincide(fila));
      if (this.orden) {
        const { columna, ascendente } = this.orden;
        resultado = [...resultado].sort((a, b) => {
          const textoA = String(a[columna] ?? '');
          const textoB = String(b[columna] ?? '');
          return ascendente ? textoA.localeCompare(textoB) : textoB.localeCompare(textoA);
        });
      }

      return {
        data: this.soloUno ? (resultado[0] ?? null) : resultado,
        error: null,
      };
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
    tablas,
    from: (tabla: keyof typeof tablas) => new Consulta(tabla),
    reset: () => {
      tablas.parliamentarians.length = 0;
      tablas.politicians.length = 0;
      secuencia = 0;
    },
  };
});

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from: h.from }),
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
  it('crea un político por senador, normaliza el partido y confirma el vínculo', async () => {
    h.tablas.parliamentarians.push(
      { id: 'fila-1', parl_id: '101', nombre: 'Ana Uno', partido: 'P.S.', politician_id: null },
      { id: 'fila-2', parl_id: '202', nombre: 'Beto Dos', partido: 'P.S.', politician_id: null },
      { id: 'fila-3', parl_id: '303', nombre: 'Carla Tres', partido: 'U.D.I.', politician_id: null }
    );
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      creados: 3,
      yaVinculados: 0,
      partidosActualizados: 2,
      total: 3,
    });

    expect(h.tablas.politicians).toHaveLength(3);
    expect(h.tablas.politicians.map((fila) => fila.parl_id).sort()).toEqual([
      '101',
      '202',
      '303',
    ]);

    const socialista = h.tablas.politicians.find((fila) => fila.parl_id === '101');
    expect(socialista).toMatchObject({
      full_name: 'Ana Uno',
      political_party: 'Partido Socialista de Chile',
      position: 'Senador/a',
      origen: 'padron_senado',
      parl_id: '101',
    });

    for (const fila of h.tablas.parliamentarians) {
      expect(fila.politician_id).toBeTruthy();
      expect(fila.match_confirmado).toBe(true);
    }
  });

  it('es idempotente: una segunda ejecución no duplica políticos ni vínculos', async () => {
    h.tablas.parliamentarians.push(
      { id: 'fila-1', parl_id: '101', nombre: 'Ana Uno', partido: 'P.S.', politician_id: null },
      { id: 'fila-2', parl_id: '202', nombre: 'Beto Dos', partido: 'Independiente', politician_id: null }
    );
    const { POST } = await import('./route');

    const primera = await POST(solicitud());
    const primerBody = (await primera.json()) as Record<string, unknown>;
    expect(primerBody).toMatchObject({ creados: 2, yaVinculados: 0, partidosActualizados: 2 });

    const segunda = await POST(solicitud());
    const segundoBody = (await segunda.json()) as Record<string, unknown>;

    expect(segunda.status).toBe(200);
    expect(segundoBody).toMatchObject({
      ok: true,
      creados: 0,
      yaVinculados: 2,
      partidosActualizados: 0,
      total: 2,
    });
    expect(h.tablas.politicians).toHaveLength(2);
    expect(h.tablas.parliamentarians).toHaveLength(2);

    const parlIds = h.tablas.politicians.map((fila) => fila.parl_id);
    expect(new Set(parlIds).size).toBe(parlIds.length);
  });

  it('usa Sin dato cuando la fuente no declara partido y conserva una sigla desconocida', async () => {
    h.tablas.parliamentarians.push(
      { id: 'fila-1', parl_id: '101', nombre: 'Ana Uno', partido: null, politician_id: null },
      { id: 'fila-2', parl_id: '202', nombre: 'Beto Dos', partido: 'Partido Local', politician_id: null }
    );
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    expect(response.status).toBe(200);

    const sinDato = h.tablas.politicians.find((fila) => fila.parl_id === '101');
    expect(sinDato?.political_party).toBe('Sin dato');

    const desconocido = h.tablas.politicians.find((fila) => fila.parl_id === '202');
    expect(desconocido?.political_party).toBe('Partido Local');
  });
});
