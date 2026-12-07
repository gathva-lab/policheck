// Cliente del servicio público de la Cámara de Diputados de Chile.
//
// El servicio entrega XML en UTF-8 sin charset declarado y puede incluir
// entidades HTML. Igual que el cliente del Senado, no se usa una dependencia de
// parseo: las etiquetas se extraen con expresiones regulares y las entidades se
// decodifican con el mismo helper ya probado.
//
// El parámetro del listado de votaciones es `prmBoletin` (no `prmNumBoletin`):
// con el nombre equivocado el servicio responde HTTP 500 «Falta el parámetro».

import { decodificarEntidadesHtml, repararDobleEncoding } from './senado';

export const CAMARA_WS = 'https://opendata.camara.cl/wscamaradiputados.asmx';

// El WS no exige autenticación. Un User-Agent identificable permite que el
// operador del servicio distinga el tráfico automático si hay que depurarlo.
export const CAMARA_USER_AGENT =
  'PolicheckBot/1.0 (https://policheck.gathva.workers.dev)';

export const CAMARA_TIMEOUT_MS = 20000;

export interface DiputadoCamara {
  dipId: string;
  nombre: string;
  nombre2: string | null;
  apellidoPaterno: string;
  apellidoMaterno: string;
  fechaNacimiento: string | null;
  sexo: 'Masculino' | 'Femenino' | null;
}

export interface VotacionResumen {
  id: string;
  fecha: string;
  tipo: string;
  resultado: string;
  quorum: string;
  boletin: string;
  articulo: string;
  tramite: string;
}

export interface TotalesVotacion {
  afirmativos: number;
  negativos: number;
  abstenciones: number;
  dispensados: number;
}

export interface VotoNominal {
  dipId: string;
  nombre: string;
  opcion: 'Afirmativo' | 'Negativo' | 'Abstencion' | 'Dispensado' | 'No Vota';
}

export interface VotacionDetalle {
  resumen: VotacionResumen;
  totales: TotalesVotacion;
  votos: VotoNominal[];
  informe: string | null;
}

function extraerEtiqueta(bloque: string, etiqueta: string): string {
  const patron = new RegExp(
    `<${etiqueta}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${etiqueta}>`,
    'i'
  );
  const coincidencia = patron.exec(bloque);
  if (!coincidencia) return '';

  const contenido = coincidencia[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1');
  return decodificarEntidadesHtml(contenido).replace(/\s+/g, ' ').trim();
}

function textoONulo(valor: string): string | null {
  return valor.length > 0 ? valor : null;
}

function parsearNumero(valor: string): number {
  const numero = Number.parseInt(valor, 10);
  return Number.isFinite(numero) ? numero : 0;
}

function sexoDesdeTexto(valor: string): 'Masculino' | 'Femenino' | null {
  if (valor === 'Masculino' || valor === 'Femenino') return valor;
  return null;
}

function sinTildes(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function opcionDesdeTexto(valor: string, dipId: string): VotoNominal['opcion'] {
  switch (sinTildes(valor).trim()) {
    case 'afirmativo':
      return 'Afirmativo';
    case 'negativo':
      return 'Negativo';
    case 'abstencion':
      return 'Abstencion';
    case 'dispensado':
      return 'Dispensado';
    case 'no vota':
      return 'No Vota';
    default:
      throw new Error(
        `La Cámara devolvió una opción de voto desconocida («${valor}») para el ` +
          `diputado ${dipId}. No se guarda un voto con una opción inventada.`
      );
  }
}

function resumenDesdeBloque(bloque: string): VotacionResumen {
  return {
    id: extraerEtiqueta(bloque, 'ID'),
    fecha: extraerEtiqueta(bloque, 'Fecha'),
    tipo: extraerEtiqueta(bloque, 'Tipo'),
    resultado: extraerEtiqueta(bloque, 'Resultado'),
    quorum: extraerEtiqueta(bloque, 'Quorum'),
    boletin: extraerEtiqueta(bloque, 'Boletin'),
    articulo: extraerEtiqueta(bloque, 'Articulo'),
    tramite: extraerEtiqueta(bloque, 'Tramite'),
  };
}

export function parsearDiputadosXml(xml: string): DiputadoCamara[] {
  if (!/<Diputados(?:\s[^>]*)?>/i.test(xml)) {
    throw new Error(
      'La Cámara no devolvió el padrón de diputados (no aparece <Diputados>). ' +
        `Verifica que ${CAMARA_WS} esté disponible y reintenta más tarde.`
    );
  }

  const bloques = xml.matchAll(/<Diputado(?:\s[^>]*)?>([\s\S]*?)<\/Diputado>/gi);
  const diputados: DiputadoCamara[] = [];

  for (const bloque of bloques) {
    const dipId = extraerEtiqueta(bloque[1], 'DIPID');
    if (!dipId) continue;

    diputados.push({
      dipId,
      nombre: repararDobleEncoding(extraerEtiqueta(bloque[1], 'Nombre')),
      nombre2: textoONulo(repararDobleEncoding(extraerEtiqueta(bloque[1], 'Nombre2'))),
      apellidoPaterno: repararDobleEncoding(
        extraerEtiqueta(bloque[1], 'Apellido_Paterno')
      ),
      apellidoMaterno: repararDobleEncoding(
        extraerEtiqueta(bloque[1], 'Apellido_Materno')
      ),
      fechaNacimiento: textoONulo(extraerEtiqueta(bloque[1], 'Fecha_Nacimiento')),
      sexo: sexoDesdeTexto(extraerEtiqueta(bloque[1], 'Sexo')),
    });
  }

  return diputados;
}

export function parsearVotacionesXml(xml: string): VotacionResumen[] {
  if (!/<Votaciones(?:\s[^>]*)?>/i.test(xml)) {
    throw new Error(
      'La Cámara no devolvió el listado de votaciones (no aparece <Votaciones>). ' +
        `Verifica el boletín y que ${CAMARA_WS} esté disponible.`
    );
  }

  const bloques = xml.matchAll(/<Votacion(?:\s[^>]*)?>([\s\S]*?)<\/Votacion>/gi);
  const votaciones: VotacionResumen[] = [];

  for (const bloque of bloques) {
    const resumen = resumenDesdeBloque(bloque[1]);
    if (!resumen.id) continue;
    votaciones.push(resumen);
  }

  return votaciones;
}

export function parsearVotacionDetalleXml(xml: string): VotacionDetalle {
  if (!/<Votacion(?:\s[^>]*)?>/i.test(xml)) {
    throw new Error(
      'La Cámara no devolvió el detalle de la votación (no aparece <Votacion>). ' +
        `Verifica el identificador y que ${CAMARA_WS} esté disponible.`
    );
  }

  const resumen = resumenDesdeBloque(xml);
  if (!resumen.id) {
    throw new Error('El detalle de la votación llegó sin <ID>: no se puede guardar.');
  }

  const votos: VotoNominal[] = [];
  const bloquesVoto = xml.matchAll(/<Voto(?:\s[^>]*)?>([\s\S]*?)<\/Voto>/gi);

  for (const bloqueVoto of bloquesVoto) {
    const bloqueDiputado = extraerEtiqueta(bloqueVoto[1], 'Diputado');
    const dipId = extraerEtiqueta(bloqueDiputado, 'DIPID');
    if (!dipId) continue;

    const nombre = [
      extraerEtiqueta(bloqueDiputado, 'Nombre'),
      extraerEtiqueta(bloqueDiputado, 'Apellido_Paterno'),
      extraerEtiqueta(bloqueDiputado, 'Apellido_Materno'),
    ]
      .map((parte) => repararDobleEncoding(parte).trim())
      .filter((parte) => parte.length > 0)
      .join(' ');

    votos.push({
      dipId,
      nombre,
      opcion: opcionDesdeTexto(extraerEtiqueta(bloqueVoto[1], 'Opcion'), dipId),
    });
  }

  return {
    resumen,
    totales: {
      afirmativos: parsearNumero(extraerEtiqueta(xml, 'TotalAfirmativos')),
      negativos: parsearNumero(extraerEtiqueta(xml, 'TotalNegativos')),
      abstenciones: parsearNumero(extraerEtiqueta(xml, 'TotalAbstenciones')),
      dispensados: parsearNumero(extraerEtiqueta(xml, 'TotalDispensados')),
    },
    votos,
    informe: textoONulo(extraerEtiqueta(xml, 'Informe')),
  };
}

async function obtenerXml(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CAMARA_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
      headers: {
        Accept: 'application/xml, text/xml, */*',
        'User-Agent': CAMARA_USER_AGENT,
      },
    });

    if (!response.ok) {
      throw new Error(
        `La Cámara respondió HTTP ${response.status} al pedir ${url}. ` +
          'El servicio puede estar en mantenimiento o el parámetro no es válido.'
      );
    }

    return new TextDecoder('utf-8').decode(await response.arrayBuffer());
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(
        `La Cámara no respondió en ${CAMARA_TIMEOUT_MS / 1000} s al pedir ${url}. ` +
          'Reintenta más tarde.'
      );
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchDiputadosVigentes(): Promise<DiputadoCamara[]> {
  const xml = await obtenerXml(`${CAMARA_WS}/getDiputados_Vigentes`);
  return parsearDiputadosXml(xml);
}

export async function fetchVotacionesPorBoletin(
  boletin: string
): Promise<VotacionResumen[]> {
  const xml = await obtenerXml(
    `${CAMARA_WS}/getVotaciones_Boletin?prmBoletin=${encodeURIComponent(boletin)}`
  );
  return parsearVotacionesXml(xml);
}

export async function fetchVotacionDetalle(id: string): Promise<VotacionDetalle> {
  const xml = await obtenerXml(
    `${CAMARA_WS}/getVotacion_Detalle?prmVotacionID=${encodeURIComponent(id)}`
  );
  return parsearVotacionDetalleXml(xml);
}

export function nombreCompletoDiputado(diputado: DiputadoCamara): string {
  return [diputado.nombre, diputado.nombre2, diputado.apellidoPaterno, diputado.apellidoMaterno]
    .filter((parte): parte is string => Boolean(parte && parte.trim().length > 0))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
