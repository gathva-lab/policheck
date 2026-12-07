import { describe, expect, it } from 'vitest';
import { createElement, type ComponentProps } from 'react';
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

function props(overrides: Partial<ComponentProps<typeof SourceIndex>> = {}) {
  return {
    politicianId: 'politico-1',
    sources: [fuente()],
    selectedId: null,
    onSelect: () => {},
    isAuthenticated: false,
    zonaAnadirAbierta: false,
    onToggleAnadir: () => {},
    onSourceAdded: () => {},
    ...overrides,
  };
}

describe('SourceIndex', () => {
  it('muestra el contador con el total de fuentes', () => {
    const html = renderToStaticMarkup(
      createElement(SourceIndex, props({ sources: [fuente(), fuente({ id: 'fuente-2', verdict: null })] }))
    );

    expect(html).toContain('FUENTES (2)');
  });

  it('sin sesión muestra el botón para añadir fuente y no el aviso hasta abrirlo', () => {
    const html = renderToStaticMarkup(createElement(SourceIndex, props()));

    expect(html).toContain('+ Añadir fuente');
    expect(html).not.toContain('Necesitas iniciar sesión para añadir una fuente.');
  });

  it('sin sesión, al abrir la zona muestra el aviso accionable con login y registro', () => {
    const html = renderToStaticMarkup(
      createElement(SourceIndex, props({ zonaAnadirAbierta: true }))
    );

    expect(html).toContain('Necesitas iniciar sesión para añadir una fuente.');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/registro"');
    expect(html).toContain('Crear cuenta');
  });

  it('con sesión, al abrir la zona renderiza el formulario inline', () => {
    const html = renderToStaticMarkup(
      createElement(SourceIndex, props({ isAuthenticated: true, zonaAnadirAbierta: true }))
    );

    expect(html).toContain('Añadir Nueva Fuente');
    expect(html).toContain('https://ejemplo.com/noticia');
    expect(html).not.toContain('Necesitas iniciar sesión para añadir una fuente.');
  });

  it('sin fuentes muestra el texto de bienvenida y el botón debajo', () => {
    const html = renderToStaticMarkup(createElement(SourceIndex, props({ sources: [] })));

    expect(html).toContain('Este político aún no tiene fuentes analizadas.');
    expect(html).toContain('Añade un video o un artículo para que Policheck lo evalúe.');
    expect(html).toContain('+ Añadir fuente');
  });

  it('marca visualmente y con aria-current la fuente seleccionada', () => {
    const html = renderToStaticMarkup(
      createElement(
        SourceIndex,
        props({
          sources: [fuente({ id: 'fuente-seleccionada' })],
          selectedId: 'fuente-seleccionada',
        })
      )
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
