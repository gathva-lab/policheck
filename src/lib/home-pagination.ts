// Paginación de la home: el Worker Free tiene 10 ms de CPU por petición y no
// puede renderizar las 203 tarjetas de políticos de una sola vez.
export const POLITICOS_POR_PAGINA = 24;

export interface PaginaPoliticos {
  pagina: number;
  totalPaginas: number;
  desde: number;
  hasta: number;
}

// Lee `?pagina=` sin confiar en la entrada: cualquier valor inválido cae en 1.
export function leerPagina(valor: string | string[] | undefined): number {
  const raw = Array.isArray(valor) ? valor[0] : valor;
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function calcularPagina(
  paginaSolicitada: number,
  total: number,
  porPagina: number = POLITICOS_POR_PAGINA
): PaginaPoliticos {
  const totalPaginas = Math.max(1, Math.ceil(Math.max(total, 0) / porPagina));
  const solicitada = Number.isFinite(paginaSolicitada)
    ? Math.trunc(paginaSolicitada)
    : 1;
  const pagina = Math.min(Math.max(1, solicitada), totalPaginas);
  const desde = (pagina - 1) * porPagina;
  return { pagina, totalPaginas, desde, hasta: desde + porPagina - 1 };
}
