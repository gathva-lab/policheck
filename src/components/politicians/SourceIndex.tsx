'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AddSourceForm } from './AddSourceForm';
import { ID_ANCLA_ANADIR_FUENTE } from './source-index-anchor';
import { cn } from '@/lib/utils';
import {
  colorFromLabel,
  displayLabel,
  tierFromLabel,
  type VeracityColor,
} from '@/lib/veracity';

export interface FuenteListado {
  id: string;
  url: string;
  title: string | null;
  source_type: string | null;
  status: string | null;
  verdict: string | null;
  verdict_score: number | null;
  requires_review: boolean | null;
  nature_override: boolean | null;
  transcript_words: number | null;
  created_at: string | null;
}

export type FiltroVeredicto = 'todos' | 'verificables' | 'opinion' | 'sin_veredicto';
export type FiltroTipo = 'todos' | 'video' | 'articulo';

// La ficha nace con los 3 análisis más recientes para no convertirse en un muro
// de texto; el índice y la lista comparten este umbral.
export const VISIBLES_POR_DEFECTO = 3;

export const BADGE_CLASS: Record<VeracityColor, string> = {
  green: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  yellow: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  orange: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-300',
  red: 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300',
  gray: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

const ETIQUETA_TIPO: Record<'video' | 'articulo' | 'otro', string> = {
  video: 'YouTube',
  articulo: 'Artículo',
  otro: 'Fuente',
};

export function idDestinoFuente(sourceId: string): string {
  return `source-${sourceId}`;
}

export function tipoFuente(fuente: FuenteListado): 'video' | 'articulo' | 'otro' {
  if (fuente.source_type === 'video_youtube') return 'video';
  if (fuente.source_type === 'articulo_noticia') return 'articulo';
  return 'otro';
}

// La opinión se marca en la fuente cuando la mayoría de los modelos clasificó
// el contenido como opinión. Sin esa marca, un veredicto implica contenido
// verificable y la ausencia de veredicto deja la fuente pendiente.
export function categoriaVeredicto(
  fuente: FuenteListado
): Exclude<FiltroVeredicto, 'todos'> {
  if (fuente.nature_override) return 'opinion';
  if (fuente.verdict) return 'verificables';
  return 'sin_veredicto';
}

export function filtrarFuentes(
  fuentes: FuenteListado[],
  filtroVeredicto: FiltroVeredicto,
  filtroTipo: FiltroTipo
): FuenteListado[] {
  return fuentes.filter((fuente) => {
    if (filtroVeredicto !== 'todos' && categoriaVeredicto(fuente) !== filtroVeredicto) {
      return false;
    }
    if (filtroTipo !== 'todos' && tipoFuente(fuente) !== filtroTipo) {
      return false;
    }
    return true;
  });
}

export function formatearMesAnio(fecha: string | null): string | null {
  if (!fecha) return null;
  const coincidencia = /^(\d{4})-(\d{2})/.exec(fecha);
  if (!coincidencia) return null;
  return `${coincidencia[2]}-${coincidencia[1]}`;
}

export function medioDesdeUrl(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host === 'youtube.com' || host === 'youtu.be' || host.endsWith('.youtube.com')) {
      return 'YouTube';
    }
    return host || null;
  } catch {
    return null;
  }
}

export function textoPalabras(palabras: number | null): string | null {
  if (palabras === null || !Number.isFinite(palabras) || palabras <= 0) return null;
  return `${palabras} palabras`;
}

function BadgeVeredicto({ fuente }: { fuente: FuenteListado }) {
  const color = colorFromLabel(fuente.verdict) ?? 'gray';
  const texto = displayLabel(fuente.verdict) ?? fuente.verdict ?? 'Sin veredicto';
  const emoji = tierFromLabel(fuente.verdict)?.emoji;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
        BADGE_CLASS[color]
      )}
    >
      {emoji ? <span aria-hidden="true">{emoji}</span> : null}
      {texto}
    </span>
  );
}

interface SourceIndexProps {
  politicianId: string;
  sources: FuenteListado[];
  selectedId: string | null;
  onSelect: (sourceId: string) => void;
  isAuthenticated: boolean;
  zonaAnadirAbierta: boolean;
  onToggleAnadir: () => void;
  onSourceAdded: (sourceId: string | null) => void;
  className?: string;
}

export function SourceIndex({
  politicianId,
  sources,
  selectedId,
  onSelect,
  isAuthenticated,
  zonaAnadirAbierta,
  onToggleAnadir,
  onSourceAdded,
  className,
}: SourceIndexProps) {
  const [filtroVeredicto, setFiltroVeredicto] = useState<FiltroVeredicto>('todos');
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>('todos');
  const [abiertoMovil, setAbiertoMovil] = useState(false);

  const visibles = filtrarFuentes(sources, filtroVeredicto, filtroTipo);
  const total = sources.length;

  return (
    <Card
      id={ID_ANCLA_ANADIR_FUENTE}
      className={cn('scroll-mt-24 overflow-hidden', className)}
      data-testid="source-index"
    >
      <CardHeader className="border-b pb-4">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-sm font-bold uppercase tracking-widest">
            FUENTES ({total})
          </CardTitle>
          <div className="flex flex-col items-end gap-1">
            <Button
              type="button"
              size="sm"
              onClick={onToggleAnadir}
              aria-expanded={zonaAnadirAbierta}
              aria-controls="zona-anadir-fuente-panel"
              data-testid="boton-anadir-fuente"
            >
              + Añadir fuente
            </Button>
            {total > 0 ? (
              <button
                type="button"
                onClick={() => setAbiertoMovil((abierto) => !abierto)}
                aria-expanded={abiertoMovil}
                aria-controls="source-index-contenido"
                className="rounded-md px-1 py-1 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 lg:hidden"
              >
                {abiertoMovil ? 'Ocultar fuentes' : `Ver las ${total} fuentes revisadas`}
              </button>
            ) : null}
          </div>
        </div>
      </CardHeader>
      {zonaAnadirAbierta ? (
        <div
          id="zona-anadir-fuente-panel"
          className="border-b bg-muted/30 px-6 py-4"
        >
          {isAuthenticated ? (
            <AddSourceForm
              politicianId={politicianId}
              onSuccess={onSourceAdded}
              onCancel={onToggleAnadir}
            />
          ) : (
            <div className="space-y-3" role="alert" data-testid="aviso-sesion">
              <p className="text-sm text-muted-foreground">
                Necesitas iniciar sesión para añadir una fuente.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link href="/login">Iniciar sesión</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href="/registro">Crear cuenta</Link>
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}
      <div
        id="source-index-contenido"
        className={cn(total > 0 && !abiertoMovil && 'hidden lg:block')}
      >
        <CardContent className="space-y-4 pt-4">
          {total === 0 ? (
            <div className="space-y-3" data-testid="estado-vacio-fuentes">
              <p className="text-sm text-muted-foreground">
                Este político aún no tiene fuentes analizadas. Añade un video o un artículo
                para que Policheck lo evalúe.
              </p>
              <Button type="button" size="sm" onClick={onToggleAnadir}>
                + Añadir fuente
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                  Veredicto
                  <select
                    value={filtroVeredicto}
                    onChange={(evento) =>
                      setFiltroVeredicto(evento.target.value as FiltroVeredicto)
                    }
                    className="h-8 rounded-md border bg-background px-2 text-xs font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <option value="todos">Todos</option>
                    <option value="verificables">Verificables</option>
                    <option value="opinion">Opinión</option>
                    <option value="sin_veredicto">Sin veredicto</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                  Tipo
                  <select
                    value={filtroTipo}
                    onChange={(evento) =>
                      setFiltroTipo(evento.target.value as FiltroTipo)
                    }
                    className="h-8 rounded-md border bg-background px-2 text-xs font-normal text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  >
                    <option value="todos">Todos</option>
                    <option value="video">Video</option>
                    <option value="articulo">Artículo</option>
                  </select>
                </label>
              </div>

              {visibles.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No hay fuentes con estos filtros.
                </p>
              ) : (
                <ul
                  aria-label="Fuentes revisadas"
                  className="max-h-[60vh] space-y-2 overflow-y-auto pr-1"
                >
                  {visibles.map((fuente) => {
                    const seleccionada = fuente.id === selectedId;
                    const tipo = tipoFuente(fuente);
                    const medio = medioDesdeUrl(fuente.url);
                    const meta = [
                      medio,
                      ETIQUETA_TIPO[tipo],
                      textoPalabras(fuente.transcript_words),
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <li key={fuente.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(fuente.id)}
                          aria-current={seleccionada ? 'true' : undefined}
                          className={cn(
                            'w-full rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                            seleccionada
                              ? 'border-primary bg-primary/5'
                              : 'border-border hover:border-primary/40 hover:bg-accent/40'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-semibold text-muted-foreground">
                              {formatearMesAnio(fuente.created_at) ?? 'Sin fecha'}
                            </span>
                            <BadgeVeredicto fuente={fuente} />
                          </div>
                          <p className="mt-1 line-clamp-2 text-sm font-medium">
                            {fuente.title || fuente.url}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">{meta}</p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </CardContent>
      </div>
    </Card>
  );
}
