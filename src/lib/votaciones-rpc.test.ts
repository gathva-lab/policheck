import { describe, expect, it } from 'vitest';
import type { VotacionDetalle } from '@/lib/external/camara';
import { aFormatoRpc } from './votaciones-rpc';

const DETALLE: VotacionDetalle = {
  resumen: {
    id: '91745',
    fecha: '2026-11-25T13:14:46',
    tipo: 'General',
    resultado: 'Aprobado',
    quorum: 'Quorum Simple',
    boletin: '17981-35',
    articulo: 'Votación general',
    tramite: 'SEGUNDO TRÁMITE',
  },
  totales: { afirmativos: 127, negativos: 0, abstenciones: 5, dispensados: 0 },
  votos: [
    { dipId: '803', nombre: 'René Alinco Bustos', opcion: 'Afirmativo' },
    { dipId: '815', nombre: 'Sergio Bobadilla Muñoz', opcion: 'Afirmativo' },
  ],
  informe: 'PRIMER INFORME',
};

describe('aFormatoRpc', () => {
  it('convierte dipId a dip_id porque la RPC lee snake_case', () => {
    const datos = aFormatoRpc(DETALLE);

    expect(datos.votos[0]).toEqual({ dip_id: '803', opcion: 'Afirmativo' });
    expect(datos.votos[1]).toEqual({ dip_id: '815', opcion: 'Afirmativo' });
    expect(datos.votos).not.toContainEqual(expect.objectContaining({ dipId: '803' }));
  });

  it('conserva resumen, informe y totales sin alterarlos', () => {
    const datos = aFormatoRpc(DETALLE);

    expect(datos.resumen).toEqual(DETALLE.resumen);
    expect(datos.informe).toBe('PRIMER INFORME');
    expect(datos.totales).toEqual(DETALLE.totales);
  });
});
