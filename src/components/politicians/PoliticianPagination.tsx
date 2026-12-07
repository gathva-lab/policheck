import Link from "next/link";

interface PoliticianPaginationProps {
  pagina: number;
  totalPaginas: number;
}

function hrefPagina(pagina: number): string {
  return pagina <= 1 ? "/" : `/?pagina=${pagina}`;
}

// Navegación sin JavaScript: enlaces normales para «Anterior» y «Siguiente».
export function PoliticianPagination({
  pagina,
  totalPaginas,
}: PoliticianPaginationProps) {
  if (totalPaginas <= 1) return null;

  const tieneAnterior = pagina > 1;
  const tieneSiguiente = pagina < totalPaginas;

  return (
    <nav
      aria-label="Paginación de políticos"
      className="mt-12 flex flex-col items-center justify-center gap-3 border-t border-border/50 pt-8 text-sm sm:flex-row"
    >
      {tieneAnterior ? (
        <Link
          href={hrefPagina(pagina - 1)}
          className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-2 font-medium transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        >
          « Anterior
        </Link>
      ) : (
        <span
          aria-disabled="true"
          className="inline-flex cursor-not-allowed items-center gap-1 rounded-md border border-border/50 px-3 py-2 font-medium text-muted-foreground/50"
        >
          « Anterior
        </span>
      )}

      <span className="px-2 text-muted-foreground">
        Página <strong className="text-foreground">{pagina}</strong> de{" "}
        <strong className="text-foreground">{totalPaginas}</strong>
      </span>

      {tieneSiguiente ? (
        <Link
          href={hrefPagina(pagina + 1)}
          className="inline-flex items-center gap-1 rounded-md border border-border px-3 py-2 font-medium transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        >
          Siguiente »
        </Link>
      ) : (
        <span
          aria-disabled="true"
          className="inline-flex cursor-not-allowed items-center gap-1 rounded-md border border-border/50 px-3 py-2 font-medium text-muted-foreground/50"
        >
          Siguiente »
        </span>
      )}
    </nav>
  );
}
