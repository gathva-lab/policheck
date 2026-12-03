import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { maintenanceAuthFailure } from '@/lib/maintenance-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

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

// El error real de Supabase (o de la RPC) nunca se descarta: sin `detalle`,
// `codigo` y `hint` una causa como el límite de subrequests queda invisible.
function detalleError(error: unknown): {
  detalle: string;
  codigo: string | null;
  hint: string | null;
} {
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

// Cloudflare Workers limita los subrequests por petición (50 en el plan
// gratuito). Cualquier bucle que haga una consulta por fila fallará con más de
// ~16 elementos. Las operaciones masivas van en una función RPC: aquí se hace
// una sola llamada y la importación ocurre completa dentro de Postgres.
export async function POST(request: Request) {
  const authFailure = maintenanceAuthFailure(request);
  if (authFailure) {
    return NextResponse.json(authFailure.body, { status: authFailure.status });
  }

  const configFailure = errorDeConfiguracion();
  if (configFailure) return configFailure;

  try {
    const db = supabaseAdmin();
    const { data, error } = await db.rpc('importar_parlamentarios');

    if (error) {
      console.error('[importar-parlamentarios] Error en la RPC:', error);
      return NextResponse.json(
        {
          error: 'No se pudo importar el padrón de senadores',
          ...detalleError(error),
        },
        { status: 500 }
      );
    }

    return NextResponse.json((data ?? {}) as Record<string, unknown>);
  } catch (error) {
    console.error('[importar-parlamentarios] Error inesperado:', error);
    return NextResponse.json(
      {
        error: 'No se pudo importar el padrón de senadores',
        ...detalleError(error),
      },
      { status: 500 }
    );
  }
}
