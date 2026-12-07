import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VotingRecord } from './VotingRecord';
import type { VotoPolitico } from '@/lib/votaciones-data';
import { calcularMetricasVotaciones } from '@/lib/votaciones-metrics';

function voto(overrides: Partial<VotoPolitico> = {}): VotoPolitico {
  return {
    votacionId: 'votacion-1',
    fecha: '2026-11-25T13:14:46Z',
    boletin: '17981-35',
    articulo: 'Votación general',
    tramite: 'SEGUNDO TRÁMITE',
    resultado: 'Aprobado',
    opcion: 'Afirmativo',
    totalAfirmativos: 127,
    totalNegativos: 0,
    totalAbstenciones: 5,
    ...overrides,
  };
}

function renderizar(votos: VotoPolitico[]): string {
  return renderToStaticMarkup(
    createElement(VotingRecord, {
      votos,
      metricas: calcularMetricasVotaciones(votos),
    })
  );
}

describe('VotingRecord', () => {
  it('muestra el estado vacío cuando no hay votaciones', () => {
    const html = renderizar([]);

    expect(html).toContain('Cómo vota');
    expect(html).toContain('(0 votaciones)');
    expect(html).toContain('Este político no tiene votaciones registradas todavía.');
    expect(html).toContain(
      'Las votaciones se cargan por boletín desde los datos abiertos de la Cámara.'
    );
    expect(html).not.toContain('Participación');
  });

  it('con menos de 5 votaciones muestra el listado, pero no porcentajes ni filtros', () => {
    const html = renderizar([
      voto({ votacionId: 'voto-1', opcion: 'Afirmativo' }),
      voto({ votacionId: 'voto-2', opcion: 'Afirmativo' }),
      voto({ votacionId: 'voto-3', opcion: 'Negativo' }),
      voto({ votacionId: 'voto-4', opcion: 'No Vota' }),
    ]);

    expect(html).toContain('(4 votaciones)');
    expect(html).toContain(
      'Con al menos 5 votaciones registradas se pueden mostrar estadísticas (4 de 5).'
    );
    expect(html).toContain('25-11-2026');
    expect(html).toContain('Boletín 17981-35');
    expect(html).not.toContain('Participación');
    expect(html).not.toContain('75%');
    expect(html).not.toContain('Filtrar por tipo de voto');
  });

  it('con muestra suficiente muestra participación, distribución, filtros y el detalle', () => {
    const html = renderizar([
      voto({ votacionId: 'voto-1', opcion: 'Afirmativo' }),
      voto({ votacionId: 'voto-2', opcion: 'Afirmativo' }),
      voto({ votacionId: 'voto-3', opcion: 'Negativo' }),
      voto({ votacionId: 'voto-4', opcion: 'Abstencion' }),
      voto({ votacionId: 'voto-5', opcion: 'No Vota' }),
    ]);

    expect(html).toContain('(5 votaciones)');
    expect(html).toContain('Participación');
    expect(html).toContain('80%');
    expect(html).toContain(
      'Afirmativo 2 · Negativo 1 · Abstención 1 · No vota 1'
    );
    expect(html).toContain('Filtrar por tipo de voto');
    expect(html).toContain('Todos');
    expect(html).toContain('Abstención');
    expect(html).toContain('127 a favor · 0 en contra · 5 abstenciones');
    expect(html).toContain('Aprobado');
  });

  it('los badges dicen el voto y además usan color', () => {
    const html = renderizar([voto({ opcion: 'Afirmativo' })]);

    expect(html).toContain('Afirmativo');
    expect(html).toMatch(/bg-green-100/);
    expect(html).toContain('aria-label="Voto: Afirmativo"');
  });
});
