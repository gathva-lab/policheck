import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { maintenanceAuthFailure } from '@/lib/maintenance-auth';
import {
  buscarEntidadDetallada,
  buscarImagenesEnLote,
  creditosCommons,
  dormir,
  esPoliticoChileno,
  obtenerImagen,
  PAUSA_ENTRE_POLITICOS_MS,
  urlImagenCommons,
  variantesNombre,
  type EntidadWikidata,
} from '@/lib/external/wikidata';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

// SPARQL resuelve todo el lote en una sola petición; la búsqueda individual
// (buscar + P18) queda solo para los nombres que no aparecieron. Cloudflare
// permite 50 subrequests por petición, así que el lote se mantiene en 12 como
// máximo y 8 por defecto.
const LIMITE_POR_DEFECTO = 8;
const LIMITE_MAXIMO = 12;

interface PoliticoPendiente {
  id: string;
  full_name: string;
  profile_image_url: string | null;
  wikidata_id: string | null;
  image_source: string | null;
}

interface ActualizacionImagen {
  profile_image_url?: string;
  image_source?: string;
  image_credit_url?: string;
  wikidata_id?: string;
}

function supabaseAdmin() {
  return createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );
}

function errorDeConfiguracion() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      {
        error: 'Configuración del servidor incompleta',
        hint: 'Define NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY en el entorno.',
      },
      { status: 500 }
    );
  }
  return null;
}

function normalizarLimite(valor: unknown): number {
  const numero = typeof valor === 'number' ? valor : Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) return LIMITE_POR_DEFECTO;
  return Math.min(Math.floor(numero), LIMITE_MAXIMO);
}

// El error real nunca se descarta: sin detalle/código/hint una causa como el
// límite de subrequests queda invisible.
function detalleError(error: unknown): {
  detalle: string;
  codigo: string | null;
  hint: string | null;
} {
  if (error && typeof error === 'object') {
    const datos = error as Record<string, unknown>;
    return {
      detalle: typeof datos.message === 'string' ? datos.message : 'Error desconocido',
      codigo: typeof datos.code === 'string' ? datos.code : null,
      hint: typeof datos.hint === 'string' ? datos.hint : null,
    };
  }
  return { detalle: String(error), codigo: null, hint: null };
}

export async function POST(request: Request) {
  const authFailure = maintenanceAuthFailure(request);
  if (authFailure) {
    return NextResponse.json(authFailure.body, { status: authFailure.status });
  }

  const configFailure = errorDeConfiguracion();
  if (configFailure) return configFailure;

  const body = (await request.json().catch(() => null)) as {
    limite?: unknown;
    reintentarSinImagen?: unknown;
  } | null;
  const limite = normalizarLimite(body?.limite);
  // Con reintentarSinImagen se incluyen también los que ya tienen Q-ID pero
  // siguen sin foto (fallaron por límite o Wikidata no tiene imagen).
  const reintentarSinImagen = body?.reintentarSinImagen === true;

  try {
    const db = supabaseAdmin();

    let consulta = db
      .from('politicians')
      .select(
        'id, full_name, profile_image_url, wikidata_id, image_source'
      )
      .is('profile_image_url', null);

    if (!reintentarSinImagen) {
      consulta = consulta.is('wikidata_id', null).is('image_source', null);
    }

    const { data, error } = await consulta
      .order('created_at', { ascending: true })
      .limit(limite);

    if (error) {
      console.error('[imagenes-politicos] Error leyendo pendientes:', error);
      return NextResponse.json(
        {
          error: 'No se pudieron leer los políticos pendientes de imagen',
          ...detalleError(error),
        },
        { status: 500 }
      );
    }

    const pendientes = (data ?? []) as PoliticoPendiente[];

    // Una sola consulta SPARQL con todas las variantes del lote. El mapa se
    // indexa por label y luego se busca cualquiera de las variantes del nombre.
    const variantesPorPolitico = new Map<string, string[]>();
    const etiquetasLote = new Set<string>();
    for (const politico of pendientes) {
      const variantes = variantesNombre(politico.full_name);
      variantesPorPolitico.set(politico.id, variantes);
      for (const variante of variantes) etiquetasLote.add(variante);
    }
    const imagenesPorNombre = await buscarImagenesEnLote([...etiquetasLote]);

    let procesados = 0;
    let conImagen = 0;
    let sinImagen = 0;
    let ambiguos = 0;
    let pendientesPorLimite = 0;

    for (let indice = 0; indice < pendientes.length; indice += 1) {
      const politico = pendientes[indice];

      // Pausa entre políticos para no disparar el rate limit silencioso de
      // Wikidata, que devuelve una búsqueda vacía en vez de un error.
      if (indice > 0) {
        await dormir(PAUSA_ENTRE_POLITICOS_MS);
      }

      procesados += 1;

      const variantes =
        variantesPorPolitico.get(politico.id) ?? variantesNombre(politico.full_name);
      let entidad: EntidadWikidata | null = null;
      let nombreArchivo: string | null = null;
      let resueltoPorLote = false;

      // Primero se usa el resultado SPARQL del lote completo.
      for (const variante of variantes) {
        const hallazgo = imagenesPorNombre.get(variante);
        if (!hallazgo) continue;

        const candidata: EntidadWikidata = {
          id: hallazgo.qid,
          label: variante,
          description: hallazgo.descripcion,
        };
        if (!esPoliticoChileno(candidata)) continue;

        entidad = candidata;
        nombreArchivo = hallazgo.imagen;
        resueltoPorLote = true;
        break;
      }

      // Solo los no resueltos por SPARQL pasan por la búsqueda individual.
      if (!resueltoPorLote) {
        const detalle = await buscarEntidadDetallada(politico.full_name);

        // Un fallo por límite o red deja la fila intacta: se reintenta en el
        // siguiente bucle. Nunca se escribe wikidata_id en este caso.
        if (detalle.estado === 'rate_limit') {
          pendientesPorLimite += 1;
          console.warn('[imagenes-politicos] Rate limit, queda pendiente:', {
            politicianId: politico.id,
            nombre: politico.full_name,
          });
          continue;
        }
        if (detalle.estado === 'error') {
          console.warn('[imagenes-politicos] Error de red, queda pendiente:', {
            politicianId: politico.id,
            nombre: politico.full_name,
          });
          continue;
        }

        const resultado = detalle.resultado;

        // Ambigüedad: no se escribe nada. Poner la foto equivocada a un
        // político es un error grave; queda para revisión manual.
        if (resultado.ambiguo) {
          ambiguos += 1;
          console.warn('[imagenes-politicos] Entidad ambigua, se omite:', {
            politicianId: politico.id,
            nombre: politico.full_name,
            candidatos: resultado.candidatos.map((candidato) => ({
              id: candidato.id,
              label: candidato.label,
              description: candidato.description,
            })),
          });
          continue;
        }

        // Sin entidad verificable: se marca para no reintentarla en cada lote.
        if (!resultado.entidad) {
          const { error: errorSinResultado } = await db
            .from('politicians')
            .update({ image_source: 'sin_resultado' })
            .eq('id', politico.id);

          if (errorSinResultado) {
            console.error(
              '[imagenes-politicos] Error marcando sin resultado:',
              errorSinResultado
            );
            return NextResponse.json(
              {
                error: `No se pudo actualizar el político ${politico.id}`,
                ...detalleError(errorSinResultado),
              },
              { status: 500 }
            );
          }

          sinImagen += 1;
          continue;
        }

        entidad = resultado.entidad;
        nombreArchivo = await obtenerImagen(entidad.id);
      }

      if (!entidad) {
        sinImagen += 1;
        continue;
      }

      // La entidad existe pero no tiene foto: se guarda el Q-ID para auditar y
      // para que el siguiente lote no la vuelva a consultar.
      if (!nombreArchivo) {
        const { error: errorSinImagen } = await db
          .from('politicians')
          .update({ wikidata_id: entidad.id })
          .eq('id', politico.id);

        if (errorSinImagen) {
          console.error('[imagenes-politicos] Error guardando Q-ID sin foto:', errorSinImagen);
          return NextResponse.json(
            {
              error: `No se pudo actualizar el político ${politico.id}`,
              ...detalleError(errorSinImagen),
            },
            { status: 500 }
          );
        }

        sinImagen += 1;
        continue;
      }

      const creditos = creditosCommons(nombreArchivo);
      const actualizacion: ActualizacionImagen = {
        profile_image_url: urlImagenCommons(nombreArchivo),
        image_source: 'wikidata',
        image_credit_url: creditos.pagina,
        wikidata_id: entidad.id,
      };

      const { error: errorImagen } = await db
        .from('politicians')
        .update(actualizacion)
        .eq('id', politico.id);

      if (errorImagen) {
        console.error('[imagenes-politicos] Error guardando imagen:', errorImagen);
        return NextResponse.json(
          {
            error: `No se pudo actualizar el político ${politico.id}`,
            ...detalleError(errorImagen),
          },
          { status: 500 }
        );
      }

      conImagen += 1;
    }

    const { count, error: errorRestantes } = await db
      .from('politicians')
      .select('id', { count: 'exact', head: true })
      .is('profile_image_url', null)
      .is('wikidata_id', null)
      .is('image_source', null);

    if (errorRestantes) {
      console.error('[imagenes-politicos] Error contando restantes:', errorRestantes);
      return NextResponse.json(
        {
          error: 'No se pudo contar los políticos restantes',
          ...detalleError(errorRestantes),
        },
        { status: 500 }
      );
    }

    // Los ambiguos no se escriben y quedarían pendientes para siempre. Se
    // descuentan de `restantes` para que el bucle termine y pasen a revisión
    // manual, tal como exige la regla de no asignar una foto dudosa.
    const restantes = Math.max(0, (count ?? 0) - ambiguos);

    return NextResponse.json({
      procesados,
      conImagen,
      sinImagen,
      ambiguos,
      pendientesPorLimite,
      restantes,
    });
  } catch (error) {
    console.error('[imagenes-politicos] Error inesperado:', error);
    return NextResponse.json(
      {
        error: 'No se pudieron procesar las imágenes de los políticos',
        ...detalleError(error),
      },
      { status: 500 }
    );
  }
}
