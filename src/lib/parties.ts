// Catálogo de los partidos que aparecen en el padrón público del Senado.
// La abreviatura del padrón no siempre coincide con el nombre que usa la
// ficha del político, por eso se normaliza a un nombre oficial verificable.
// No se incluye ideología, espectro político ni oficialismo/oposición.

export interface Partido {
  sigla: string;
  nombreOficial: string;
  siglaPadron: string;
}

export interface SenadorPadron {
  nombre: string;
  partido: string | null;
}

export interface PartidoConSenadores<T extends SenadorPadron = SenadorPadron> extends Partido {
  senadores: T[];
}

export const PARTIDOS: readonly Partido[] = [
  { sigla: 'PS', nombreOficial: 'Partido Socialista de Chile', siglaPadron: 'P.S.' },
  { sigla: 'UDI', nombreOficial: 'Unión Demócrata Independiente', siglaPadron: 'U.D.I.' },
  { sigla: 'RN', nombreOficial: 'Renovación Nacional', siglaPadron: 'R.N.' },
  { sigla: 'PDC', nombreOficial: 'Partido Demócrata Cristiano', siglaPadron: 'P.D.C.' },
  { sigla: 'PPD', nombreOficial: 'Partido por la Democracia', siglaPadron: 'P.P.D.' },
  { sigla: 'PC', nombreOficial: 'Partido Comunista de Chile', siglaPadron: 'P.C' },
  {
    sigla: 'FREVS',
    nombreOficial: 'Federación Regionalista Verde Social',
    siglaPadron: 'F.R.E.V.S.',
  },
  { sigla: 'EVOPOLI', nombreOficial: 'Evolución Política', siglaPadron: 'Evópoli' },
  { sigla: 'DEMOCRATAS', nombreOficial: 'Demócratas', siglaPadron: 'Demócratas' },
  { sigla: 'IND', nombreOficial: 'Independiente', siglaPadron: 'Independiente' },
];

const POR_SIGLA_PADRON = new Map(
  PARTIDOS.map((partido) => [partido.siglaPadron, partido.nombreOficial])
);

const POR_NOMBRE_OFICIAL = new Map(
  PARTIDOS.map((partido) => [partido.nombreOficial, partido])
);

// Si la abreviatura no está en el catálogo no se inventa un nombre: se
// devuelve exactamente el texto recibido para no perder información.
export function nombreOficialPartido(siglaPadron: string): string {
  return POR_SIGLA_PADRON.get(siglaPadron) ?? siglaPadron;
}

// Iniciales para mostrar. Prioriza las palabras que empiezan con mayúscula
// (nombres propios) y, si no hay, usa todas las palabras del nombre.
export function inicialesPartido(nombreOficial: string): string {
  const palabras = nombreOficial.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return '';

  const significativas = palabras.filter((palabra) => /^[A-ZÁÉÍÓÚÜÑ]/.test(palabra));
  const base = significativas.length > 0 ? significativas : palabras;

  return base
    .map((palabra) => palabra[0])
    .join('')
    .toUpperCase()
    .slice(0, 4);
}

function coincideConPartido(senador: SenadorPadron, partido: Partido): boolean {
  if (!senador.partido) return false;
  if (senador.partido === partido.siglaPadron) return true;
  return nombreOficialPartido(senador.partido) === partido.nombreOficial;
}

// Devuelve siempre los diez partidos del catálogo, en el orden de la tabla del
// padrón, con los senadores que declaran esa tienda. Un partido sin senadores
// aparece con lista vacía, nunca se omite.
export function agruparSenadoresPorPartido<T extends SenadorPadron>(
  senadores: readonly T[]
): PartidoConSenadores<T>[] {
  return PARTIDOS.map((partido) => ({
    ...partido,
    senadores: senadores.filter((senador) => coincideConPartido(senador, partido)),
  }));
}

export function buscarPartidoPorNombreOficial(nombreOficial: string): Partido | undefined {
  return POR_NOMBRE_OFICIAL.get(nombreOficial);
}
