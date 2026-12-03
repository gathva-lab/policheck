import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Fila = Record<string, unknown>;

const h = vi.hoisted(() => {
  const tablas: Record<string, Fila[]> = { politicians: [] };
  const actualizaciones: Array<{ id: unknown; valores: Fila }> = [];

  class Consulta {
    private tabla: string;
    private modo: 'select' | 'update' = 'select';
    private filtros: Array<{ columna: string; valor: unknown }> = [];
    private valores: Fila | null = null;
    private orden: { columna: string; ascendente: boolean } | null = null;
    private maximo: number | null = null;
    private contar = false;

    constructor(tabla: string) {
      this.tabla = tabla;
    }

    select(_columnas?: string, opciones?: { count?: string; head?: boolean }) {
      if (opciones?.head) this.contar = true;
      return this;
    }

    is(columna: string, valor: unknown) {
      this.filtros.push({ columna, valor });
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

    limit(valor: number) {
      this.maximo = valor;
      return this;
    }

    update(valores: Fila) {
      this.modo = 'update';
      this.valores = valores;
      return this;
    }

    private coincide(fila: Fila): boolean {
      return this.filtros.every(({ columna, valor }) => fila[columna] === valor);
    }

    private ejecutar() {
      const filas = tablas[this.tabla] ?? [];

      if (this.modo === 'update') {
        const afectadas = filas.filter((fila) => this.coincide(fila));
        for (const fila of afectadas) {
          Object.assign(fila, this.valores);
          actualizaciones.push({ id: fila.id, valores: { ...(this.valores ?? {}) } });
        }
        return { data: afectadas, error: null };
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

      if (this.contar) {
        return { data: null, count: resultado.length, error: null };
      }

      if (this.maximo !== null) resultado = resultado.slice(0, this.maximo);
      return { data: resultado, error: null };
    }

    then(
      resolver: (valor: { data: unknown; count?: number; error: null }) => unknown,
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
    actualizaciones,
    from: (tabla: string) => new Consulta(tabla),
    reset: () => {
      tablas.politicians.length = 0;
      actualizaciones.length = 0;
    },
  };
});

const w = vi.hoisted(() => ({
  buscar: vi.fn(),
  obtener: vi.fn(),
  lote: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ from: h.from }),
}));

vi.mock('@/lib/external/wikidata', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/external/wikidata')>();
  return {
    ...actual,
    buscarEntidadDetallada: w.buscar,
    buscarImagenesEnLote: w.lote,
    obtenerImagen: w.obtener,
    dormir: vi.fn().mockResolvedValue(undefined),
  };
});

function solicitud(body?: unknown): Request {
  return new Request('http://localhost/api/maintenance/politicians/images', {
    method: 'POST',
    headers: {
      'x-sweep-key': 'sweep-key',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

function agregarPendiente(id: string, created_at: string, full_name = `Persona ${id}`) {
  h.tablas.politicians.push({
    id,
    full_name,
    profile_image_url: null,
    wikidata_id: null,
    image_source: null,
    created_at,
  });
}

beforeEach(() => {
  h.reset();
  w.buscar.mockReset();
  w.obtener.mockReset();
  w.lote.mockReset();
  w.lote.mockResolvedValue(new Map());
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  process.env.SWEEP_KEY = 'sweep-key';
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/maintenance/politicians/images', () => {
  it('con dos entidades válidas responde ambiguo y no escribe nada', async () => {
    agregarPendiente('politico-1', '2026-01-01', 'Nombre Ambiguo');
    w.buscar.mockResolvedValue({
      estado: 'ok',
      resultado: {
        ambiguo: true,
        candidatos: [
          { id: 'Q100', label: 'Persona A', description: 'senador chileno' },
          { id: 'Q200', label: 'Persona B', description: 'ministro chileno' },
        ],
      },
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ procesados: 1, conImagen: 0, sinImagen: 0, ambiguos: 1 });
    expect(w.obtener).not.toHaveBeenCalled();
    expect(h.actualizaciones).toHaveLength(0);
    expect(h.tablas.politicians[0]).toMatchObject({
      profile_image_url: null,
      wikidata_id: null,
      image_source: null,
    });
  });

  it('procesa como máximo 12 políticos por llamada aunque se pida más', async () => {
    for (let indice = 1; indice <= 20; indice += 1) {
      agregarPendiente(
        `politico-${String(indice).padStart(2, '0')}`,
        `2026-01-${String(indice).padStart(2, '0')}`
      );
    }
    w.buscar.mockResolvedValue({
      estado: 'ok',
      resultado: {
        ambiguo: false,
        entidad: { id: 'Q1', label: 'Persona', description: 'senador chileno' },
      },
    });
    w.obtener.mockResolvedValue('Foto.jpg');
    const { POST } = await import('./route');

    const response = await POST(solicitud({ limite: 100 }));
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      procesados: 12,
      conImagen: 12,
      sinImagen: 0,
      ambiguos: 0,
      restantes: 8,
    });
    expect(h.actualizaciones).toHaveLength(12);
    expect(w.buscar).toHaveBeenCalledTimes(12);
  });

  it('restantes decrece en llamadas sucesivas', async () => {
    for (let indice = 1; indice <= 10; indice += 1) {
      agregarPendiente(
        `politico-${String(indice).padStart(2, '0')}`,
        `2026-01-${String(indice).padStart(2, '0')}`
      );
    }
    w.buscar.mockResolvedValue({
      estado: 'ok',
      resultado: {
        ambiguo: false,
        entidad: { id: 'Q1', label: 'Persona', description: 'senador chileno' },
      },
    });
    w.obtener.mockResolvedValue('Foto.jpg');
    const { POST } = await import('./route');

    const primera = await POST(solicitud({ limite: 4 }));
    const primerBody = (await primera.json()) as { restantes: number };
    const segunda = await POST(solicitud({ limite: 4 }));
    const segundoBody = (await segunda.json()) as { restantes: number };

    expect(primerBody.restantes).toBe(6);
    expect(segundoBody.restantes).toBe(2);
    expect(segundoBody.restantes).toBeLessThan(primerBody.restantes);
  });

  it('guardar una imagen registra el crédito de Commons y el Q-ID', async () => {
    agregarPendiente('politico-1', '2026-01-01', 'Yasna Provoste');
    w.buscar.mockResolvedValue({
      estado: 'ok',
      resultado: {
        ambiguo: false,
        entidad: {
          id: 'Q6068190',
          label: 'Yasna Provoste',
          description: 'senadora chilena',
        },
      },
    });
    w.obtener.mockResolvedValue('Yasna Provoste Campillay.jpg');
    const { POST } = await import('./route');

    await POST(solicitud());

    expect(h.tablas.politicians[0]).toMatchObject({
      image_source: 'wikidata',
      wikidata_id: 'Q6068190',
      image_credit_url:
        'https://commons.wikimedia.org/wiki/File:Yasna%20Provoste%20Campillay.jpg',
    });
  });

  it('usa el resultado SPARQL del lote sin buscar individualmente', async () => {
    agregarPendiente('politico-1', '2026-01-01', 'Iván Moreira Barros');
    w.lote.mockResolvedValue(
      new Map([
        [
          'Iván Moreira',
          {
            qid: 'Q5788711',
            imagen: 'Iván Moreira.jpg',
            descripcion: 'senador chileno',
          },
        ],
      ])
    );
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ procesados: 1, conImagen: 1 });
    expect(w.buscar).not.toHaveBeenCalled();
    expect(w.obtener).not.toHaveBeenCalled();
    expect(h.tablas.politicians[0]).toMatchObject({
      wikidata_id: 'Q5788711',
      image_source: 'wikidata',
    });
  });

  it('con reintentarSinImagen procesa filas que ya tienen Q-ID', async () => {
    agregarPendiente('politico-1', '2026-01-01', 'Yasna Provoste');
    Object.assign(h.tablas.politicians[0], {
      wikidata_id: 'Q6068190',
      image_source: 'wikidata',
    });
    w.lote.mockResolvedValue(
      new Map([
        [
          'Yasna Provoste',
          {
            qid: 'Q6068190',
            imagen: 'Yasna Provoste Campillay.jpg',
            descripcion: 'senadora chilena',
          },
        ],
      ])
    );
    const { POST } = await import('./route');

    const normal = await POST(solicitud());
    expect(await normal.json()).toMatchObject({ procesados: 0 });

    const reintento = await POST(solicitud({ reintentarSinImagen: true }));
    const body = (await reintento.json()) as Record<string, unknown>;

    expect(body).toMatchObject({ procesados: 1, conImagen: 1 });
    expect(h.tablas.politicians[0]).toMatchObject({
      profile_image_url: expect.stringContaining('Yasna%20Provoste%20Campillay.jpg'),
    });
  });

  it('un rate limit deja la fila intacta y la reporta como pendiente', async () => {
    agregarPendiente('politico-1', '2026-01-01', 'Iván Moreira Barros');
    w.buscar.mockResolvedValue({
      estado: 'rate_limit',
      resultado: { ambiguo: false, entidad: null },
    });
    const { POST } = await import('./route');

    const response = await POST(solicitud());
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      procesados: 1,
      pendientesPorLimite: 1,
      restantes: 1,
    });
    expect(h.actualizaciones).toHaveLength(0);
    expect(h.tablas.politicians[0]).toMatchObject({
      profile_image_url: null,
      wikidata_id: null,
      image_source: null,
    });
  });
});
