import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { maintenanceAuthFailure } from '@/lib/maintenance-auth';
import { nombreOficialPartido } from '@/lib/parties';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

interface FilaParlamentario {
  id: string;
  parl_id: string;
  nombre: string;
  partido: string | null;
  politician_id: string | null;
}

interface PoliticoExistente {
  id: string;
}

// El cargo se escribe neutro: no se infiere el género a partir del nombre.
const CARGO_NEUTRO = 'Senador/a';
const ORIGEN_PADRON = 'padron_senado';

function supabaseAdmin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}

function partidoOficial(partido: string | null): string {
  const limpio = partido?.trim();
  if (!limpio) return 'Sin dato';
  return nombreOficialPartido(limpio);
}

function errorDeConfiguracion() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: 'Configuración del servidor incompleta' }, { status: 500 });
  }
  return null;
}

export async function POST(request: Request) {
  const authFailure = maintenanceAuthFailure(request);
  if (authFailure) {
    return NextResponse.json(authFailure.body, { status: authFailure.status });
  }

  const configFailure = errorDeConfiguracion();
  if (configFailure) return configFailure;

  try {
    const db = supabaseAdmin();

    const { data: filasData, error: errorFilas } = await db
      .from('parliamentarians')
      .select('id, parl_id, nombre, partido, politician_id')
      .order('parl_id', { ascending: true });

    if (errorFilas) {
      console.error('[importar-parlamentarios] Error leyendo el padrón:', errorFilas);
      return NextResponse.json({ error: 'No se pudo leer el padrón' }, { status: 500 });
    }

    const filas = (filasData ?? []) as FilaParlamentario[];
    let creados = 0;
    let yaVinculados = 0;
    const partidosCreados = new Set<string>();

    for (const fila of filas) {
      if (fila.politician_id) {
        yaVinculados += 1;
        continue;
      }

      // Idempotencia: primero se busca el parl_id oficial en politicians.
      const { data: existente, error: errorExistente } = await db
        .from('politicians')
        .select('id')
        .eq('parl_id', fila.parl_id)
        .maybeSingle();

      if (errorExistente) {
        console.error('[importar-parlamentarios] Error buscando por parl_id:', errorExistente);
        return NextResponse.json(
          { error: 'No se pudo comprobar si el político ya existía' },
          { status: 500 }
        );
      }

      let politicianId = (existente as PoliticoExistente | null)?.id ?? null;

      if (politicianId) {
        yaVinculados += 1;
      } else {
        const partido = partidoOficial(fila.partido);
        const { data: creado, error: errorInsert } = await db
          .from('politicians')
          .insert({
            full_name: fila.nombre,
            political_party: partido,
            position: CARGO_NEUTRO,
            origen: ORIGEN_PADRON,
            parl_id: fila.parl_id,
          })
          .select('id')
          .single();

        if (errorInsert || !creado?.id) {
          console.error('[importar-parlamentarios] Error creando político:', errorInsert);
          return NextResponse.json(
            { error: `No se pudo crear el político del parl_id ${fila.parl_id}` },
            { status: 500 }
          );
        }

        politicianId = creado.id as string;
        creados += 1;
        partidosCreados.add(partido);
      }

      // El vínculo es seguro porque el político nace desde el mismo registro
      // oficial; no se busca una coincidencia por nombre entre dos fuentes.
      const { error: errorUpdate } = await db
        .from('parliamentarians')
        .update({
          politician_id: politicianId,
          match_confirmado: true,
          updated_at: new Date().toISOString(),
        })
        .eq('parl_id', fila.parl_id);

      if (errorUpdate) {
        console.error('[importar-parlamentarios] Error vinculando parlamentario:', errorUpdate);
        return NextResponse.json(
          { error: `No se pudo vincular el parl_id ${fila.parl_id}` },
          { status: 500 }
        );
      }
    }

    return NextResponse.json({
      ok: true,
      creados,
      yaVinculados,
      partidosActualizados: partidosCreados.size,
      total: filas.length,
    });
  } catch (error) {
    console.error('[importar-parlamentarios] Error inesperado:', error);
    return NextResponse.json(
      { error: 'No se pudo importar el padrón de senadores' },
      { status: 500 }
    );
  }
}
