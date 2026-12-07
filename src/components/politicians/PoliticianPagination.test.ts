import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PoliticianPagination } from './PoliticianPagination';

function renderizar(pagina: number, totalPaginas: number) {
  return renderToStaticMarkup(
    createElement(PoliticianPagination, { pagina, totalPaginas })
  );
}

describe('PoliticianPagination', () => {
  it('muestra el total correcto y enlaza anterior y siguiente en páginas intermedias', () => {
    const html = renderizar(2, 9);

    expect(html).toContain('Página');
    expect(html).toContain('2');
    expect(html).toContain('de');
    expect(html).toContain('9');
    expect(html).toContain('href="/"');
    expect(html).toContain('href="/?pagina=3"');
    expect(html).toContain('« Anterior');
    expect(html).toContain('Siguiente »');
  });

  it('deshabilita «Anterior» en la primera página', () => {
    const html = renderizar(1, 9);

    expect(html).not.toContain('href="/"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('href="/?pagina=2"');
  });

  it('deshabilita «Siguiente» en la última página', () => {
    const html = renderizar(9, 9);

    expect(html).toContain('href="/?pagina=8"');
    expect(html).not.toContain('href="/?pagina=10"');
    expect(html).toContain('aria-disabled="true"');
  });

  it('no renderiza controles si hay una sola página', () => {
    const html = renderizar(1, 1);

    expect(html).toBe('');
  });
});
