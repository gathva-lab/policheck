import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { maintenanceAuthFailure } from '@/lib/maintenance-auth';
import {
  fetchDiputadosVigentes,
  fetchVotacionDetalle,
  fetchVotacionesPorBoletin,
  nombreCompletoDiputado,
  type VotacionDetalle,
} from '@/lib/external/camara';
import { normalizarNombre } from '@/lib/external/senado';
import { aFormatoRpc } from '@/lib/votaciones-rpc';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// Cada boletín consume 1 petición de listado + N de detalle + N RPC. El tope de
// 10 mantiene la operación lejos del límite de 50 subrequests de Workers.
const MAX_BOLETINES_POR_LOTE = 10;

function supabaseAdmin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}

type ClienteAdmin = ReturnType<typeof supabaseAdmin>;

interface DetalleError {
  detalle: string;
  codigo: string | null;
  hint: string | null;
}

function errorDeConfiguracion() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Configuración del servidor incompleta' }, { status: 500 });
  }
  return null;
}

// El error real de Supabase (o del WS) nunca se descarta: sin `detalle`,
// `codigo` y `hint` una causa como el límite de subrequests queda invisible.
function detalleError(error: unknown): DetalleError {
  if (error && typeof error === 'object') {
    const datos = error as Record<string, unknown>;
    return {
      detalle: typeof datos.message === 'string' ? datos.message : 'Error desconocido',
      codigo: typeof datos.code === 'string' ? datos.code : null,
      hint: typeof datos.hint === 'string' ? datos.hint : null,
    };
  }
  return { detalle: String(error), codigo: null, hint: null };
}

class ErrorProcesamiento extends Error {
  readonly info: DetalleError;
  readonly contexto: Record<string, string>;
  readonly status: number;

  constructor(
    mensaje: string,
    error: unknown,
    contexto: Record<string, string> = {},
    status = 502
  ) {
    super(mensaje);
    this.name = 'ErrorProcesamiento';
    this.info = detalleError(error);
    this.contexto = contexto;
    this.status = status;
  }
}

function totalesEsperadosDe(detalle: VotacionDetalle): number {
  return (
    detalle.totales.afirmativos +
    detalle.totales.negativos +
    detalle.totales.abstenciones +
    detalle.totales.dispensados
  );
}

interface ConteoBoletin {
  boletin: string;
  votaciones: number;
  guardadas: number;
  votos: number;
  vinculados: number;
}

async function guardarDetalle(
  db: ClienteAdmin,
  boletin: string,
  detalle: VotacionDetalle
): Promise<{ votos: number; vinculados: number }> {
  const totalesEsperados = totalesEsperadosDe(detalle);

  if (totalesEsperados > 0 && detalle.votos.length === 0) {
    throw new ErrorProcesamiento(
      'La votación tiene totales pero no se parsearon votos nominales',
      {
        message: 'La votación tiene totales pero no se parsearon votos nominales',
        totalesEsperados,
        votos: 0,
        votacionId: detalle.resumen.id,
      },
      { boletin, votacionId: detalle.resumen.id },
      500
    );
  }

  const { data, error } = await db.rpc('guardar_votacion', {
    datos: aFormatoRpc(detalle),
  });

  if (error) {
    throw new ErrorProcesamiento(
      'No se pudo guardar la votación en la base',
      error,
      { boletin, votacionId: detalle.resumen.id },
      500
    );
  }

  const guardado = (data ?? {}) as { votos?: unknown; vinculados?: unknown };
  const votos =
    typeof guardado.votos === 'number' ? guardado.votos : Number(guardado.votos ?? 0);
  const vinculados =
    typeof guardado.vinculados === 'number'
      ? guardado.vinculados
      : Number(guardado.vinculados ?? 0);

  if (votos === 0 && totalesEsperados > 0) {
    throw new ErrorProcesamiento(
      'La RPC no guardó votos nominales aunque la votación tiene totales',
      {
        message: 'La RPC no guardó votos nominales aunque la votación tiene totales',
        votos,
        totalesEsperados,
        votacionId: detalle.resumen.id,
      },
      { boletin, votacionId: detalle.resumen.id },
      500
    );
  }

  return { votos, vinculados };
}

async function procesarBoletin(db: ClienteAdmin, boletin: string): Promise<ConteoBoletin> {
  let votaciones;
  try {
    votaciones = await fetchVotacionesPorBoletin(boletin);
  } catch (error) {
    throw new ErrorProcesamiento('No se pudo leer el listado de votaciones', error, {
      boletin,
    });
  }

  const conteo: ConteoBoletin = {
    boletin,
    votaciones: votaciones.length,
    guardadas: 0,
    votos: 0,
    vinculados: 0,
  };

  for (const resumen of votaciones) {
    let detalle: VotacionDetalle;
    try {
      detalle = await fetchVotacionDetalle(resumen.id);
    } catch (error) {
      throw new ErrorProcesamiento('No se pudo leer el detalle de la votación', error, {
        boletin,
        votacionId: resumen.id,
      });
    }

    const guardado = await guardarDetalle(db, boletin, detalle);
    conteo.guardadas += 1;
    conteo.votos += guardado.votos;
    conteo.vinculados += guardado.vinculados;
  }

  return conteo;
}

async function importarDiputados(db: ClienteAdmin) {
  let diputados;
  try {
    diputados = await fetchDiputadosVigentes();
  } catch (error) {
    throw new ErrorProcesamiento('No se pudo leer el padrón de diputados', error);
  }

  if (diputados.length === 0) {
    return {
      ok: true,
      accion: 'diputados',
      diputados: 0,
      creados: 0,
      vinculados: 0,
      aviso: 'La Cámara devolvió un padrón vacío; no se modificó la base.',
    };
  }

  const filas = diputados.map((diputado) => {
    const nombre = nombreCompletoDiputado(diputado);
    return {
      dip_id: diputado.dipId,
      nombre,
      nombre_normalizado: normalizarNombre(nombre),
      apellido_paterno: diputado.apellidoPaterno,
      apellido_materno: diputado.apellidoMaterno,
      fecha_nacimiento: diputado.fechaNacimiento,
      sexo: diputado.sexo,
    };
  });

  const { data, error } = await db.rpc('importar_diputados', { datos: filas });

  if (error) {
    throw new ErrorProcesamiento('No se pudo importar el padrón de diputados', error, {}, 500);
  }

  return { ok: true, accion: 'diputados', ...((data ?? {}) as Record<string, unknown>) };
}

function respuestaDeError(error: unknown) {
  if (error instanceof ErrorProcesamiento) {
    return NextResponse.json(
      {
        ok: false,
        error: error.message,
        ...error.info,
        contexto: error.contexto,
      },
      { status: error.status }
    );
  }
  return NextResponse.json(
    { ok: false, error: 'No se pudo procesar la solicitud', ...detalleError(error) },
    { status: 500 }
  );
}

export async function POST(request: Request) {
  const authFailure = maintenanceAuthFailure(request);
  if (authFailure) {
    return NextResponse.json(authFailure.body, { status: authFailure.status });
  }

  const configFailure = errorDeConfiguracion();
  if (configFailure) return configFailure;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const accion = typeof body?.accion === 'string' ? body.accion : '';

  if (accion !== 'diputados' && accion !== 'boletin' && accion !== 'lote') {
    return NextResponse.json(
      {
        error: 'Acción no reconocida',
        hint: 'usa {"accion":"diputados"}, {"accion":"boletin","boletin":"17981-35"} o {"accion":"lote","boletines":[...]}',
      },
      { status: 400 }
    );
  }

  const db = supabaseAdmin();

  try {
    if (accion === 'diputados') {
      return NextResponse.json(await importarDiputados(db));
    }

    if (accion === 'boletin') {
      const boletin = typeof body?.boletin === 'string' ? body.boletin.trim() : '';
      if (!boletin) {
        return NextResponse.json(
          {
            error: 'Falta el boletín',
            hint: 'envía {"accion":"boletin","boletin":"17981-35"}',
          },
          { status: 400 }
        );
      }

      const conteo = await procesarBoletin(db, boletin);
      return NextResponse.json({ ok: true, accion: 'boletin', ...conteo, pendientes: [] });
    }

    const crudos = Array.isArray(body?.boletines) ? body.boletines : [];
    const boletines = [
      ...new Set(
        crudos
          .filter((valor): valor is string => typeof valor === 'string')
          .map((valor) => valor.trim())
          .filter((valor) => valor.length > 0)
      ),
    ];

    if (boletines.length === 0) {
      return NextResponse.json(
        {
          error: 'Falta la lista de boletines',
          hint: 'envía {"accion":"lote","boletines":["17981-35"]}',
        },
        { status: 400 }
      );
    }

    const procesar = boletines.slice(0, MAX_BOLETINES_POR_LOTE);
    const pendientes = boletines.slice(MAX_BOLETINES_POR_LOTE);
    const resultados: ConteoBoletin[] = [];
    const errores: Array<DetalleError & { contexto: Record<string, string> }> = [];

    for (const boletin of procesar) {
      try {
        resultados.push(await procesarBoletin(db, boletin));
      } catch (error) {
        if (error instanceof ErrorProcesamiento) {
          errores.push({ ...error.info, contexto: error.contexto });
          pendientes.push(boletin);
        } else {
          errores.push({ ...detalleError(error), contexto: { boletin } });
          pendientes.push(boletin);
        }
      }
    }

    return NextResponse.json({
      ok: errores.length === 0,
      accion: 'lote',
      boletines: resultados.length,
      votaciones: resultados.reduce((total, item) => total + item.votaciones, 0),
      guardadas: resultados.reduce((total, item) => total + item.guardadas, 0),
      votos: resultados.reduce((total, item) => total + item.votos, 0),
      vinculados: resultados.reduce((total, item) => total + item.vinculados, 0),
      pendientes,
      errores,
      resultados,
    });
  } catch (error) {
    console.error('[votaciones] Error procesando la solicitud:', error);
    return respuestaDeError(error);
  }
}
