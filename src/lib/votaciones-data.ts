import type { SupabaseClient } from '@supabase/supabase-js';

// Voto de un político en una votación, ya unido con el resumen del proyecto.
// Los campos del resumen pueden faltar en la base: la UI los trata como «sin
// dato» en lugar de inventar un valor.
export interface VotoPolitico {
  votacionId: string;
  fecha: string | null;
  boletin: string | null;
  articulo: string | null;
  tramite: string | null;
  resultado: string | null;
  opcion: string;
  totalAfirmativos: number | null;
  totalNegativos: number | null;
  totalAbstenciones: number | null;
}

interface FilaVotacion {
  id: string | null;
  fecha: string | null;
  boletin: string | null;
  articulo: string | null;
  tramite: string | null;
  resultado: string | null;
  total_afirmativos: number | null;
  total_negativos: number | null;
  total_abstenciones: number | null;
}

interface FilaVoto {
  votacion_id: string | null;
  opcion: string | null;
  votaciones: FilaVotacion | FilaVotacion[] | null;
}

function votacionDeFila(fila: FilaVoto): FilaVotacion | null {
  if (Array.isArray(fila.votaciones)) return fila.votaciones[0] ?? null;
  return fila.votaciones;
}

function numeroONulo(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  const numero = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(numero) ? numero : null;
}

function tiempoDeFecha(fecha: string | null): number {
  if (!fecha) return Number.NEGATIVE_INFINITY;
  const tiempo = Date.parse(fecha);
  return Number.isNaN(tiempo) ? Number.NEGATIVE_INFINITY : tiempo;
}

// La consulta de votos se hace solo para diputados: los senadores y las figuras
// sin DIPID no tienen votos nominales de la Cámara. Devolver [] sin error evita
// que la ficha falle cuando la persona no participa en esa cámara.
export async function cargarVotosDePolitico(
  supabase: SupabaseClient,
  politicianId: string,
  limite = 50
): Promise<VotoPolitico[]> {
  const { data: politico, error: errorPolitico } = await supabase
    .from('politicians')
    .select('dip_id')
    .eq('id', politicianId)
    .maybeSingle();

  if (errorPolitico) {
    console.error('[votaciones] Error leyendo el político:', errorPolitico);
    return [];
  }

  const dipId =
    politico && typeof politico === 'object'
      ? (politico as { dip_id?: string | null }).dip_id
      : null;

  if (!dipId) return [];

  // `votos_parlamentario.parliamentarian_id` apunta a `parliamentarians`, no a
  // `politicians`. Se resuelve el vínculo de la ficha para filtrar por el id
  // correcto; además se conserva `dip_id`, que la tabla guarda siempre y
  // permite recuperar votos aunque el mapeo nominal siga pendiente.
  const { data: parlamentario } = await supabase
    .from('parliamentarians')
    .select('id')
    .eq('politician_id', politicianId)
    .maybeSingle();

  const parliamentarianId =
    parlamentario && typeof parlamentario === 'object'
      ? (parlamentario as { id?: string | null }).id
      : null;

  const seleccion =
    'votacion_id, opcion, votaciones!inner(id, fecha, boletin, articulo, tramite, resultado, total_afirmativos, total_negativos, total_abstenciones)';

  let consulta = supabase
    .from('votos_parlamentario')
    .select(seleccion)
    .order('fecha', { referencedTable: 'votaciones', ascending: false, nullsFirst: false })
    .limit(Math.max(1, limite));

  if (parliamentarianId) {
    consulta = consulta.or(
      `parliamentarian_id.eq.${parliamentarianId},dip_id.eq.${dipId}`
    );
  } else {
    consulta = consulta.eq('dip_id', dipId);
  }

  const { data, error } = await consulta;

  if (error) {
    console.error('[votaciones] Error leyendo los votos:', error);
    return [];
  }

  const votos: VotoPolitico[] = ((data ?? []) as FilaVoto[])
    .map((fila) => {
      const votacion = votacionDeFila(fila);
      if (!votacion) return null;

      return {
        votacionId: fila.votacion_id ?? votacion.id ?? '',
        fecha: votacion.fecha,
        boletin: votacion.boletin,
        articulo: votacion.articulo,
        tramite: votacion.tramite,
        resultado: votacion.resultado,
        opcion: fila.opcion ?? 'No Vota',
        totalAfirmativos: numeroONulo(votacion.total_afirmativos),
        totalNegativos: numeroONulo(votacion.total_negativos),
        totalAbstenciones: numeroONulo(votacion.total_abstenciones),
      } satisfies VotoPolitico;
    })
    .filter((voto): voto is VotoPolitico => voto !== null);

  // El orden de la base ya es descendente, pero se repite en memoria para que
  // la ficha no dependa de que el join aplique bien el orden.
  return votos.sort((a, b) => tiempoDeFecha(b.fecha) - tiempoDeFecha(a.fecha));
}

// La sección solo ocupa espacio cuando la persona tiene DIPID (es diputado) o
// cuando ya hay votos cargados. Así un senador no muestra un bloque vacío.
export function debeMostrarVotaciones(
  dipId: string | null | undefined,
  votos: VotoPolitico[]
): boolean {
  return Boolean(dipId) || votos.length > 0;
}
