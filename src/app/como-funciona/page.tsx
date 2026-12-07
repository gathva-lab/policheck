import type { Metadata } from "next";
import Link from "next/link";
import { VERACITY_TAXONOMY, type VeracityTier } from "@/lib/veracity";

export const metadata: Metadata = {
  title: "Cómo funciona PoliCheck — Metodología",
  description:
    "Qué mide PoliCheck, qué no mide, cómo se combinan tres modelos de IA con la mediana y de dónde salen las cifras oficiales que cita.",
};

const COLOR_DOT: Record<VeracityTier["color"], string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-500",
  orange: "bg-orange-500",
  red: "bg-red-500",
  gray: "bg-gray-400",
};

const EJEMPLOS: Record<string, string> = {
  verdadero: "La cifra citada coincide con el dato oficial y se presenta en su contexto.",
  verdadero_pero: "El dato es correcto, aunque omite una condición que cambia su lectura.",
  discutible: "La afirmación mezcla un dato comprobable con una interpretación que no se puede confirmar.",
  apresurado: "La conclusión se adelanta a lo que la evidencia disponible permite sostener.",
  exagerado: "El dato existe, pero se amplifica por encima de lo que muestra la fuente.",
  enganoso: "Se usa un dato cierto de forma que induce a una idea equivocada.",
  insostenible: "La afirmación contradice la evidencia disponible.",
  inchequeable: "No hay datos verificables que permitan comprobar lo afirmado.",
  anejo: "El dato pudo ser cierto en su momento, pero la información disponible está desactualizada.",
};

export default function ComoFuncionaPage() {
  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto max-w-3xl px-4 py-12 md:py-16">
        <header className="mb-10">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
            Cómo funciona PoliCheck
          </h1>
          <p className="mt-3 text-muted-foreground">
            Esta página explica el método con el que se evalúa el discurso político:
            qué mide, qué no mide, cómo se combinan los modelos y qué límites tiene.
          </p>
        </header>

        <div className="space-y-12">
          <section>
            <h2 className="text-xl font-semibold md:text-2xl">Qué mide PoliCheck</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              PoliCheck mide la solidez de la justificación de lo que se afirma y si el
              contenido aporta datos verificables. El resultado describe el respaldo
              disponible para una afirmación, no la persona que la pronuncia.
            </p>
          </section>

          <section className="rounded-lg border border-amber-300 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/40">
            <h2 className="text-xl font-semibold text-amber-900 md:text-2xl dark:text-amber-200">
              Qué NO mide
            </h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-amber-900 dark:text-amber-100">
              <li>No determina si un político miente.</li>
              <li>
                No verifica contra la realidad, salvo las cifras del Banco Central que se
                usan para contrastar montos y fechas.
              </li>
              <li>No mide intención ni honestidad personal.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">Cómo se analiza</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Una misma transcripción se analiza con tres modelos de inteligencia
              artificial de familias distintas. El resultado final es la mediana de sus
              puntajes, no el promedio. Si los modelos no coinciden lo suficiente, el
              sistema no emite un veredicto.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">
              Cómo se calcula el perfil de un político
            </h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              El perfil reúne los análisis de un político en métricas comparables. Se
              calcula solo con datos que ya existen en las fuentes analizadas y en los
              reportes de los modelos; no usa fuentes externas ni clasifica temas.
            </p>
            <div className="mt-4 overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[32rem] border-collapse text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Métrica</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Fórmula</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Qué responde</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5 font-medium">Densidad verificable</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      (fuentes factual + mixtas) / total × 100
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      ¿Aporta datos o solo generaliza?
                    </td>
                  </tr>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5 font-medium">Índice de opinión</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      fuentes opinion / total × 100
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      ¿Cuánto de su discurso es opinión pura?
                    </td>
                  </tr>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5 font-medium">Veracidad mediana</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      mediana de verdict_score de las fuentes con veredicto
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      Calidad media de lo verificable.
                    </td>
                  </tr>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5 font-medium">
                      Falacias por 1 000 palabras
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      total de falacias / total de palabras × 1 000
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      Densidad de recursos retóricos.
                    </td>
                  </tr>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5 font-medium">Acuerdo medio</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      mediana de consensus_agreement
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      Cuán claros son los modelos sobre él.
                    </td>
                  </tr>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5 font-medium">Cobertura temporal</td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      fecha de la fuente más antigua y de la más reciente
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      Ventana que representan los datos.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-4 leading-relaxed text-muted-foreground">
              Toda métrica se muestra con su muestra (<code className="font-mono text-sm">N</code>
              ), es decir, el número de fuentes analizadas. Si una métrica no se puede
              calcular con datos reales, se omite: un <code className="font-mono text-sm">0</code>{' '}
              significaría «cero» y aquí se distingue de «no hay dato». Las falacias por
              1 000 palabras solo se calculan si la fuente tiene palabras de
              transcripción; si no hay duración ni palabras, la métrica no se inventa.
            </p>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Se exige un mínimo de <strong>3 fuentes analizadas</strong> para publicar
              cualquier agregado. Con menos, la ficha lo dice y no muestra cifras: dos
              casos sueltos no alcanzan para describir a una persona. Tampoco se comparan
              políticos entre sí ni se construyen rankings en esta etapa, porque las
              muestras son distintas.
            </p>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              La densidad verificable mide cuánto de su discurso contiene datos
              comprobables. Una densidad baja no significa que mienta: significa que habla
              de opinión.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">La escala 0–100</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              El puntaje se expresa de 0 a 100 y se agrupa en nueve niveles. Los rangos
              siguientes corresponden a los que usa el sistema.
            </p>
            <div className="mt-4 overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[28rem] border-collapse text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Nivel</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Rango</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Ejemplo</th>
                  </tr>
                </thead>
                <tbody>
                  {VERACITY_TAXONOMY.map((tier) => (
                    <tr key={tier.label} className="border-t border-border">
                      <td className="whitespace-nowrap px-4 py-2.5 font-medium">
                        <span className="flex items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${COLOR_DOT[tier.color]}`}
                            aria-hidden="true"
                          />
                          {tier.display}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-muted-foreground">
                        {tier.min}–{tier.max}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {EJEMPLOS[tier.label]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Los niveles «Inchequeable» y «Añejo» comparten el rango 0–4 porque son dos
              causas distintas de «no evaluable»: falta de evidencia en un caso e
              información desactualizada en el otro.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">Por qué la mediana y no el promedio</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              El promedio es sensible a un solo valor extremo. En un caso real, tres
              modelos puntuaron una misma transcripción con 2, 65 y 3.
            </p>
            <div className="mt-4 overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[20rem] border-collapse text-sm">
                <thead className="bg-muted/60 text-left">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Cálculo</th>
                    <th scope="col" className="px-4 py-2.5 font-semibold">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5">Promedio de 2, 65 y 3</td>
                    <td className="px-4 py-2.5 text-muted-foreground">23,3</td>
                  </tr>
                  <tr className="border-t border-border">
                    <td className="px-4 py-2.5">Mediana de 2, 65 y 3</td>
                    <td className="px-4 py-2.5 text-muted-foreground">3</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              El promedio se aleja hacia el valor alto y sugiere un respaldo que la
              mayoría no vio. La mediana refleja lo que decían dos de los tres modelos:
              no había datos verificables. Por eso el veredicto usa la mediana.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">Qué papel juega JEV</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              JEV es una capa externa de decisión. Actúa como filtro previo —si el
              contenido es verificable— y como verificación posterior —si el veredicto se
              sostiene—. Su única facultad sobre el resultado es agravarlo: puede bajar un
              veredicto, nunca mejorarlo. Si JEV falla, el análisis continúa.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">Fuentes oficiales</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Para dólar, UF, UTM e IPC, la referencia es el Banco Central de Chile. Cada
              cifra citada lleva su fuente, su fecha y su enlace. La responsabilidad del
              dato es de la fuente; la de citarlo bien es de PoliCheck.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">
              De dónde salen los datos de políticos y partidos
            </h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Los políticos que aparecen como senadores y los partidos que se muestran en{' '}
              <Link href="/partidos" className="text-primary underline-offset-4 hover:underline">
                /partidos
              </Link>{' '}
              provienen del padrón público de senadores vigentes del Senado de Chile:
              {' '}
              <a
                href="https://tramitacion.senado.cl/wspublico/senadores_vigentes.php"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                tramitacion.senado.cl/wspublico/senadores_vigentes.php
              </a>
              . La fuente se consulta al sincronizar el padrón; la fecha de cada
              actualización queda registrada en el campo{' '}
              <code className="font-mono text-sm">updated_at</code> de cada parlamentario
              (referencia de revisión: 28 de noviembre de 2026).
            </p>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">
              <li>
                Cada político muestra su partido tal como lo declara la fuente. La
                abreviatura del Senado se normaliza a su nombre oficial solo para
                mostrarla de forma consistente.
              </li>
              <li>
                PoliCheck no clasifica ideologías ni espectros políticos, y no asigna
                oficialismo u oposición. Esos juicios requieren una fuente y un criterio
                editorial que no forman parte de estos datos.
              </li>
              <li>
                Si la fuente no declara partido, se muestra «Independiente» o «Sin dato»
                según corresponda, sin inferirlo por el nombre ni por otras señales.
              </li>
              <li>
                Los análisis de discurso no dependen del partido: se evalúa el contenido
                de lo que se afirma, no la militancia de quien lo dice.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">
              De dónde salen las votaciones
            </h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Las votaciones nominales de diputados provienen de los datos abiertos de
              la Cámara de Diputados de Chile, en{' '}
              <a
                href="https://opendata.camara.cl/wscamaradiputados.asmx"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2"
              >
                opendata.camara.cl/wscamaradiputados.asmx
              </a>
              . Cada voto se asocia a una persona por el <strong>DIPID</strong> del
              padrón oficial de diputados, nunca por su nombre: el identificador es el
              dato auditable y evita atribuir un voto a quien no corresponde.
            </p>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">
              <li>
                La carga es <strong>boletín a boletín</strong>: se consulta cada proyecto
                por su número de boletín y luego se descargan sus votos nominales.
              </li>
              <li>
                Las fuentes para descubrir boletines de forma automática están
                bloqueadas, así que la lista se aporta manualmente o se descubre al
                navegar la web de la Cámara. La ficha funciona con pocas votaciones y lo
                indica cuando la muestra no alcanza para mostrar porcentajes.
              </li>
              <li>
                <strong>No se calcula disidencia ni alineación con el partido</strong>:
                la Cámara no publica la militancia de los diputados y, sin partido, no
                existe una mayoría de referencia real. Inventar ese dato sería peor que
                no mostrarlo.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">
              De dónde salen las votaciones
            </h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Las votaciones nominales provienen de los datos abiertos de la Cámara de
              Diputados de Chile, publicados por el servicio{' '}
              <code className="font-mono text-sm">wscamaradiputados.asmx</code>. Cada
              diputado se identifica con su <code className="font-mono text-sm">DIPID</code>{' '}
              del padrón oficial, el mismo identificador que usa la Cámara.
            </p>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">
              <li>
                Cada voto se enlaza con una persona por su{' '}
                <code className="font-mono text-sm">DIPID</code>, nunca por nombre. Así se
                evita confundir homónimos o atribuir un voto a quien no lo emitió.
              </li>
              <li>
                La carga es por boletín: solo se consulta una votación a la vez. Las
                fuentes para descubrir boletines de forma automática están bloqueadas por
                la propia Cámara, así que los boletines se incorporan de forma manual o
                acotada.
              </li>
              <li>
                No se calcula la disidencia con el partido. La Cámara no publica la
                militancia de los diputados y, sin un partido de referencia, cualquier
                porcentaje de alineación sería un dato inventado.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">Límites conocidos</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-muted-foreground">
              <li>La inteligencia artificial se equivoca.</li>
              <li>El consenso entre modelos no garantiza que una afirmación sea verdadera.</li>
              <li>La ausencia de contradicción no es prueba de veracidad.</li>
              <li>
                Los modelos pueden variar entre corridas. Por eso la temperatura del
                análisis es 0, para reducir esa variación.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold md:text-2xl">Cómo reportar un error</h2>
            <p className="mt-3 leading-relaxed text-muted-foreground">
              Si detectas un error en un análisis, en una cifra o en esta metodología,
              puedes escribirnos.
            </p>
            {/* TODO: reemplazar href="#" por el correo o formulario oficial de reportes cuando exista. */}
            <Link
              href="#"
              className="mt-3 inline-flex items-center rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
            >
              Reportar un error
            </Link>
          </section>

          <section className="border-t border-border pt-6">
            <Link href="/historial" className="text-sm text-primary underline-offset-4 hover:underline">
              Ver el historial de cambios de metodología
            </Link>
          </section>
        </div>
      </main>
    </div>
  );
}
