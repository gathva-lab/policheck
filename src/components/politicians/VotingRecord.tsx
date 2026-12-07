'use client';

import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { VotoPolitico } from '@/lib/votaciones-data';
import {
  MIN_VOTACIONES_PERFIL,
  normalizarOpcion,
  type MetricasVotaciones,
  type OpcionVoto,
} from '@/lib/votaciones-metrics';

type FiltroVoto = 'Todos' | 'Afirmativo' | 'Negativo' | 'Abstención';

const FILTROS: FiltroVoto[] = ['Todos', 'Afirmativo', 'Negativo', 'Abstención'];

// El color acompaña al texto, nunca lo reemplaza: el badge siempre dice el
// sentido del voto para que la información no dependa de distinguir colores.
const ESTILO_VOTO: Record<OpcionVoto, string> = {
  Afirmativo:
    'border-green-200 bg-green-100 text-green-800 dark:border-green-900 dark:bg-green-950/50 dark:text-green-300',
  Negativo:
    'border-red-200 bg-red-100 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300',
  Abstención:
    'border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300',
  'No Vota': 'border-border bg-muted text-muted-foreground',
  Otro: 'border-border bg-muted text-muted-foreground',
};

export interface VotingRecordProps {
  votos: VotoPolitico[];
  metricas: MetricasVotaciones;
}

function formatearNumero(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(1).replace('.', ',');
}

function formatearPorcentaje(valor: number): string {
  return `${formatearNumero(valor)}%`;
}

function formatearFecha(fecha: string | null): string | null {
  if (!fecha) return null;
  const [anio, mes, dia] = fecha.slice(0, 10).split('-');
  if (!anio || !mes || !dia) return fecha;
  return `${dia}-${mes}-${anio}`;
}

function plural(cantidad: number, singular: string, pluralTexto: string): string {
  return cantidad === 1 ? singular : pluralTexto;
}

function contextoVotacion(voto: VotoPolitico): string {
  const partes: string[] = [];
  if (voto.totalAfirmativos !== null) {
    partes.push(`${voto.totalAfirmativos} a favor`);
  }
  if (voto.totalNegativos !== null) {
    partes.push(`${voto.totalNegativos} en contra`);
  }
  if (voto.totalAbstenciones !== null) {
    partes.push(
      `${voto.totalAbstenciones} ${plural(
        voto.totalAbstenciones,
        'abstención',
        'abstenciones'
      )}`
    );
  }
  return partes.length > 0 ? partes.join(' · ') : 'Sin desglose de totales';
}

function contadorVotaciones(total: number): string {
  return `${total} ${plural(total, 'votación', 'votaciones')}`;
}

function ItemVoto({ voto }: { voto: VotoPolitico }) {
  const opcion = normalizarOpcion(voto.opcion);
  const fecha = formatearFecha(voto.fecha);
  const referencia = [voto.articulo, voto.tramite].filter(Boolean).join(' · ');

  return (
    <li className="border-t border-border py-4 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="font-medium">{fecha ?? 'Sin fecha'}</span>
            <span className="text-muted-foreground">
              Boletín {voto.boletin ?? 'sin dato'}
            </span>
          </div>
          <p className="truncate text-sm text-muted-foreground" title={referencia || undefined}>
            {referencia || 'Sin artículo ni trámite registrado'}
          </p>
          <p className="text-xs text-muted-foreground">{contextoVotacion(voto)}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Badge className={ESTILO_VOTO[opcion]} aria-label={`Voto: ${opcion}`}>
            {opcion === 'Otro' ? voto.opcion : opcion}
          </Badge>
          {voto.resultado ? (
            <Badge variant="outline" className="text-muted-foreground">
              {voto.resultado}
            </Badge>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function EstadoVacio() {
  return (
    <CardContent className="space-y-2">
      <p className="text-muted-foreground">
        Este político no tiene votaciones registradas todavía.
      </p>
      <p className="text-sm text-muted-foreground">
        Las votaciones se cargan por boletín desde los datos abiertos de la Cámara.
      </p>
    </CardContent>
  );
}

export function VotingRecord({ votos, metricas }: VotingRecordProps) {
  const [filtro, setFiltro] = useState<FiltroVoto>('Todos');

  const visibles = useMemo(() => {
    if (filtro === 'Todos') return votos;
    return votos.filter((voto) => normalizarOpcion(voto.opcion) === filtro);
  }, [filtro, votos]);

  return (
    <Card data-testid="voting-record" className="mt-8">
      <CardHeader>
        <CardTitle>
          Cómo vota{' '}
          <span className="text-base font-normal text-muted-foreground">
            ({contadorVotaciones(metricas.totalVotaciones)})
          </span>
        </CardTitle>
        <CardDescription>
          Votos nominales registrados en la Cámara de Diputados, del más reciente al
          más antiguo.
        </CardDescription>
      </CardHeader>

      {metricas.totalVotaciones === 0 ? (
        <EstadoVacio />
      ) : (
        <CardContent className="space-y-6">
          {metricas.suficiente ? (
            <div className="space-y-4 rounded-lg border border-border bg-muted/30 p-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Participación
                  </span>
                  <span className="text-2xl font-black">
                    {metricas.participacion === null
                      ? 'Sin dato'
                      : formatearPorcentaje(metricas.participacion)}
                  </span>
                </div>
                <Progress
                  value={metricas.participacion ?? 0}
                  className="h-3 bg-slate-100 dark:bg-slate-800"
                  indicatorClassName="bg-emerald-500"
                />
                <p className="text-xs text-muted-foreground">
                  Porcentaje de votaciones en las que emitió un voto distinto de «No
                  Vota».
                </p>
              </div>
              <p className="text-sm text-muted-foreground">
                Afirmativo {metricas.afirmativos} · Negativo {metricas.negativos} ·
                Abstención {metricas.abstenciones} · No vota {metricas.noVota}
              </p>
            </div>
          ) : (
            <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
              Con al menos {MIN_VOTACIONES_PERFIL} votaciones registradas se pueden mostrar
              estadísticas ({metricas.totalVotaciones} de {MIN_VOTACIONES_PERFIL}).
            </p>
          )}

          {metricas.suficiente ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo de voto">
              {FILTROS.map((opcion) => (
                <button
                  key={opcion}
                  type="button"
                  aria-pressed={filtro === opcion}
                  onClick={() => setFiltro(opcion)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    filtro === opcion
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-background text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {opcion}
                </button>
              ))}
            </div>
          ) : null}

          {visibles.length > 0 ? (
            <ul className="space-y-0">
              {visibles.map((voto) => (
                <ItemVoto key={voto.votacionId} voto={voto} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No hay votaciones con ese tipo de voto en la muestra.
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
