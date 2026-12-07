import { describe, expect, it } from 'vitest';
import {
  coincideConBusqueda,
  filtrarPoliticos,
  normalizarBusqueda,
  type PoliticoBuscable,
} from './search';

const politicos: (PoliticoBuscable & { id: string })[] = [
  {
    id: 'camila',
    full_name: 'Camila Vallejo Dowling',
    political_party: 'Partido Comunista',
  },
  {
    id: 'ordonez',
    full_name: 'María Órdoñez Valenzuela',
    political_party: 'Independiente',
  },
  {
    id: 'boric',
    full_name: 'Gabriel Boric Font',
    political_party: 'Frente Amplio',
  },
  {
    id: 'sin-partido',
    full_name: 'Marcela Ruiz Soto',
    political_party: null,
  },
];

describe('normalizarBusqueda', () => {
  it('pasa a minúsculas y elimina tildes', () => {
    expect(normalizarBusqueda('Órdenes')).toBe('ordenes');
    expect(normalizarBusqueda('CAMILA VALLEJO')).toBe('camila vallejo');
  });

  it('elimina puntuación y colapsa espacios', () => {
    expect(normalizarBusqueda('  Vallejo,  Camila  ')).toBe('vallejo camila');
  });
});

describe('coincideConBusqueda', () => {
  it('encuentra por nombre sin tildes ni mayúsculas', () => {
    expect(coincideConBusqueda(politicos[0], 'vallejo')).toBe(true);
    expect(coincideConBusqueda(politicos[1], 'ordonez')).toBe(true);
    expect(coincideConBusqueda(politicos[1], 'ORDONEZ')).toBe(true);
  });

  it('encuentra por partido', () => {
    expect(coincideConBusqueda(politicos[0], 'comunista')).toBe(true);
  });

  it('tolera partido nulo', () => {
    expect(coincideConBusqueda(politicos[3], 'comunista')).toBe(false);
    expect(coincideConBusqueda(politicos[3], 'marcela')).toBe(true);
  });

  it('con consulta vacía siempre coincide', () => {
    expect(coincideConBusqueda(politicos[2], '   ')).toBe(true);
  });
});

describe('filtrarPoliticos', () => {
  it('"vallejo" muestra solo a Camila Vallejo Dowling', () => {
    const resultado = filtrarPoliticos(politicos, 'vallejo');

    expect(resultado).toHaveLength(1);
    expect(resultado[0].full_name).toBe('Camila Vallejo Dowling');
  });

  it('"ordonez" encuentra a alguien con Órdoñez', () => {
    const resultado = filtrarPoliticos(politicos, 'ordonez');

    expect(resultado.map((p) => p.id)).toEqual(['ordonez']);
  });

  it('"comunista" filtra por partido', () => {
    const resultado = filtrarPoliticos(politicos, 'comunista');

    expect(resultado.map((p) => p.id)).toEqual(['camila']);
  });

  it('sin coincidencias devuelve una lista vacía', () => {
    expect(filtrarPoliticos(politicos, 'inexistente')).toEqual([]);
  });

  it('sin consulta devuelve la lista completa', () => {
    expect(filtrarPoliticos(politicos, '')).toEqual(politicos);
  });
});
