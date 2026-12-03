import type { ContentNature } from './consensus';

// Un perfil agregado necesita una muestra mínima para no convertir dos casos
// sueltos en una etiqueta sobre la persona.
export const MIN_FUENTES_PERFIL = 3;

// Datos mínimos que aporta cada fuente analizada. La naturaleza del contenido
// no está duplicada en `sources`: se deriva de `ai_reports.report_json` con
// `dominantContentNature`. Todo campo que falte debe llegar como `null`.
export interface FuenteParaMetricas {
  contentNature: ContentNature | null;
  verdictScore: number | null;
  falacias: number;
  transcriptWords: number | null;
  consensusAgreement: number | null;
  fecha: string | null;
}

export interface MetricasPolitico {
  nFuentes: number;
  densidadVerificable: number | null;
  indiceOpinion: number | null;
  veracidadMediana: number | null;
  falaciasPorMilPalabras: number | null;
  acuerdoMediano: number | null;
  primeraFuente: string | null;
  ultimaFuente: string | null;
  suficiente: boolean;
}

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100;
}

// Mediana simple: con cantidad par promedia los dos valores centrales. No usa
// 0 como relleno, porque 0 es un valor real y aquí distingue «sin dato».
function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(ordenados.length / 2);
  const valor =
    ordenados.length % 2 === 0
      ? (ordenados[medio - 1] + ordenados[medio]) / 2
      : ordenados[medio];
  return redondear(valor);
}

function fechasValidas(fuentes: FuenteParaMetricas[]): Array<{ original: string; tiempo: number }> {
  const fechas: Array<{ original: string; tiempo: number }> = [];
  for (const fuente of fuentes) {
    if (!fuente.fecha) continue;
    const tiempo = Date.parse(fuente.fecha);
    if (Number.isNaN(tiempo)) continue;
    fechas.push({ original: fuente.fecha, tiempo });
  }
  return fechas;
}

export function calcularMetricas(fuentes: FuenteParaMetricas[]): MetricasPolitico {
  const nFuentes = fuentes.length;
  const conNaturaleza = fuentes.filter((fuente) => fuente.contentNature !== null);

  // Sin ninguna naturaleza conocida no hay base para hablar de densidad ni de
  // opinión. Los casos sin naturaleza cuentan en el total para no premiar la
  // falta de dato como si fuera contenido verificable.
  const densidadVerificable =
    conNaturaleza.length === 0
      ? null
      : redondear(
          (conNaturaleza.filter(
            (fuente) =>
              fuente.contentNature === 'factual' || fuente.contentNature === 'mixto'
          ).length /
            nFuentes) *
            100
        );

  const indiceOpinion =
    conNaturaleza.length === 0
      ? null
      : redondear(
          (conNaturaleza.filter((fuente) => fuente.contentNature === 'opinion').length /
            nFuentes) *
            100
        );

  const veracidadMediana = mediana(
    fuentes
      .map((fuente) => fuente.verdictScore)
      .filter((valor): valor is number => valor !== null)
  );

  // Solo las fuentes con palabras de transcripción entran al cálculo; las que
  // no tienen duración ni palabras se omiten (no se inventa un denominador).
  const conPalabras = fuentes.filter(
    (fuente) => fuente.transcriptWords !== null && fuente.transcriptWords > 0
  );
  const palabrasTotales = conPalabras.reduce(
    (total, fuente) => total + (fuente.transcriptWords as number),
    0
  );
  const falaciasTotales = conPalabras.reduce(
    (total, fuente) => total + fuente.falacias,
    0
  );
  const falaciasPorMilPalabras =
    palabrasTotales > 0 ? redondear((falaciasTotales / palabrasTotales) * 1000) : null;

  const acuerdoMediano = mediana(
    fuentes
      .map((fuente) => fuente.consensusAgreement)
      .filter((valor): valor is number => valor !== null)
  );

  const fechas = fechasValidas(fuentes);
  let primeraFuente: string | null = null;
  let ultimaFuente: string | null = null;
  if (fechas.length > 0) {
    let primera = fechas[0];
    let ultima = fechas[0];
    for (const fecha of fechas) {
      if (fecha.tiempo < primera.tiempo) primera = fecha;
      if (fecha.tiempo > ultima.tiempo) ultima = fecha;
    }
    primeraFuente = primera.original;
    ultimaFuente = ultima.original;
  }

  return {
    nFuentes,
    densidadVerificable,
    indiceOpinion,
    veracidadMediana,
    falaciasPorMilPalabras,
    acuerdoMediano,
    primeraFuente,
    ultimaFuente,
    suficiente: nFuentes >= MIN_FUENTES_PERFIL,
  };
}
