import { describe, expect, it } from 'vitest';
import { detectarDuplicados, type PoliticoLigero } from './politician-duplicates';

function politico(id: string, full_name: string): PoliticoLigero {
  return { id, full_name };
}

describe('detectarDuplicados', () => {
  it('detecta a Gonzalo Winter y Gonzalo Winter Etcheberry por apellidos', () => {
    const duplicados = detectarDuplicados([
      politico('manual', 'Gonzalo Winter'),
      politico('padron', 'Gonzalo Winter Etcheberry'),
    ]);

    expect(duplicados).toHaveLength(1);
    expect(duplicados[0]).toMatchObject({ coincidencia: 'apellidos' });
    expect(duplicados[0].a.id).toBe('manual');
    expect(duplicados[0].b.id).toBe('padron');
  });

  it('detecta nombres normalizados idénticos como coincidencia exacta', () => {
    const duplicados = detectarDuplicados([
      politico('a', 'José  Pérez'),
      politico('b', 'jose perez'),
    ]);

    expect(duplicados).toHaveLength(1);
    expect(duplicados[0].coincidencia).toBe('exacta');
  });

  it('no marca a Pedro Araya Guerrero y Jaime Araya Guerrero como duplicados', () => {
    const duplicados = detectarDuplicados([
      politico('pedro', 'Pedro Araya Guerrero'),
      politico('jaime', 'Jaime Araya Guerrero'),
    ]);

    expect(duplicados).toEqual([]);
  });

  it('no marca a Karim Bianchi y Carlos Bianchi como duplicados', () => {
    const duplicados = detectarDuplicados([
      politico('karim', 'Karim Bianchi'),
      politico('carlos', 'Carlos Bianchi'),
    ]);

    expect(duplicados).toEqual([]);
  });

  it('detecta apellidos compartidos con una parte del nombre de pila en común', () => {
    const duplicados = detectarDuplicados([
      politico('a', 'Juan Carlos Pérez Soto'),
      politico('b', 'Juan Pérez Soto'),
    ]);

    expect(duplicados).toHaveLength(1);
    expect(duplicados[0].coincidencia).toBe('apellidos');
  });

  it('ignora nombres vacíos', () => {
    expect(
      detectarDuplicados([politico('a', '   '), politico('b', '')])
    ).toEqual([]);
  });
});
