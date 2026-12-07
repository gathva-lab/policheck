import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { cargarVotosDePolitico } from '@/lib/votaciones-data';
import { calcularMetricasVotaciones } from '@/lib/votaciones-metrics';

export const dynamic = 'force-dynamic';

// Endpoint público: usa el cliente anónimo del servidor y la RLS de lectura que
// ya existe en `votaciones` y `votos_parlamentario`.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const votos = await cargarVotosDePolitico(supabase, id);
  const metricas = calcularMetricasVotaciones(votos);

  return NextResponse.json({ votos, metricas });
}
