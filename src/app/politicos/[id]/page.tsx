import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { notFound } from "next/navigation";
import { AddSourceForm } from "@/components/politicians/AddSourceForm";
import { PoliticianSourcesPanel } from "@/components/politicians/PoliticianSourcesPanel";
import type { FuenteListado } from "@/components/politicians/SourceIndex";
import { cargarMetricasPolitico } from "@/lib/politician-metrics-data";
import { createClient } from "@/utils/supabase/server";
import Link from "next/link";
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

  // Los agregados se calculan en el servidor a partir de `sources` y de los
  // reportes vigentes de `ai_reports` (de donde sale `content_nature`).
  const metricas = await cargarMetricasPolitico(supabase, politician.id);

  // El panel recibe las fuentes ya cargadas: el índice y la lista de análisis
  // comparten los mismos datos y no vuelven a consultarlos en el cliente.
  const { data: sources, error: sourcesError } = await supabase
    .from("sources")
    .select("*")
    .eq("politician_id", politician.id)
    .order("created_at", { ascending: false });

  if (sourcesError) {
    console.error("[politicos] Error leyendo fuentes:", sourcesError);
  }

  const fuentes = (sources ?? []) as FuenteListado[];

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
          <div className="flex flex-col">
            <CardTitle className="text-3xl">{politician.full_name}</CardTitle>
            <CardDescription className="text-lg">
              {politician.position} - {politician.political_party}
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
      />

      <div className="mt-8 border rounded-xl p-6 bg-card/50">
        <h3 className="text-xl font-semibold mb-4">Aportar información</h3>
        {user ? (
          <AddSourceForm politicianId={politician.id} />
        ) : (
          <div className="flex flex-col items-center justify-center p-6 text-center space-y-4">
            <p className="text-muted-foreground">
              Para añadir o verificar fuentes de información, necesitas iniciar sesión en PoliCheck.
            </p>
            <Button asChild variant="default">
              <Link href="/login">Iniciar sesión</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}