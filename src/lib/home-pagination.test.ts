import { describe, expect, it } from 'vitest';
import {
  POLITICOS_POR_PAGINA,
  calcularPagina,
  leerPagina,
} from './home-pagination';

describe('leerPagina', () => {
  it('sin parámetro devuelve la página 1', () => {
    expect(leerPagina(undefined)).toBe(1);
    expect(leerPagina('')).toBe(1);
  });

  it('acepta la primera posición de un array', () => {
    expect(leerPagina(['3', '7'])).toBe(3);
  });

  it('cae en 1 con valores inválidos o negativos', () => {
    expect(leerPagina('abc')).toBe(1);
    expect(leerPagina('0')).toBe(1);
    expect(leerPagina('-2')).toBe(1);
  });
});

describe('calcularPagina', () => {
  it('usa 24 políticos por página', () => {
    expect(POLITICOS_POR_PAGINA).toBe(24);
    expect(calcularPagina(1, 203)).toEqual({
      pagina: 1,
      totalPaginas: 9,
      desde: 0,
      hasta: 23,
    });
    expect(calcularPagina(2, 203)).toEqual({
      pagina: 2,
      totalPaginas: 9,
      desde: 24,
      hasta: 47,
    });
  });

  it('nunca pide más de 24 filas al rango de Supabase', () => {
    for (let pagina = 1; pagina <= 9; pagina += 1) {
      const rango = calcularPagina(pagina, 203);
      expect(rango.hasta - rango.desde + 1).toBe(POLITICOS_POR_PAGINA);
    }
  });

  it('ajusta una página fuera de rango a la última existente', () => {
    expect(calcularPagina(99, 203)).toMatchObject({
      pagina: 9,
      totalPaginas: 9,
      desde: 192,
      hasta: 215,
    });
  });

  it('con cero políticos mantiene una única página vacía', () => {
    expect(calcularPagina(1, 0)).toEqual({
      pagina: 1,
      totalPaginas: 1,
      desde: 0,
      hasta: 23,
    });
  });
});
