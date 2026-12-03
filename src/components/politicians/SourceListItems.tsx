'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { displayLabel, colorFromLabel } from '@/lib/veracity';
import { cn } from '@/lib/utils';
import { AnalysisResults } from './AnalysisResults';
import {
  BADGE_CLASS,
  VISIBLES_POR_DEFECTO,
  idDestinoFuente,
  type FuenteListado,
} from './SourceIndex';

export type { FuenteListado } from './SourceIndex';

interface SourceListItemsProps {
  politicianId: string;
  sources: FuenteListado[];
  expandido: boolean;
  onToggleExpand: () => void;
  selectedId: string | null;
  resaltadoId: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  no_verificada: 'Sin analizar',
  procesando: 'Analizando…',
  verificada: 'Verificada',
  requiere_revision: 'En revisión',
};

const SOURCE_TYPE_LABEL: Record<string, string> = {
  articulo_noticia: 'Artículo',
  video_youtube: 'Video de YouTube',
};

export function SourceListItems({
  politicianId,
  sources,
  expandido,
  onToggleExpand,
  selectedId,
  resaltadoId,
}: SourceListItemsProps) {
  const visibles = expandido ? sources : sources.slice(0, VISIBLES_POR_DEFECTO);

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle>Fuentes de Información</CardTitle>
      </CardHeader>
      <CardContent>
        {sources.length === 0 ? (
          <p>No hay fuentes para este político todavía.</p>
        ) : (
          <>
            <ul className="space-y-6">
              {visibles.map((source) => (
                <li
                  key={source.id}
                  id={idDestinoFuente(source.id)}
                  className={cn(
                    'scroll-mt-24 rounded-lg border p-4 shadow-sm transition-colors',
                    selectedId === source.id && 'border-primary',
                    resaltadoId === source.id && 'bg-primary/5 ring-2 ring-primary'
                  )}
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-500 font-medium hover:underline"
                      >
                        {source.title || source.url}
                      </a>
                      <p className="text-xs text-muted-foreground mt-1">
                        {SOURCE_TYPE_LABEL[source.source_type ?? ''] ?? 'Fuente'}
                        {source.created_at
                          ? ` · ${new Date(source.created_at).toLocaleDateString('es-CL', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                              timeZone: 'UTC',
                            })}`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                      <span className="text-xs font-semibold px-2 py-1 bg-slate-100 rounded-full">
                        {STATUS_LABEL[source.status ?? ''] ?? 'Sin analizar'}
                      </span>
                      {source.verdict && (
                        <span
                          className={`text-xs font-semibold px-2 py-1 rounded-full ${BADGE_CLASS[colorFromLabel(source.verdict) ?? 'gray']}`}
                        >
                          {displayLabel(source.verdict) ?? source.verdict}
                          {typeof source.verdict_score === 'number'
                            ? ` · ${source.verdict_score}%`
                            : ''}
                        </span>
                      )}
                      {source.verdict &&
                        source.requires_review &&
                        source.status !== 'requiere_revision' && (
                          <span className="text-xs font-semibold px-2 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                            En revisión
                          </span>
                        )}
                    </div>
                  </div>

                  {/* Visualizador de Reportes IA en tiempo real */}
                  <AnalysisResults
                    sourceId={source.id}
                    politicianId={politicianId}
                    sourceUrl={source.url}
                  />
                </li>
              ))}
            </ul>
            {sources.length > VISIBLES_POR_DEFECTO && (
              <div className="mt-6 text-center">
                <Button type="button" variant="outline" onClick={onToggleExpand}>
                  {expandido ? 'Ver menos' : `Ver los ${sources.length} análisis`}
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
