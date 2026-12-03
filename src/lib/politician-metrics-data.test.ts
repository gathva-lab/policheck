import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cargarMetricasPolitico } from './politician-metrics-data';

interface Filtro {
  tipo: 'eq' | 'in';
  columna: string;
  valor: unknown;
}

function supabaseFalso(filas: Array<Record<string, unknown>>) {
  const filtros: Filtro[] = [];

  class Consulta {
    private tabla: string;

    constructor(tabla: string) {
      this.tabla = tabla;
    }

    select() {
      return this;
    }

    eq(columna: string, valor: unknown) {
      filtros.push({ tipo: 'eq', columna, valor });
      return this;
    }

    in(columna: string, valor: unknown[]) {
      filtros.push({ tipo: 'in', columna, valor });
      return this;
    }

    is() {
      return this;
    }

    order() {
      return this;
    }

    then(resolver: (valor: { data: unknown; error: null }) => unknown) {
      resolver({ data: this.tabla === 'sources' ? filas : [], error: null });
    }
  }

  return {
    filtros,
    cliente: { from: (tabla: string) => new Consulta(tabla) } as unknown as SupabaseClient,
  };
}

describe('cargarMetricasPolitico', () => {
  it('cuenta solo las fuentes analizadas, no todas las cargadas', async () => {
    const { filtros, cliente } = supabaseFalso([
      {
        id: 'fuente-1',
        created_at: '2026-11-01T00:00:00Z',
        verdict_score: 80,
        consensus_agreement: 90,
        transcript_words: 1000,
      },
      {
        id: 'fuente-2',
        created_at: '2026-11-02T00:00:00Z',
        verdict_score: 60,
        consensus_agreement: 70,
        transcript_words: 1000,
      },
    ]);

    const metricas = await cargarMetricasPolitico(cliente, 'politico-1');

    expect(metricas.nFuentes).toBe(2);
    expect(metricas.suficiente).toBe(false);
    expect(filtros).toContainEqual({
      tipo: 'eq',
      columna: 'politician_id',
      valor: 'politico-1',
    });
    expect(filtros).toContainEqual({
      tipo: 'in',
      columna: 'status',
      valor: ['verificada', 'requiere_revision'],
    });
  });
});
