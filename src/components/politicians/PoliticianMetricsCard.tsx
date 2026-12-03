'use client';

import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { MIN_FUENTES_PERFIL, type MetricasPolitico } from '@/lib/politician-metrics';

export interface PoliticianMetricsCardProps {
  metricas: MetricasPolitico;
}

const NOTA_DENSIDAD =
  'La densidad verificable mide cuánto de su discurso contiene datos comprobables. Una densidad baja no significa que mienta: significa que habla de opinión.';

function formatearNumero(valor: number): string {
  return Number.isInteger(valor) ? String(valor) : valor.toFixed(1).replace('.', ',');
}

function formatearPorcentaje(valor: number): string {
  return `${formatearNumero(valor)}%`;
}

function formatearFecha(fecha: string | null): string | null {
  if (!fecha) return null;
  const [anio, mes, dia] = fecha.slice(0, 10).split('-').map(Number);
  if (!anio || !mes || !dia) return fecha;
  return new Intl.DateTimeFormat('es-CL', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(anio, mes - 1, dia)));
}

function EtiquetaMuestra({ n }: { n: number }) {
  return (
    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
      N = {n}
    </span>
  );
}

export function PoliticianMetricsCard({ metricas }: PoliticianMetricsCardProps) {
  if (!metricas.suficiente) {
    return (
      <Card data-testid="metricas-insuficientes" className="mt-8">
        <CardHeader>
          <CardTitle>Perfil del político</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-muted-foreground">
            Aún no hay fuentes suficientes para un perfil ({metricas.nFuentes} de{' '}
            {MIN_FUENTES_PERFIL}).
          </p>
          <p className="text-sm text-muted-foreground">
            Con al menos {MIN_FUENTES_PERFIL} fuentes analizadas se pueden mostrar
            métricas agregadas con su muestra.
          </p>
        </CardContent>
      </Card>
    );
  }

  const primera = formatearFecha(metricas.primeraFuente);
  const ultima = formatearFecha(metricas.ultimaFuente);

  return (
    <Card data-testid="metricas-perfil" className="mt-8">
      <CardHeader>
        <CardTitle>Perfil del político</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          {metricas.densidadVerificable !== null && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Densidad verificable
                </span>
                <EtiquetaMuestra n={metricas.nFuentes} />
              </div>
              <p className="text-2xl font-black">
                {formatearPorcentaje(metricas.densidadVerificable)}
              </p>
              <Progress
                value={metricas.densidadVerificable}
                className="h-3 bg-slate-100 dark:bg-slate-800"
                indicatorClassName="bg-emerald-500"
              />
              <p className="text-xs text-muted-foreground">
                Parte de su discurso que aporta datos comprobables o mezcla datos con
                opinión.
              </p>
            </div>
          )}

          {metricas.indiceOpinion !== null && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Índice de opinión
                </span>
                <EtiquetaMuestra n={metricas.nFuentes} />
              </div>
              <p className="text-2xl font-black">
                {formatearPorcentaje(metricas.indiceOpinion)}
              </p>
              <Progress
                value={metricas.indiceOpinion}
                className="h-3 bg-slate-100 dark:bg-slate-800"
                indicatorClassName="bg-amber-500"
              />
              <p className="text-xs text-muted-foreground">
                Parte de su discurso que es opinión pura, sin afirmaciones
                verificables.
              </p>
            </div>
          )}

          {metricas.veracidadMediana !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Veracidad mediana
                </span>
                <EtiquetaMuestra n={metricas.nFuentes} />
              </div>
              <p className="text-2xl font-black">
                {formatearPorcentaje(metricas.veracidadMediana)}
              </p>
              <p className="text-xs text-muted-foreground">
                Calidad media de las afirmaciones que sí se pudieron verificar.
              </p>
            </div>
          )}

          {metricas.falaciasPorMilPalabras !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  Falacias por 1 000 palabras
                </span>
                <EtiquetaMuestra n={metricas.nFuentes} />
              </div>
              <p className="text-2xl font-black">
                {formatearNumero(metricas.falaciasPorMilPalabras)}
              </p>
              <p className="text-xs text-muted-foreground">
                Densidad de recursos retóricos detectados en el contenido analizado.
              </p>
            </div>
          )}
        </div>

        <div className="space-y-1 border-t pt-4">
          <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Cobertura temporal
          </span>
          <p className="text-sm text-muted-foreground">
            {primera && ultima
              ? `de ${primera} a ${ultima} · ${metricas.nFuentes} fuentes`
              : `${metricas.nFuentes} fuentes`}
          </p>
        </div>

        <p className="text-xs italic leading-relaxed text-muted-foreground">
          {NOTA_DENSIDAD}
        </p>
      </CardContent>
      <CardFooter className="text-xs text-muted-foreground">
        Las métricas no comparan políticos entre sí ni califican a la persona.
      </CardFooter>
    </Card>
  );
}
