import { describe, expect, it } from 'vitest';
import {
  PARTIDOS,
  agruparSenadoresPorPartido,
  inicialesPartido,
  nombreOficialPartido,
} from './parties';

describe('nombreOficialPartido', () => {
  it('mapea las diez abreviaturas del padrón a su nombre oficial', () => {
    expect(nombreOficialPartido('P.S.')).toBe('Partido Socialista de Chile');
    expect(nombreOficialPartido('U.D.I.')).toBe('Unión Demócrata Independiente');
    expect(nombreOficialPartido('R.N.')).toBe('Renovación Nacional');
    expect(nombreOficialPartido('P.D.C.')).toBe('Partido Demócrata Cristiano');
    expect(nombreOficialPartido('P.P.D.')).toBe('Partido por la Democracia');
    expect(nombreOficialPartido('P.C')).toBe('Partido Comunista de Chile');
    expect(nombreOficialPartido('F.R.E.V.S.')).toBe('Federación Regionalista Verde Social');
    expect(nombreOficialPartido('Evópoli')).toBe('Evolución Política');
    expect(nombreOficialPartido('Demócratas')).toBe('Demócratas');
    expect(nombreOficialPartido('Independiente')).toBe('Independiente');
  });

  it('devuelve intacta una sigla desconocida y no inventa un nombre', () => {
    expect(nombreOficialPartido('Partido Inventado')).toBe('Partido Inventado');
    expect(nombreOficialPartido('')).toBe('');
  });
});

describe('catálogo de partidos', () => {
  it('contiene exactamente diez partidos sin datos de ideología', () => {
    expect(PARTIDOS).toHaveLength(10);
    for (const partido of PARTIDOS) {
      expect(partido).toEqual({
        sigla: expect.any(String),
        nombreOficial: expect.any(String),
        siglaPadron: expect.any(String),
      });
      expect(Object.keys(partido)).toEqual(['sigla', 'nombreOficial', 'siglaPadron']);
    }
  });

  it('calcula iniciales a partir de las palabras significativas', () => {
    expect(inicialesPartido('Partido Socialista de Chile')).toBe('PSC');
    expect(inicialesPartido('Unión Demócrata Independiente')).toBe('UDI');
    expect(inicialesPartido('')).toBe('');
  });
});

describe('agruparSenadoresPorPartido', () => {
  it('cuenta senadores por partido y no omite partidos sin senadores', () => {
    const resumen = agruparSenadoresPorPartido([
      { nombre: 'Senador Uno', partido: 'P.S.' },
      { nombre: 'Senadora Dos', partido: 'P.S.' },
      { nombre: 'Senador Tres', partido: 'U.D.I.' },
      { nombre: 'Senador Cuatro', partido: 'Independiente' },
    ]);

    expect(resumen).toHaveLength(10);

    const socialistas = resumen.find((partido) => partido.siglaPadron === 'P.S.');
    expect(socialistas?.senadores).toHaveLength(2);

    const udi = resumen.find((partido) => partido.siglaPadron === 'U.D.I.');
    expect(udi?.senadores).toHaveLength(1);

    const independientes = resumen.find((partido) => partido.siglaPadron === 'Independiente');
    expect(independientes?.senadores).toHaveLength(1);

    const sinSenadores = resumen.find((partido) => partido.siglaPadron === 'R.N.');
    expect(sinSenadores?.senadores).toEqual([]);
  });

  it('agrupa también cuando la fuente ya trae el nombre oficial', () => {
    const resumen = agruparSenadoresPorPartido([
      { nombre: 'Senador Uno', partido: 'Partido Socialista de Chile' },
      { nombre: 'Senador Dos', partido: 'P.S.' },
      { nombre: 'Senador Tres', partido: null },
    ]);

    const socialistas = resumen.find((partido) => partido.siglaPadron === 'P.S.');
    expect(socialistas?.senadores).toHaveLength(2);
  });
});
