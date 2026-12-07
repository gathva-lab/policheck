"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PoliticianCard } from "@/components/politicians/PoliticianCard";
import { filtrarPoliticos, normalizarBusqueda } from "@/lib/search";

export interface PoliticianListItem {
  id: string;
  full_name: string;
  political_party: string | null;
  position: string;
  profile_image_url: string | null;
  veracity_score?: number | null;
}

// Agrupa por partido. Los partidos nulos se muestran aparte como "Sin partido".
function agruparPorPartido(politicos: PoliticianListItem[]) {
  return politicos.reduce<Record<string, PoliticianListItem[]>>((acc, p) => {
    const partido = p.political_party?.trim();
    if (!partido) return acc;
    if (!acc[partido]) acc[partido] = [];
    acc[partido].push(p);
    return acc;
  }, {});
}

interface PoliticianSearchViewProps {
  politicians: PoliticianListItem[];
  query: string;
  onQueryChange: (value: string) => void;
}

// Vista presentacional para poder probar estados sin depender del DOM.
export function PoliticianSearchView({
  politicians,
  query,
  onQueryChange,
}: PoliticianSearchViewProps) {
  const filtrados = useMemo(
    () => filtrarPoliticos(politicians, query),
    [politicians, query]
  );
  const agrupados = useMemo(() => agruparPorPartido(filtrados), [filtrados]);
  const nombresDePartido = Object.keys(agrupados).sort();
  const sinPartido = filtrados.filter((p) => !p.political_party?.trim());
  const consultaActiva = normalizarBusqueda(query).length > 0;
  const total = politicians.length;
  const sinResultados = total > 0 && filtrados.length === 0;

  return (
    <div className="space-y-8">
      {/* Buscador fijo al hacer scroll en escritorio */}
      <div className="sticky top-16 z-10 -mx-4 border-b border-border/50 bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto max-w-2xl">
          <label htmlFor="buscador-politicos" className="sr-only">
            Buscar políticos
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="buscador-politicos"
              type="text"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Buscar por nombre o partido…"
              aria-label="Buscar políticos"
              className="h-11 bg-background pl-9 pr-10"
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => onQueryChange("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <p
            className="mt-2 text-center text-xs text-muted-foreground"
            aria-live="polite"
          >
            {consultaActiva
              ? `${filtrados.length} resultados en esta página`
              : `Mostrando ${filtrados.length} de ${total} en esta página`}
          </p>
          {total > 0 && (
            <p className="mt-1 text-center text-[11px] text-muted-foreground/80">
              La búsqueda filtra la página actual. Usa la paginación para ver el resto.
            </p>
          )}
        </div>
      </div>

      {total === 0 && (
        <div className="py-20 text-center text-muted-foreground">
          <Search className="mx-auto mb-4 h-12 w-12 opacity-30" />
          <p className="text-lg font-medium">Aún no hay políticos registrados.</p>
        </div>
      )}

      {sinResultados && (
        <div className="py-20 text-center text-muted-foreground">
          <Search className="mx-auto mb-4 h-12 w-12 opacity-30" />
          <p className="mb-4 text-lg font-medium">
            No hay políticos que coincidan con «{query.trim()}»
          </p>
          <Button variant="outline" onClick={() => onQueryChange("")}>
            Limpiar búsqueda
          </Button>
        </div>
      )}

      {!sinResultados && total > 0 && (
        <div className="space-y-12">
          {nombresDePartido.map((partido) => (
            <section key={partido}>
              <div className="mb-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <h2 className="whitespace-nowrap px-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  {partido}
                </h2>
                <div className="h-px flex-1 bg-border" />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {agrupados[partido].map((politician) => (
                  <PoliticianCard key={politician.id} politician={politician} />
                ))}
              </div>
            </section>
          ))}

          {sinPartido.length > 0 && (
            <section>
              <div className="mb-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <h2 className="whitespace-nowrap px-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                  Sin partido
                </h2>
                <div className="h-px flex-1 bg-border" />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {sinPartido.map((politician) => (
                  <PoliticianCard key={politician.id} politician={politician} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export function PoliticianSearch({
  politicians,
}: {
  politicians: PoliticianListItem[];
}) {
  const [query, setQuery] = useState("");

  // Atajo opcional: "/" enfoca el buscador salvo que se esté escribiendo.
  useEffect(() => {
    function alPresionarTecla(event: KeyboardEvent) {
      if (event.key !== "/") return;

      const target = event.target as HTMLElement | null;
      const estaEscribiendo =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (estaEscribiendo) return;

      event.preventDefault();
      document.getElementById("buscador-politicos")?.focus();
    }

    window.addEventListener("keydown", alPresionarTecla);
    return () => window.removeEventListener("keydown", alPresionarTecla);
  }, []);

  return (
    <PoliticianSearchView
      politicians={politicians}
      query={query}
      onQueryChange={setQuery}
    />
  );
}
