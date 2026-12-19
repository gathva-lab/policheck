// Detección de posibles políticos duplicados. La capa es pura: propone
// candidatos para revisión humana y nunca fusiona ni modifica registros.

import { normalizarBusqueda } from '@/lib/search';

export interface PoliticoLigero {
  id: string;
  full_name: string;
  dip_id?: string | null;
  parl_id?: string | null;
  nombre_normalizado?: string | null;
}

export interface PosibleDuplicado {
  a: PoliticoLigero;
  b: PoliticoLigero;
  coincidencia: 'exacta' | 'apellidos';
}

interface NombrePartido {
  normalizado: string;
  tokens: string[];
}

function partirNombre(nombre: string): NombrePartido {
  const normalizado = normalizarBusqueda(nombre);
  return {
    normalizado,
    tokens: normalizado.split(' ').filter((token) => token.length > 0),
  };
}

// Un nombre es prefijo del otro respetando límites de palabra y ambos
// comparten el primer apellido (la palabra siguiente al nombre de pila).
function esPrefijoConMismoApellido(a: NombrePartido, b: NombrePartido): boolean {
  if (a.tokens.length < 2 || b.tokens.length < 2) return false;
  const prefijo =
    a.normalizado.startsWith(`${b.normalizado} `) ||
    b.normalizado.startsWith(`${a.normalizado} `);
  if (!prefijo) return false;
  return a.tokens[1] === b.tokens[1];
}

// Coincidencia por apellidos: comparten los dos apellidos (últimas dos
// palabras) y al menos una parte del nombre de pila.
function compartenApellidosYNombre(a: NombrePartido, b: NombrePartido): boolean {
  if (a.tokens.length < 3 || b.tokens.length < 3) return false;
  const apellidosA = a.tokens.slice(-2);
  const apellidosB = b.tokens.slice(-2);
  if (apellidosA[0] !== apellidosB[0] || apellidosA[1] !== apellidosB[1]) {
    return false;
  }

  const pilaA = a.tokens.slice(0, -2);
  const pilaB = b.tokens.slice(0, -2);
  return pilaA.some((parte) => pilaB.includes(parte));
}

export function detectarDuplicados(politicos: PoliticoLigero[]): PosibleDuplicado[] {
  const normalizados = politicos.map((politico) => partirNombre(politico.full_name));
  const duplicados: PosibleDuplicado[] = [];

  for (let i = 0; i < politicos.length; i += 1) {
    const a = normalizados[i];
    if (a.normalizado.length === 0) continue;

    for (let j = i + 1; j < politicos.length; j += 1) {
      const b = normalizados[j];
      if (b.normalizado.length === 0) continue;

      if (a.normalizado === b.normalizado) {
        duplicados.push({ a: politicos[i], b: politicos[j], coincidencia: 'exacta' });
        continue;
      }

      if (
        esPrefijoConMismoApellido(a, b) ||
        compartenApellidosYNombre(a, b)
      ) {
        duplicados.push({ a: politicos[i], b: politicos[j], coincidencia: 'apellidos' });
      }
    }
  }

  return duplicados;
}
