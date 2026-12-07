import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { VotoPolitico } from '@/lib/votaciones-data';

const h = vi.hoisted(() => {
  const createClient = vi.fn();
  const cargarVotosDePolitico = vi.fn();

  return {
    createClient,
    cargarVotosDePolitico,
    reset: () => {
      createClient.mockReset();
      cargarVotosDePolitico.mockReset();
    },
  };
});

vi.mock('@/utils/supabase/server', () => ({
  createClient: h.createClient,
}));

vi.mock('@/lib/votaciones-data', () => ({
  cargarVotosDePolitico: h.cargarVotosDePolitico,
}));

const VOTOS: VotoPolitico[] = [
  {
    votacionId: 'votacion-1',
    fecha: '2026-11-25T13:14:46Z',
    boletin: '17981-35',
    articulo: 'Votación general',
    tramite: 'SEGUNDO TRÁMITE',
    resultado: 'Aprobado',
    opcion: 'Afirmativo',
    totalAfirmativos: 127,
    totalNegativos: 0,
    totalAbstenciones: 5,
  },
];

beforeEach(() => {
  h.reset();
  h.createClient.mockResolvedValue({});
});

describe('GET /api/politicians/[id]/votes', () => {
  it('responde los votos y sus métricas', async () => {
    h.cargarVotosDePolitico.mockResolvedValue(VOTOS);
    const { GET } = await import('./route');

    const response = await GET(new Request('http://localhost/api/politicians/p-1/votes'), {
      params: Promise.resolve({ id: 'p-1' }),
    });
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(h.cargarVotosDePolitico).toHaveBeenCalledWith({}, 'p-1');
    expect(body).toMatchObject({
      votos: VOTOS,
      metricas: {
        totalVotaciones: 1,
        participacion: 100,
        afirmativos: 1,
        negativos: 0,
        abstenciones: 0,
        noVota: 0,
        suficiente: false,
      },
    });
  });

  it('devuelve listado vacío y métricas sin porcentaje para un político sin votos', async () => {
    h.cargarVotosDePolitico.mockResolvedValue([]);
    const { GET } = await import('./route');

    const response = await GET(new Request('http://localhost/api/politicians/p-2/votes'), {
      params: Promise.resolve({ id: 'p-2' }),
    });
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      votos: [],
      metricas: { totalVotaciones: 0, participacion: null, suficiente: false },
    });
  });
});
