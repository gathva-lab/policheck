import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  NEUTRAL_PARTY_COLOR,
  PoliticianCard,
  getPartyColor,
} from './PoliticianCard';

const basePolitician = {
  id: 'politico-1',
  full_name: 'Yasna Provoste',
  political_party: 'Democracia Cristiana',
  position: 'Senadora',
  profile_image_url:
    'https://commons.wikimedia.org/wiki/Special:FilePath/foto.jpg?width=400',
};

describe('PoliticianCard', () => {
  it('con image_source wikidata muestra el enlace de atribución a Wikimedia Commons', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianCard, {
        politician: {
          ...basePolitician,
          image_source: 'wikidata',
          image_credit_url:
            'https://commons.wikimedia.org/wiki/File:Yasna_Provoste.jpg',
        },
      })
    );

    expect(html).toContain('Imagen: Wikimedia Commons');
    expect(html).toContain(
      'href="https://commons.wikimedia.org/wiki/File:Yasna_Provoste.jpg"'
    );
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('sin image_credit_url no renderiza la atribución', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianCard, {
        politician: {
          ...basePolitician,
          image_source: 'wikidata',
          image_credit_url: null,
        },
      })
    );

    expect(html).not.toContain('Imagen: Wikimedia Commons');
  });

  it('con image_source distinto de wikidata no renderiza la atribución', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianCard, {
        politician: {
          ...basePolitician,
          image_source: 'manual',
          image_credit_url:
            'https://commons.wikimedia.org/wiki/File:Yasna_Provoste.jpg',
        },
      })
    );

    expect(html).not.toContain('Imagen: Wikimedia Commons');
  });

  it('con political_party null renderiza sin excepción y muestra «Sin partido»', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianCard, {
        politician: { ...basePolitician, political_party: null },
      })
    );

    expect(html).toContain('Sin partido');
  });

  it('con political_party vacío también muestra «Sin partido»', () => {
    const html = renderToStaticMarkup(
      createElement(PoliticianCard, {
        politician: { ...basePolitician, political_party: '   ' },
      })
    );

    expect(html).toContain('Sin partido');
  });

  it('getPartyColor(null) devuelve el color neutro', () => {
    expect(getPartyColor(null)).toBe(NEUTRAL_PARTY_COLOR);
  });

  it('getPartyColor("") devuelve el color neutro', () => {
    expect(getPartyColor('')).toBe(NEUTRAL_PARTY_COLOR);
  });
});
