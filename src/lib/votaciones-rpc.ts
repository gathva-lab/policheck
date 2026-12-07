import type {
  TotalesVotacion,
  VotacionDetalle,
  VotacionResumen,
} from '@/lib/external/camara';

export interface DatosRpcVotacion {
  resumen: VotacionResumen;
  informe: string | null;
  totales: TotalesVotacion;
  votos: Array<{ dip_id: string; opcion: string }>;
}

// La RPC usa snake_case porque lee con `jsonb_to_recordset`; el cliente usa
// camelCase. La conversión es obligatoria: sin ella los votos se descartan en
// silencio.
export function aFormatoRpc(detalle: VotacionDetalle): DatosRpcVotacion {
  return {
    resumen: detalle.resumen,
    informe: detalle.informe,
    totales: detalle.totales,
    votos: detalle.votos.map((voto) => ({
      dip_id: voto.dipId,
      opcion: voto.opcion,
    })),
  };
}
