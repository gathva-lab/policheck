import { describe, expect, it } from 'vitest';
import type { VotoPolitico } from './votaciones-data';
import {
  MIN_VOTACIONES_PERFIL,
  calcularMetricasVotaciones,
  normalizarOpcion,
} from './votaciones-metrics';

function voto(opcion: string): VotoPolitico {
  return {
    votacionId: `voto-${opcion}`,
    fecha: null,
    boletin: null,
    articulo: null,
    tramite: null,
    resultado: null,
    opcion,
    totalAfirmativos: null,
    totalNegativos: null,
    totalAbstenciones: null,
  };
}

describe('calcularMetricasVotaciones', () => {
  it('calcula la participación excluyendo No Vota: 3 de 4 emitidos son 75 %', () => {
    const metricas = calcularMetricasVotaciones([
      voto('Afirmativo'),
      voto('Afirmativo'),
      voto('Negativo'),
      voto('No Vota'),
    ]);

    expect(metricas.totalVotaciones).toBe(4);
    expect(metricas.participacion).toBe(75);
    expect(metricas.afirmativos).toBe(2);
    expect(metricas.negativos).toBe(1);
    expect(metricas.noVota).toBe(1);
    expect(metricas.suficiente).toBe(false);
    expect(MIN_VOTACIONES_PERFIL).toBe(5);
  });

  it('cuenta afirmativos, negativos, abstenciones y no vota con muestra suficiente', () => {
    const metricas = calcularMetricasVotaciones([
      voto('Afirmativo'),
      voto('Afirmativo'),
      voto('Negativo'),
      voto('Abstencion'),
      voto('No Vota'),
    ]);

    expect(metricas).toMatchObject({
      totalVotaciones: 5,
      afirmativos: 2,
      negativos: 1,
      abstenciones: 1,
      noVota: 1,
      participacion: 80,
      suficiente: true,
    });
  });

  it('sin votaciones no inventa un porcentaje', () => {
    const metricas = calcularMetricasVotaciones([]);

    expect(metricas.participacion).toBeNull();
    expect(metricas.suficiente).toBe(false);
  });

  it('normaliza tildes y mayúsculas de la Cámara', () => {
    expect(normalizarOpcion('Abstencion')).toBe('Abstención');
    expect(normalizarOpcion('ABSTENCIÓN')).toBe('Abstención');
    expect(normalizarOpcion('no vota')).toBe('No Vota');
    expect(normalizarOpcion('Dispensado')).toBe('Otro');
  });
});
