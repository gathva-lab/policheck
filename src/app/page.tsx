import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { PoliticianSearch } from "@/components/politicians/PoliticianSearch";
import { PoliticianPagination } from "@/components/politicians/PoliticianPagination";
import {
  POLITICOS_POR_PAGINA,
  calcularPagina,
  leerPagina,
} from "@/lib/home-pagination";
import { Users2, ShieldCheck } from "lucide-react";

export const dynamic = "force-dynamic";

interface PoliticianRow {
  id: string;
  full_name: string;
  // La base permite NULL: no todo político tiene partido publicado por la fuente.
  political_party: string | null;
  position: string;
  profile_image_url: string | null;
  veracity_score?: number | null;
}

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const COLUMNAS_POLITICO = "id, full_name, political_party, position, profile_image_url";

export default async function Home({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const paginaSolicitada = leerPagina(params.pagina);

  // Se traen solo las 24 filas de la página: renderizar las 203 tarjetas agota
  // los 10 ms de CPU por petición de Cloudflare Workers Free (error 1102).
  const consultarPagina = (desde: number, hasta: number) =>
    supabase
      .from("politicians")
      .select(COLUMNAS_POLITICO, { count: "exact" })
      .order("full_name", { ascending: true })
      .range(desde, hasta);

  let desde = (paginaSolicitada - 1) * POLITICOS_POR_PAGINA;
  let hasta = desde + POLITICOS_POR_PAGINA - 1;
  let respuesta = await consultarPagina(desde, hasta);

  const totalCount = respuesta.count ?? 0;
  const paginaCalculada = calcularPagina(paginaSolicitada, totalCount);
  const { pagina, totalPaginas } = paginaCalculada;

  // Si se pidió una página fuera de rango, se repite la consulta ya ajustada.
  if (
    !respuesta.error &&
    (paginaCalculada.desde !== desde || paginaCalculada.hasta !== hasta)
  ) {
    desde = paginaCalculada.desde;
    hasta = paginaCalculada.hasta;
    respuesta = await consultarPagina(desde, hasta);
  }

  const { data: politicians, error } = respuesta;
  // Cinturón de seguridad: aunque la consulta fallara, la home nunca recibe más
  // de una página de tarjetas.
  const visibles = (politicians ?? []).slice(0, POLITICOS_POR_PAGINA);

  // El score agregado se consulta solo para los políticos de la página actual.
  const idsPagina = visibles.map((politician) => politician.id);
  let sourceScores: Array<{ politician_id: string; verdict_score: number | null }> = [];
  if (idsPagina.length > 0) {
    const { data } = await supabase
      .from("sources")
      .select("politician_id, verdict_score")
      .in("politician_id", idsPagina)
      .eq("requires_review", false)
      .not("verdict_score", "is", null);
    sourceScores = data ?? [];
  }

  // Score agregado del político: promedio de verdict_score de sus fuentes verificadas (0-100)
  const scoresByPolitician = new Map<string, number[]>();
  for (const row of sourceScores) {
    const list = scoresByPolitician.get(row.politician_id) ?? [];
    list.push(Number(row.verdict_score));
    scoresByPolitician.set(row.politician_id, list);
  }

  const withScores: PoliticianRow[] = visibles.map((p) => {
    const scores = scoresByPolitician.get(p.id);
    const average =
      scores && scores.length > 0 ? Math.round(scores.reduce((acc, s) => acc + s, 0) / scores.length) : null;
    return { ...p, veracity_score: average };
  });

  return (
    <div className="min-h-screen bg-background">
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-border/50 bg-gradient-to-b from-muted/40 to-background">
        <div className="container mx-auto px-4 py-16 md:py-24 text-center">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary border border-primary/30 bg-primary/5 px-3 py-1.5 rounded-full mb-6">
            <ShieldCheck className="h-3.5 w-3.5" />
            Transparencia Política con IA — Chile 2025
          </div>

          {/* Título */}
          <h1 className="text-4xl md:text-6xl lg:text-7xl font-extrabold tracking-tight mb-4">
            <span className="bg-gradient-to-br from-foreground to-foreground/60 bg-clip-text text-transparent">
              Poli
            </span>
            <span className="bg-gradient-to-br from-primary to-primary/60 bg-clip-text text-transparent">
              Check
            </span>
          </h1>

          {/* Descripción */}
          <p className="max-w-2xl mx-auto text-lg md:text-xl text-muted-foreground mb-8 leading-relaxed">
            La comunidad aporta fuentes. La IA las analiza. Juntos construimos
            un registro transparente del discurso político en Chile.
          </p>

          {/* Stats */}
          <div className="flex items-center justify-center gap-6 text-sm text-muted-foreground">
            <div className="flex items-center gap-1.5">
              <Users2 className="h-4 w-4 text-primary" />
              <span>
                <strong className="text-foreground">{totalCount}</strong> políticos registrados
              </span>
            </div>
            <div className="w-px h-4 bg-border" />
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span>Análisis con <strong className="text-foreground">4 modelos de IA</strong></span>
            </div>
          </div>

          <p className="mt-5 text-xs text-muted-foreground">
            <Link href="/como-funciona" className="underline-offset-4 hover:text-foreground hover:underline">
              Cómo medimos
            </Link>
            <span className="mx-2">·</span>
            <Link href="/partidos" className="underline-offset-4 hover:text-foreground hover:underline">
              Ver partidos y senadores del padrón
            </Link>
          </p>
        </div>

        {/* Gradient decorativo */}
        <div className="absolute inset-0 -z-10 overflow-hidden pointer-events-none">
          <div className="absolute -top-40 left-1/2 -translate-x-1/2 h-[500px] w-[900px] opacity-20 blur-3xl rounded-full bg-gradient-to-r from-primary via-violet-500 to-primary" />
        </div>
      </section>

      {/* Contenido Principal */}
      <main className="container mx-auto px-4 py-12">
        {error && (
          <div className="text-center py-20 text-muted-foreground">
            <p className="text-lg">No se pudieron cargar los políticos.</p>
            <p className="text-sm mt-1">{error.message}</p>
          </div>
        )}

        {!error && (
          <>
            <PoliticianSearch politicians={withScores} />
            <PoliticianPagination pagina={pagina} totalPaginas={totalPaginas} />
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-border/50 mt-20 py-8 text-center text-sm text-muted-foreground">
        <p>
          PoliCheck es un proyecto de código abierto para la transparencia política en Chile.
        </p>
        <p className="mt-1 text-xs opacity-60">
          Los análisis de IA son información referencial. Siempre consulta las fuentes originales.
        </p>
        <p className="mt-3 text-xs">
          <Link href="/como-funciona" className="underline-offset-4 hover:text-foreground hover:underline">
            Cómo medimos
          </Link>
        </p>
      </footer>
    </div>
  );
}
