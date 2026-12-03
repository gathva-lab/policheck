import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PoliticianMetricsCard } from './PoliticianMetricsCard';
import type { MetricasPolitico } from '@/lib/politician-metrics';

function metricas(overrides: Partial<MetricasPolitico> = {}): MetricasPolitico {
  return {
    nFuentes: 3,
    densidadVerificable: 33.33,
    indiceOpinion: 66.67,
    veracidadMediana: 72,
    falaciasPorMilPalabras: 2,
    acuerdoMediano: 80,
    primeraFuente: '2026-11-01',
    ultimaFuente: '2026-11-20',
    suficiente: true,
    ...overrides,
  };
}

describe('PoliticianMetricsCard', () => {
  it('sin muestra suficiente no muestra cifras y explica cuántas faltan', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianMetricsCard, {
        metricas: metricas({ nFuentes: 2, suficiente: false }),
      })
    );

    expect(html).toContain('Aún no hay fuentes suficientes para un perfil (2 de 3).');
    expect(html).not.toContain('Densidad verificable');
    expect(html).not.toContain('33,3%');
  });

  it('con muestra suficiente muestra las métricas y el N junto a cada una', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianMetricsCard, { metricas: metricas() })
    );

    expect(html).toContain('Densidad verificable');
    expect(html).toContain('Índice de opinión');
    expect(html).toContain('Veracidad mediana');
    expect(html).toContain('Falacias por 1 000 palabras');
    expect(html).toContain('33,3%');
    expect(html).toContain('66,7%');
    expect(html).toContain('N = 3');
    expect(html).toContain('3 fuentes');
    expect(html).toContain('2026');
  });

  it('omite las métricas que no se pudieron calcular', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianMetricsCard, {
        metricas: metricas({
          veracidadMediana: null,
          falaciasPorMilPalabras: null,
        }),
      })
    );

    expect(html).not.toContain('Veracidad mediana');
    expect(html).not.toContain('Falacias por 1 000 palabras');
  });

  it('incluye la nota de que densidad baja no significa mentira', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianMetricsCard, { metricas: metricas() })
    );

    expect(html).toContain(
      'La densidad verificable mide cuánto de su discurso contiene datos comprobables.'
    );
    expect(html).toContain(
      'Una densidad baja no significa que mienta: significa que habla de opinión.'
    );
  });
});
