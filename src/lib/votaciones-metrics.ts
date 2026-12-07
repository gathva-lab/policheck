import type { VotoPolitico } from './votaciones-data';

// Una muestra pequeña describe una anécdota, no un patrón. Con menos de cinco
// votaciones la ficha muestra el listado, pero no porcentajes.
export const MIN_VOTACIONES_PERFIL = 5;

export type OpcionVoto = 'Afirmativo' | 'Negativo' | 'Abstención' | 'No Vota' | 'Otro';

export interface MetricasVotaciones {
  totalVotaciones: number;
  participacion: number | null;
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  noVota: number;
  suficiente: boolean;
}

// La Cámara entrega «Abstencion» sin tilde y «No Vota» con espacio. Se compara
// sin tildes ni mayúsculas para que un cambio de formato no rompa los conteos.
export function normalizarOpcion(opcion: string): OpcionVoto {
  const limpia = opcion
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  switch (limpia) {
    case 'afirmativo':
      return 'Afirmativo';
    case 'negativo':
      return 'Negativo';
    case 'abstencion':
      return 'Abstención';
    case 'no vota':
      return 'No Vota';
    default:
      return 'Otro';
  }
}

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function calcularMetricasVotaciones(
  votos: VotoPolitico[]
): MetricasVotaciones {
  const totalVotaciones = votos.length;
  let afirmativos = 0;
  let negativos = 0;
  let abstenciones = 0;
  let noVota = 0;

  for (const voto of votos) {
    switch (normalizarOpcion(voto.opcion)) {
      case 'Afirmativo':
        afirmativos += 1;
        break;
      case 'Negativo':
        negativos += 1;
        break;
      case 'Abstención':
        abstenciones += 1;
        break;
      case 'No Vota':
        noVota += 1;
        break;
      default:
        // Opciones como «Dispensado» no se inventan como un voto emitido, pero
        // tampoco se suman a una categoría que no les corresponde.
        break;
    }
  }

  // Participar es emitir un voto: solo «No Vota» queda fuera. El resto de las
  // opciones (incluidas las no clasificadas) cuentan como participación.
  const participacion =
    totalVotaciones > 0
      ? redondear(((totalVotaciones - noVota) / totalVotaciones) * 100)
      : null;

  return {
    totalVotaciones,
    participacion,
    afirmativos,
    negativos,
    abstenciones,
    noVota,
    suficiente: totalVotaciones >= MIN_VOTACIONES_PERFIL,
  };
}

// TODO pendiente: disidencia con el partido. No se implementa porque la Cámara
// no publica la militancia de los diputados y sin partido no existe una mayoría
// de referencia real. Calcularla ahora sería inventar el dato.
