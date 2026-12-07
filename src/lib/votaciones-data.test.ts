import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cargarVotosDePolitico, debeMostrarVotaciones } from './votaciones-data';

interface Filtro {
  tipo: 'eq' | 'or';
  columna: string;
  valor: string;
}

interface OpcionesFalsas {
  politico?: Record<string, unknown> | null;
  parlamentario?: Record<string, unknown> | null;
  votos?: Array<Record<string, unknown>>;
}

function supabaseFalso({ politico = null, parlamentario = null, votos = [] }: OpcionesFalsas) {
  const filtros: Filtro[] = [];
  let limite: number | null = null;

  class Consulta {
    private tabla: string;

    constructor(tabla: string) {
      this.tabla = tabla;
    }

    select() {
      return this;
    }

    eq(columna: string, valor: string) {
      filtros.push({ tipo: 'eq', columna, valor });
      return this;
    }

    or(expresion: string) {
      filtros.push({ tipo: 'or', columna: 'or', valor: expresion });
      return this;
    }

    order() {
      return this;
    }

    limit(valor: number) {
      limite = valor;
      return this;
    }

    maybeSingle() {
      const data = this.tabla === 'politicians' ? politico : parlamentario;
      return Promise.resolve({ data, error: null });
    }

    then(resolver: (valor: { data: unknown; error: null }) => unknown) {
      const data = this.tabla === 'votos_parlamentario' ? votos : [];
      resolver({ data, error: null });
    }
  }

  return {
    filtros,
    limite: () => limite,
    cliente: { from: (tabla: string) => new Consulta(tabla) } as unknown as SupabaseClient,
  };
}

function filaVoto(id: string, fecha: string, opcion: string): Record<string, unknown> {
  return {
    votacion_id: id,
    opcion,
    votaciones: {
      id,
      fecha,
      boletin: '17981-35',
      articulo: 'Votación general',
      tramite: 'SEGUNDO TRÁMITE',
      resultado: 'Aprobado',
      total_afirmativos: 127,
      total_negativos: 0,
      total_abstenciones: 5,
    },
  };
}

describe('cargarVotosDePolitico', () => {
  it('ordena los votos por fecha descendente aunque la base los entregue desordenados', async () => {
    const { cliente, filtros, limite } = supabaseFalso({
      politico: { dip_id: '843' },
      parlamentario: { id: 'parlamentario-1' },
      votos: [
        filaVoto('voto-viejo', '2026-11-01T10:00:00Z', 'Afirmativo'),
        filaVoto('voto-nuevo', '2026-11-25T13:14:46Z', 'Negativo'),
        filaVoto('voto-medio', '2026-11-10T09:00:00Z', 'Abstencion'),
      ],
    });

    const votos = await cargarVotosDePolitico(cliente, 'politico-1');

    expect(votos.map((voto) => voto.votacionId)).toEqual([
      'voto-nuevo',
      'voto-medio',
      'voto-viejo',
    ]);
    expect(votos[0]).toMatchObject({
      boletin: '17981-35',
      articulo: 'Votación general',
      tramite: 'SEGUNDO TRÁMITE',
      resultado: 'Aprobado',
      opcion: 'Negativo',
      totalAfirmativos: 127,
      totalNegativos: 0,
      totalAbstenciones: 5,
    });
    expect(limite()).toBe(50);
    expect(filtros).toContainEqual({
      tipo: 'eq',
      columna: 'id',
      valor: 'politico-1',
    });
    expect(filtros).toContainEqual({
      tipo: 'eq',
      columna: 'politician_id',
      valor: 'politico-1',
    });
    expect(filtros).toContainEqual({
      tipo: 'or',
      columna: 'or',
      valor: 'parliamentarian_id.eq.parlamentario-1,dip_id.eq.843',
    });
  });

  it('devuelve vacío sin consultar votos si el político no tiene dip_id', async () => {
    const { cliente, filtros } = supabaseFalso({
      politico: { dip_id: null },
      votos: [filaVoto('voto-1', '2026-11-25T13:14:46Z', 'Afirmativo')],
    });

    const votos = await cargarVotosDePolitico(cliente, 'senador-1');

    expect(votos).toEqual([]);
    expect(filtros).toEqual([{ tipo: 'eq', columna: 'id', valor: 'senador-1' }]);
  });

  it('respeta el límite recibido y usa dip_id cuando no hay fila de parlamentario', async () => {
    const { cliente, filtros, limite } = supabaseFalso({
      politico: { dip_id: '843' },
      parlamentario: null,
      votos: [filaVoto('voto-1', '2026-11-25T13:14:46Z', 'Afirmativo')],
    });

    await cargarVotosDePolitico(cliente, 'politico-1', 10);

    expect(limite()).toBe(10);
    expect(filtros).toContainEqual({ tipo: 'eq', columna: 'dip_id', valor: '843' });
  });
});

describe('debeMostrarVotaciones', () => {
  it('no muestra la sección a un político sin DIPID ni votos', () => {
    expect(debeMostrarVotaciones(null, [])).toBe(false);
  });

  it('muestra la sección si hay DIPID aunque aún no haya votos', () => {
    expect(debeMostrarVotaciones('843', [])).toBe(true);
  });

  it('muestra la sección si existen votos', () => {
    const votos = [
      {
        votacionId: 'voto-1',
        fecha: null,
        boletin: null,
        articulo: null,
        tramite: null,
        resultado: null,
        opcion: 'Afirmativo',
        totalAfirmativos: null,
        totalNegativos: null,
        totalAbstenciones: null,
      },
    ];

    expect(debeMostrarVotaciones(null, votos)).toBe(true);
  });
});
