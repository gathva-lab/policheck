import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { notFound } from "next/navigation";
import { PoliticianSourcesPanel } from "@/components/politicians/PoliticianSourcesPanel";
import { ID_ANCLA_ANADIR_FUENTE } from "@/components/politicians/source-index-anchor";
import type { FuenteListado } from "@/components/politicians/SourceIndex";
import { VotingRecord } from "@/components/politicians/VotingRecord";
import { cargarMetricasPolitico } from "@/lib/politician-metrics-data";
import {
  cargarVotosDePolitico,
  debeMostrarVotaciones,
  type VotoPolitico,
} from "@/lib/votaciones-data";
import { calcularMetricasVotaciones } from "@/lib/votaciones-metrics";
import { createClient } from "@/utils/supabase/server";
import { Button } from "@/components/ui/button";

export default async function PoliticianProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: politician, error } = await supabase
    .from("politicians")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !politician) {
    notFound();
  }

  // Los votos solo existen para diputados identificados por el DIPID de la
  // Cámara. La consulta se lanza junto con las fuentes para no encadenar
  // peticiones y se omite cuando la persona no es diputado.
  const votosPromise: Promise<VotoPolitico[]> = politician.dip_id
    ? cargarVotosDePolitico(supabase, politician.id)
    : Promise.resolve([]);

  // Los agregados se calculan en el servidor a partir de `sources` y de los
  // reportes vigentes de `ai_reports` (de donde sale `content_nature`).
  // El panel recibe las fuentes ya cargadas: el índice y la lista de análisis
  // comparten los mismos datos y no vuelven a consultarlos en el cliente.
  const [metricas, sourcesResult, votos] = await Promise.all([
    cargarMetricasPolitico(supabase, politician.id),
    supabase
      .from("sources")
      .select("*")
      .eq("politician_id", politician.id)
      .order("created_at", { ascending: false }),
    votosPromise,
  ]);

  const { data: sources, error: sourcesError } = sourcesResult;

  if (sourcesError) {
    console.error("[politicos] Error leyendo fuentes:", sourcesError);
  }

  const fuentes = (sources ?? []) as FuenteListado[];
  const mostrarVotaciones = debeMostrarVotaciones(politician.dip_id, votos);
  const metricasVotaciones = calcularMetricasVotaciones(votos);

  return (
    <div className="container mx-auto p-4 md:p-8">
      <Card>
        <CardHeader className="flex flex-col md:flex-row items-start gap-4">
          <PoliticianAvatar
            name={politician.full_name}
            imageUrl={politician.profile_image_url}
            size={96}
            className="border"
          />
          <div className="flex w-full flex-col sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <div className="flex flex-col">
              <CardTitle className="text-3xl">{politician.full_name}</CardTitle>
              <CardDescription className="text-lg">
                {politician.position} - {politician.political_party?.trim() || "Sin partido"}
              </CardDescription>
              {politician.image_source === "wikidata" && politician.image_credit_url ? (
                <a
                  href={politician.image_credit_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  Imagen: Wikimedia Commons
                </a>
              ) : null}
            </div>
            <Button asChild variant="secondary" size="sm" className="mt-3 self-start lg:hidden">
              <a href={`#${ID_ANCLA_ANADIR_FUENTE}`}>+ Añadir fuente</a>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <h3 className="text-xl font-semibold mb-2">Biografía</h3>
          <p className="text-muted-foreground">{politician.bio}</p>
        </CardContent>
      </Card>

      <PoliticianSourcesPanel
        politicianId={politician.id}
        sources={fuentes}
        metricas={metricas}
        isAuthenticated={Boolean(user)}
      />

      {mostrarVotaciones ? (
        <VotingRecord votos={votos} metricas={metricasVotaciones} />
      ) : null}
    </div>
  );
}