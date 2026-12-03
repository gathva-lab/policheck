import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { cargarMetricasPolitico } from '@/lib/politician-metrics-data';

export const dynamic = 'force-dynamic';

// Endpoint público: la lectura usa el cliente anónimo del servidor y la RLS de
// lectura ya existente, sin claves adicionales.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const metricas = await cargarMetricasPolitico(supabase, id);
  return NextResponse.json(metricas);
}
