import { describe, expect, it } from 'vitest';
import {
  MIN_FUENTES_PERFIL,
  calcularMetricas,
  type FuenteParaMetricas,
} from './politician-metrics';

function fuente(overrides: Partial<FuenteParaMetricas> = {}): FuenteParaMetricas {
  return {
    contentNature: 'factual',
    verdictScore: 80,
    falacias: 0,
    transcriptWords: 1000,
    consensusAgreement: 90,
    fecha: '2026-11-01',
    ...overrides,
  };
}

describe('calcularMetricas', () => {
  it('con 0 fuentes devuelve todas las métricas en null y no suficiente', () => {
    const metricas = calcularMetricas([]);

    expect(metricas.nFuentes).toBe(0);
    expect(metricas.densidadVerificable).toBeNull();
    expect(metricas.indiceOpinion).toBeNull();
    expect(metricas.veracidadMediana).toBeNull();
    expect(metricas.falaciasPorMilPalabras).toBeNull();
    expect(metricas.acuerdoMediano).toBeNull();
    expect(metricas.primeraFuente).toBeNull();
    expect(metricas.ultimaFuente).toBeNull();
    expect(metricas.suficiente).toBe(false);
  });

  it('con 2 fuentes calcula las métricas pero no alcanza el mínimo', () => {
    const metricas = calcularMetricas([
      fuente({ contentNature: 'factual', verdictScore: 80, fecha: '2026-11-01' }),
      fuente({ contentNature: 'mixto', verdictScore: 60, fecha: '2026-11-10' }),
    ]);

    expect(metricas.nFuentes).toBe(2);
    expect(metricas.densidadVerificable).toBe(100);
    expect(metricas.veracidadMediana).toBe(70);
    expect(metricas.primeraFuente).toBe('2026-11-01');
    expect(metricas.ultimaFuente).toBe('2026-11-10');
    expect(metricas.suficiente).toBe(false);
    expect(MIN_FUENTES_PERFIL).toBe(3);
  });

  it('con 3 fuentes mixtas calcula la densidad verificable', () => {
    const metricas = calcularMetricas([
      fuente({ contentNature: 'mixto' }),
      fuente({ contentNature: 'factual' }),
      fuente({ contentNature: 'mixto' }),
    ]);

    expect(metricas.nFuentes).toBe(3);
    expect(metricas.densidadVerificable).toBe(100);
    expect(metricas.indiceOpinion).toBe(0);
    expect(metricas.suficiente).toBe(true);
  });

  it('distingue opinión de dato verificable con el total de fuentes', () => {
    const metricas = calcularMetricas([
      fuente({ contentNature: 'factual' }),
      fuente({ contentNature: 'opinion' }),
      fuente({ contentNature: 'opinion' }),
    ]);

    expect(metricas.densidadVerificable).toBe(33.33);
    expect(metricas.indiceOpinion).toBe(66.67);
  });

  it('sin verdict_score devuelve veracidadMediana null, nunca 0', () => {
    const metricas = calcularMetricas([
      fuente({ verdictScore: null }),
      fuente({ verdictScore: null }),
      fuente({ verdictScore: null }),
    ]);

    expect(metricas.veracidadMediana).toBeNull();
  });

  it('sin transcript_words omite la métrica de falacias en esa fuente', () => {
    const metricas = calcularMetricas([
      fuente({ falacias: 3, transcriptWords: null }),
      fuente({ falacias: 2, transcriptWords: null }),
      fuente({ falacias: 1, transcriptWords: null }),
    ]);

    expect(metricas.falaciasPorMilPalabras).toBeNull();
  });

  it('calcula falacias por 1000 palabras solo con fuentes que tienen palabras', () => {
    const metricas = calcularMetricas([
      fuente({ falacias: 3, transcriptWords: 1000 }),
      fuente({ falacias: 1, transcriptWords: 1000 }),
      fuente({ falacias: 9, transcriptWords: null }),
    ]);

    expect(metricas.falaciasPorMilPalabras).toBe(2);
  });

  it('calcula la mediana del acuerdo entre modelos', () => {
    const metricas = calcularMetricas([
      fuente({ consensusAgreement: 90 }),
      fuente({ consensusAgreement: 50 }),
      fuente({ consensusAgreement: 70 }),
    ]);

    expect(metricas.acuerdoMediano).toBe(70);
  });
});
