import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  PoliticianSearchView,
  type PoliticianListItem,
} from './PoliticianSearch';

const politicos: PoliticianListItem[] = [
  {
    id: 'camila',
    full_name: 'Camila Vallejo Dowling',
    political_party: 'Partido Comunista',
    position: 'Exministra Segpres',
    profile_image_url: null,
  },
  {
    id: 'ordonez',
    full_name: 'María Órdoñez Valenzuela',
    political_party: 'Independiente',
    position: 'Diputada',
    profile_image_url: null,
  },
  {
    id: 'boric',
    full_name: 'Gabriel Boric Font',
    political_party: 'Frente Amplio',
    position: 'Presidente',
    profile_image_url: null,
  },
];

function renderizar(
  query: string,
  politicians: PoliticianListItem[] = politicos,
  onQueryChange: (value: string) => void = () => {}
) {
  return renderToStaticMarkup(
    createElement(PoliticianSearchView, { politicians, query, onQueryChange })
  );
}

describe('PoliticianSearchView', () => {
  it('renderiza el campo accesible y el contador total', () => {
    const html = renderizar('');

    expect(html).toContain('Buscar por nombre o partido…');
    expect(html).toContain('aria-label="Buscar políticos"');
    expect(html).toContain('Mostrando 3 de 3 en esta página');
    expect(html).toContain('La búsqueda filtra la página actual. Usa la paginación para ver el resto.');
    expect(html).toContain('aria-live="polite"');
  });

  it('filtra por nombre y refleja el número de resultados', () => {
    const html = renderizar('vallejo');

    expect(html).toContain('Camila Vallejo Dowling');
    expect(html).not.toContain('Gabriel Boric Font');
    expect(html).toContain('1 resultados en esta página');
  });

  it('filtra por partido', () => {
    const html = renderizar('comunista');

    expect(html).toContain('Camila Vallejo Dowling');
    expect(html).not.toContain('Gabriel Boric Font');
  });

  it('normaliza tildes al buscar', () => {
    const html = renderizar('ordonez');

    expect(html).toContain('María Órdoñez Valenzuela');
    expect(html).not.toContain('Camila Vallejo Dowling');
  });

  it('muestra el mensaje de sin resultados y el botón de limpiar', () => {
    const html = renderizar('inexistente');

    expect(html).toContain('No hay políticos que coincidan con «inexistente»');
    expect(html).toContain('Limpiar búsqueda');
    expect(html).toContain('0 resultados en esta página');
  });

  it('con la lista vacía muestra el estado global', () => {
    const html = renderizar('', []);

    expect(html).toContain('Aún no hay políticos registrados.');
  });
});
