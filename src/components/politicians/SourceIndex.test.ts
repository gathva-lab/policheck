import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  SourceIndex,
  filtrarFuentes,
  idDestinoFuente,
  type FuenteListado,
} from './SourceIndex';

function fuente(overrides: Partial<FuenteListado> = {}): FuenteListado {
  return {
    id: 'fuente-1',
    url: 'https://www.youtube.com/watch?v=abc',
    title: 'Última Mirada',
    source_type: 'video_youtube',
    status: 'verificada',
    verdict: 'verdadero',
    verdict_score: 92,
    requires_review: false,
    nature_override: false,
    transcript_words: 1200,
    created_at: '2026-09-14T12:00:00Z',
    ...overrides,
  };
}

describe('SourceIndex', () => {
  it('muestra el contador con el total de fuentes', () => {
    const html = renderToStaticMarkup(
      createElement(SourceIndex, {
        sources: [fuente(), fuente({ id: 'fuente-2', verdict: null })],
        selectedId: null,
        onSelect: () => {},
      })
    );

    expect(html).toContain('FUENTES (2)');
  });

  it('sin fuentes muestra un estado vacío', () => {
    const html = renderToStaticMarkup(
      createElement(SourceIndex, {
        sources: [],
        selectedId: null,
        onSelect: () => {},
      })
    );

    expect(html).toContain('No hay fuentes para este político todavía.');
  });

  it('marca visualmente y con aria-current la fuente seleccionada', () => {
    const html = renderToStaticMarkup(
      createElement(SourceIndex, {
        sources: [fuente({ id: 'fuente-seleccionada' })],
        selectedId: 'fuente-seleccionada',
        onSelect: () => {},
      })
    );

    expect(html).toContain('border-primary');
    expect(html).toContain('aria-current="true"');
  });
});

describe('filtrarFuentes', () => {
  const fuentes = [
    fuente({ id: 'verificable', verdict: 'verdadero', nature_override: false }),
    fuente({
      id: 'opinion',
      verdict: 'inchequeable',
      nature_override: true,
    }),
    fuente({ id: 'pendiente', verdict: null, nature_override: false }),
    fuente({
      id: 'articulo',
      source_type: 'articulo_noticia',
      verdict: 'discutible',
      nature_override: false,
    }),
  ];

  it('filtra por categoría de veredicto', () => {
    expect(filtrarFuentes(fuentes, 'verificables', 'todos').map((f) => f.id)).toEqual([
      'verificable',
      'articulo',
    ]);
    expect(filtrarFuentes(fuentes, 'opinion', 'todos').map((f) => f.id)).toEqual([
      'opinion',
    ]);
    expect(filtrarFuentes(fuentes, 'sin_veredicto', 'todos').map((f) => f.id)).toEqual([
      'pendiente',
    ]);
  });

  it('filtra por tipo de fuente', () => {
    expect(filtrarFuentes(fuentes, 'todos', 'video').map((f) => f.id)).toEqual([
      'verificable',
      'opinion',
      'pendiente',
    ]);
    expect(filtrarFuentes(fuentes, 'todos', 'articulo').map((f) => f.id)).toEqual([
      'articulo',
    ]);
  });
});

describe('idDestinoFuente', () => {
  it('calcula el id estable usado para hacer scroll al análisis', () => {
    expect(idDestinoFuente('abc-123')).toBe('source-abc-123');
  });
});
