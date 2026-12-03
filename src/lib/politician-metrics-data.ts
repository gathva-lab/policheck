import type { SupabaseClient } from '@supabase/supabase-js';
import { dominantContentNature, type ContentNature, type ModelReport } from './consensus';
import { calcularMetricas, type FuenteParaMetricas, type MetricasPolitico } from './politician-metrics';

// `content_nature` NO está duplicada en `sources`: solo vive en
// `ai_reports.report_json.content_nature`. Por eso la naturaleza de cada fuente
// se obtiene con `dominantContentNature` sobre sus reportes vigentes
// (`superseded_at IS NULL`), igual que hace el consenso.

interface FilaSource {
  id: string;
  created_at: string | null;
  verdict_score: unknown;
  consensus_agreement: unknown;
  transcript_words: unknown;
}

interface FilaReporte {
  source_id: string;
  report_json: unknown;
}

function numero(valor: unknown): number | null {
  if (valor === null || valor === undefined) return null;
  const n = typeof valor === 'number' ? valor : Number(valor);
  return Number.isFinite(n) ? n : null;
}

function naturalezaDeReporte(reporte: FilaReporte): ContentNature | null {
  const raw = reporte.report_json;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const valor = (raw as Record<string, unknown>).content_nature;
  return valor === 'opinion' || valor === 'mixto' || valor === 'factual' ? valor : null;
}

function reportesParaNaturaleza(reportes: FilaReporte[]): ModelReport[] {
  return reportes.map((reporte) => ({
    modelName: '',
    verdictLabel: null,
    veracityScore: null,
    coherenceScore: null,
    summary: null,
    plainVerdict: null,
    plainSummary: null,
    quotes: null,
    fallacies: null,
    contentNature: naturalezaDeReporte(reporte),
    externalEvidence: null,
  }));
}

// Cada reporte puede detectar un número distinto de falacias. Para no sumar la
// misma falacia tres veces, se toma el máximo observado en la fuente.
function contarFalacias(reportes: FilaReporte[]): number {
  let maximo = 0;
  for (const reporte of reportes) {
    const raw = reporte.report_json;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const falacias = (raw as Record<string, unknown>).fallacies;
    if (Array.isArray(falacias)) maximo = Math.max(maximo, falacias.length);
  }
  return maximo;
}

export async function cargarMetricasPolitico(
  supabase: SupabaseClient,
  politicianId: string
): Promise<MetricasPolitico> {
  const { data: fuentes, error } = await supabase
    .from('sources')
    .select('id, created_at, verdict_score, consensus_agreement, transcript_words')
    .eq('politician_id', politicianId)
    // N son fuentes ANALIZADAS: las que aún no se analizan no cuentan para el
    // mínimo de 3. Una fuente en revisión sí produjo análisis y cuenta.
    .in('status', ['verificada', 'requiere_revision'])
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[metricas] Error leyendo fuentes:', error);
    return calcularMetricas([]);
  }

  const filas = (fuentes ?? []) as FilaSource[];
  if (filas.length === 0) return calcularMetricas([]);

  const ids = filas.map((fila) => fila.id);
  const { data: reportes, error: reportesError } = await supabase
    .from('ai_reports')
    .select('source_id, report_json')
    .in('source_id', ids)
    .is('superseded_at', null);

  if (reportesError) {
    console.error('[metricas] Error leyendo reportes:', reportesError);
  }

  const porFuente = new Map<string, FilaReporte[]>();
  for (const reporte of (reportes ?? []) as FilaReporte[]) {
    const lista = porFuente.get(reporte.source_id) ?? [];
    lista.push(reporte);
    porFuente.set(reporte.source_id, lista);
  }

  const fuentesParaMetricas: FuenteParaMetricas[] = filas.map((fila) => {
    const reportesFuente = porFuente.get(fila.id) ?? [];
    return {
      contentNature: dominantContentNature(reportesParaNaturaleza(reportesFuente)),
      verdictScore: numero(fila.verdict_score),
      falacias: contarFalacias(reportesFuente),
      transcriptWords: numero(fila.transcript_words),
      consensusAgreement: numero(fila.consensus_agreement),
      fecha: fila.created_at,
    };
  });

  return calcularMetricas(fuentesParaMetricas);
}
