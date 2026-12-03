import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/utils/supabase/server';
import {
  agruparSenadoresPorPartido,
  type SenadorPadron,
} from '@/lib/parties';
import { PoliticianAvatar } from '@/components/politicians/PoliticianAvatar';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Partidos y senadores — PoliCheck',
  description:
    'Partidos y senadores del padrón público del Senado de Chile, con su nombre oficial y la abreviatura que declara la fuente.',
};

interface FilaPadron {
  parl_id: string;
  nombre: string;
  partido: string | null;
  politician_id: string | null;
}

interface SenadorConFicha extends SenadorPadron {
  parlId: string;
  politicianId: string | null;
}

interface PoliticoConImagen {
  id: string;
  full_name: string;
  profile_image_url: string | null;
  image_source: string | null;
  image_credit_url: string | null;
}

export default async function PartidosPage() {
  const supabase = await createClient();
  const [{ data, error }, { data: politicosData }] = await Promise.all([
    supabase
      .from('parliamentarians')
      .select('parl_id, nombre, partido, politician_id')
      .eq('camara', 'senado')
      .order('apellido_paterno', { ascending: true }),
    supabase
      .from('politicians')
      .select('id, full_name, profile_image_url, image_source, image_credit_url'),
  ]);

  const filas = (data ?? []) as FilaPadron[];
  const politicosPorId = new Map(
    ((politicosData ?? []) as PoliticoConImagen[]).map((politico) => [politico.id, politico])
  );
  const senadores: SenadorConFicha[] = filas.map((fila) => ({
    nombre: fila.nombre,
    partido: fila.partido,
    parlId: fila.parl_id,
    politicianId: fila.politician_id,
  }));

  const partidos = agruparSenadoresPorPartido(senadores);
  const totalSenadores = senadores.length;

  return (
    <div className="min-h-screen bg-background">
      <main className="container mx-auto max-w-5xl px-4 py-12 md:py-16">
        <header className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
            Partidos y senadores
          </h1>
          <p className="mt-3 text-muted-foreground">
            Los diez partidos que aparecen en el padrón público de senadores vigentes del
            Senado de Chile, con su nombre oficial y la cantidad de senadores que declaran
            esa tienda.
          </p>
          <p className="mt-2 text-sm font-medium">
            {totalSenadores} {totalSenadores === 1 ? 'senador en el padrón' : 'senadores en el padrón'}
          </p>
          <blockquote className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
            Los partidos y sus parlamentarios provienen del padrón público de senadores
            vigentes del Senado de Chile. Policheck no asigna ideologías ni posiciones
            políticas: solo muestra los datos que la fuente oficial publica.
          </blockquote>
        </header>

        {error ? (
          <section className="rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
            No se pudo leer el padrón de senadores. Verifica que la migración
            <code className="mx-1 font-mono">20261127_parlamentarios.sql</code>
            esté aplicada.
          </section>
        ) : (
          <div className="space-y-4">
            {partidos.map((partido) => (
              <section
                key={partido.siglaPadron}
                className="rounded-xl border border-border bg-card p-5 text-card-foreground"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{partido.nombreOficial}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Sigla en el padrón: <span className="font-mono">{partido.siglaPadron}</span>
                      {' · '}
                      Sigla: <span className="font-medium">{partido.sigla}</span>
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full border border-border bg-muted px-3 py-1 text-sm font-medium">
                      {partido.senadores.length}{' '}
                      {partido.senadores.length === 1 ? 'senador' : 'senadores'}
                    </span>
                    <Link
                      href={`/parlamentarios?partido=${encodeURIComponent(partido.siglaPadron)}`}
                      className="rounded-md border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
                    >
                      Ver en el padrón
                    </Link>
                  </div>
                </div>

                {partido.senadores.length > 0 ? (
                  <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                    {partido.senadores.map((senador) => {
                      const politico = senador.politicianId
                        ? politicosPorId.get(senador.politicianId)
                        : undefined;

                      return (
                        <li
                          key={senador.parlId}
                          className="rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <PoliticianAvatar
                              name={politico?.full_name ?? senador.nombre}
                              imageUrl={politico?.profile_image_url ?? null}
                              size={32}
                            />
                            <div className="min-w-0">
                              {senador.politicianId ? (
                                <Link
                                  href={`/politicos/${senador.politicianId}`}
                                  className="font-medium text-primary underline-offset-2 hover:underline"
                                >
                                  {senador.nombre}
                                </Link>
                              ) : (
                                <Link
                                  href={`/parlamentarios?partido=${encodeURIComponent(partido.siglaPadron)}`}
                                  className="font-medium hover:underline"
                                >
                                  {senador.nombre}
                                </Link>
                              )}
                              {politico?.image_source === 'wikidata' &&
                              politico.image_credit_url ? (
                                <a
                                  href={politico.image_credit_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-0.5 block text-[10px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                >
                                  Imagen: Wikimedia Commons
                                </a>
                              ) : null}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="mt-4 text-sm text-muted-foreground">
                    Sin senadores en el padrón para este partido.
                  </p>
                )}
              </section>
            ))}
          </div>
        )}

        <p className="mt-8 text-sm text-muted-foreground">
          ¿Quieres revisar el detalle de cada identificador oficial?{' '}
          <Link href="/parlamentarios" className="text-primary underline-offset-4 hover:underline">
            Ver el padrón completo de parlamentarios
          </Link>
          .
        </p>
      </main>
    </div>
  );
}
