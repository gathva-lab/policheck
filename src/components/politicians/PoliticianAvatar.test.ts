import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  PoliticianAvatar,
  colorAvatar,
  inicialesNombre,
} from './PoliticianAvatar';

describe('inicialesNombre', () => {
  it('usa las dos primeras palabras de un nombre compuesto', () => {
    expect(inicialesNombre('Gonzalo Winter')).toBe('GW');
    expect(inicialesNombre('Pedro Araya Guerrero')).toBe('PA');
  });

  it('devuelve una sola letra para un nombre de una palabra', () => {
    expect(inicialesNombre('Pedro')).toBe('P');
  });

  it('tolera espacios sobrantes', () => {
    expect(inicialesNombre('  Pedro   Araya  ')).toBe('PA');
  });
});

describe('colorAvatar', () => {
  it('es determinista para el mismo nombre', () => {
    expect(colorAvatar('Gonzalo Winter')).toBe(colorAvatar('Gonzalo Winter'));
  });
});

describe('PoliticianAvatar', () => {
  it('con imagen renderiza un <img> con alt igual al nombre', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianAvatar, {
        name: 'Yasna Provoste',
        imageUrl: 'https://commons.wikimedia.org/wiki/Special:FilePath/foto.jpg?width=400',
        size: 64,
      })
    );

    expect(html).toContain('<img');
    expect(html).toContain('alt="Yasna Provoste"');
  });

  it('sin imagen renderiza las iniciales en lugar de un hueco', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianAvatar, {
        name: 'Pedro Araya Guerrero',
        imageUrl: null,
        size: 40,
      })
    );

    expect(html).toContain('PA');
    expect(html).toContain('aria-label="Pedro Araya Guerrero"');
    expect(html).not.toContain('<img');
  });
});
