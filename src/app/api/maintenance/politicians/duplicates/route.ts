import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { maintenanceAuthFailure } from '@/lib/maintenance-auth';
import {
  detectarDuplicados,
  type PoliticoLigero,
} from '@/lib/politician-duplicates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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

export async function GET(request: Request) {
  const authFailure = maintenanceAuthFailure(request);
  if (authFailure) {
    return NextResponse.json(authFailure.body, { status: authFailure.status });
  }

  const configFailure = errorDeConfiguracion();
  if (configFailure) return configFailure;

  try {
    const db = supabaseAdmin();
    const { data, error } = await db
      .from('politicians')
      .select('id, full_name, dip_id, parl_id, nombre_normalizado')
      .order('full_name', { ascending: true });

    if (error) {
      console.error('[politicians-duplicates] Error leyendo políticos:', error);
      const detalle =
        error && typeof error === 'object' && 'message' in error
          ? String((error as { message?: unknown }).message)
          : String(error);
      return NextResponse.json(
        { error: 'No se pudieron leer los políticos', detalle },
        { status: 500 }
      );
    }

    const politicos = (data ?? []) as PoliticoLigero[];
    const duplicados = detectarDuplicados(politicos);

    return NextResponse.json({
      ok: true,
      total: duplicados.length,
      duplicados,
    });
  } catch (error) {
    console.error('[politicians-duplicates] Error inesperado:', error);
    const detalle = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: 'No se pudieron detectar duplicados', detalle },
      { status: 500 }
    );
  }
}
