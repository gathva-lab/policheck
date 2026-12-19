import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { maintenanceAuthFailure } from '@/lib/maintenance-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

interface PoliticoBasico {
  id: string;
  full_name: string;
}

function supabaseAdmin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}

function errorDeConfiguracion() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Configuración del servidor incompleta' }, { status: 500 });
  }
  return null;
}

function detalleError(error: unknown): string {
  if (error && typeof error === 'object') {
    const datos = error as Record<string, unknown>;
    if (typeof datos.message === 'string') return datos.message;
  }
  return String(error);
}

// `ai_reports` puede o no tener la columna politician_id según la base. Si no
// existe se omite el movimiento sin romper la fusión de fuentes.
function esColumnaInexistente(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const datos = error as Record<string, unknown>;
  const codigo = typeof datos.code === 'string' ? datos.code : '';
  const mensaje = typeof datos.message === 'string' ? datos.message : '';
  return (
    codigo === '42703' ||
    codigo === 'PGRST204' ||
    /column .* does not exist|could not find the 'politician_id' column/i.test(mensaje)
  );
}

export async function POST(request: Request) {
  const authFailure = maintenanceAuthFailure(request);
  if (authFailure) {
    return NextResponse.json(authFailure.body, { status: authFailure.status });
  }

  const configFailure = errorDeConfiguracion();
  if (configFailure) return configFailure;

  const body = (await request.json().catch(() => null)) as
    | { origenId?: unknown; destinoId?: unknown }
    | null;
  const origenId = typeof body?.origenId === 'string' ? body.origenId.trim() : '';
  const destinoId = typeof body?.destinoId === 'string' ? body.destinoId.trim() : '';

  if (!origenId || !destinoId) {
    return NextResponse.json(
      { error: 'Se requieren origenId y destinoId' },
      { status: 400 }
    );
  }

  if (origenId === destinoId) {
    return NextResponse.json(
      { error: 'origenId y destinoId deben ser distintos' },
      { status: 400 }
    );
  }

  try {
    const db = supabaseAdmin();

    const { data: politicos, error: errorPoliticos } = await db
      .from('politicians')
      .select('id, full_name')
      .in('id', [origenId, destinoId]);

    if (errorPoliticos) {
      console.error('[politicians-merge] Error leyendo políticos:', errorPoliticos);
      return NextResponse.json(
        { error: 'No se pudieron leer los políticos', detalle: detalleError(errorPoliticos) },
        { status: 500 }
      );
    }

    const encontrados = (politicos ?? []) as PoliticoBasico[];
    const existeOrigen = encontrados.some((politico) => politico.id === origenId);
    const existeDestino = encontrados.some((politico) => politico.id === destinoId);

    if (!existeOrigen || !existeDestino) {
      return NextResponse.json(
        {
          error: 'Alguno de los políticos no existe',
          origenExiste: existeOrigen,
          destinoExiste: existeDestino,
        },
        { status: 400 }
      );
    }

    const { data: fuentesOrigenData, error: errorFuentesOrigen } = await db
      .from('sources')
      .select('id')
      .eq('politician_id', origenId);

    if (errorFuentesOrigen) {
      console.error('[politicians-merge] Error leyendo fuentes del origen:', errorFuentesOrigen);
      return NextResponse.json(
        { error: 'No se pudieron leer las fuentes del origen', detalle: detalleError(errorFuentesOrigen) },
        { status: 500 }
      );
    }

    const { data: fuentesDestinoData, error: errorFuentesDestino } = await db
      .from('sources')
      .select('id')
      .eq('politician_id', destinoId);

    if (errorFuentesDestino) {
      console.error('[politicians-merge] Error leyendo fuentes del destino:', errorFuentesDestino);
      return NextResponse.json(
        { error: 'No se pudieron leer las fuentes del destino', detalle: detalleError(errorFuentesDestino) },
        { status: 500 }
      );
    }

    const fuentesOrigen = (fuentesOrigenData ?? []) as Array<{ id: string }>;
    const fuentesDestino = (fuentesDestinoData ?? []) as Array<{ id: string }>;

    if (fuentesOrigen.length > 0 && fuentesDestino.length > 0) {
      return NextResponse.json(
        {
          error:
            'El origen y el destino ya tienen fuentes; hay que decidir cuál es el político canónico antes de fusionar',
        },
        { status: 400 }
      );
    }

    const { data: movidasData, error: errorMover } = await db
      .from('sources')
      .update({ politician_id: destinoId })
      .eq('politician_id', origenId)
      .select('id');

    if (errorMover) {
      console.error('[politicians-merge] Error moviendo fuentes:', errorMover);
      return NextResponse.json(
        { error: 'No se pudieron mover las fuentes', detalle: detalleError(errorMover) },
        { status: 500 }
      );
    }

    const fuentesMovidas = Array.isArray(movidasData)
      ? movidasData.length
      : fuentesOrigen.length;

    // Mover o actualizar los reportes IA enlazados a las fuentes movidas (o al
    // político de origen) si la tabla almacena politician_id.
    const idsFuentesMovidas = fuentesOrigen.map((fuente) => fuente.id);
    let columnaReportesDisponible = true;

    if (idsFuentesMovidas.length > 0) {
      const { error: errorReportesFuentes } = await db
        .from('ai_reports')
        .update({ politician_id: destinoId })
        .in('source_id', idsFuentesMovidas);

      if (errorReportesFuentes) {
        if (!esColumnaInexistente(errorReportesFuentes)) {
          console.error('[politicians-merge] Error actualizando ai_reports por fuente:', errorReportesFuentes);
          return NextResponse.json(
            {
              error: 'No se pudieron actualizar los reportes IA',
              detalle: detalleError(errorReportesFuentes),
            },
            { status: 500 }
          );
        }
        columnaReportesDisponible = false;
      }
    }

    if (columnaReportesDisponible) {
      const { error: errorReportesPolitico } = await db
        .from('ai_reports')
        .update({ politician_id: destinoId })
        .eq('politician_id', origenId);

      if (errorReportesPolitico && !esColumnaInexistente(errorReportesPolitico)) {
        console.error('[politicians-merge] Error actualizando ai_reports por político:', errorReportesPolitico);
        return NextResponse.json(
          {
            error: 'No se pudieron actualizar los reportes IA',
            detalle: detalleError(errorReportesPolitico),
          },
          { status: 500 }
        );
      }
    }

    // Borrar el origen solo si quedó realmente sin fuentes.
    const { data: restantesData, error: errorRestantes } = await db
      .from('sources')
      .select('id')
      .eq('politician_id', origenId);

    if (errorRestantes) {
      console.error('[politicians-merge] Error comprobando fuentes restantes:', errorRestantes);
      return NextResponse.json(
        { error: 'No se pudieron comprobar las fuentes restantes', detalle: detalleError(errorRestantes) },
        { status: 500 }
      );
    }

    const restantes = (restantesData ?? []) as Array<{ id: string }>;
    let origenEliminado = false;

    if (restantes.length === 0) {
      const { error: errorBorrar } = await db
        .from('politicians')
        .delete()
        .eq('id', origenId);

      if (errorBorrar) {
        console.error('[politicians-merge] Error eliminando político origen:', errorBorrar);
        return NextResponse.json(
          { error: 'No se pudo eliminar el político de origen', detalle: detalleError(errorBorrar) },
          { status: 500 }
        );
      }
      origenEliminado = true;
    }

    return NextResponse.json({ ok: true, fuentesMovidas, origenEliminado });
  } catch (error) {
    console.error('[politicians-merge] Error inesperado:', error);
    return NextResponse.json(
      { error: 'No se pudo fusionar los políticos', detalle: detalleError(error) },
      { status: 500 }
    );
  }
}
