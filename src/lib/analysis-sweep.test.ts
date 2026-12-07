import { describe, it, expect } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  INTERRUPTED_ANALYSIS_ERROR,
  STALLED_ANALYSIS_AFTER_MS,
  STUCK_ANALYSIS_AFTER_MS,
  sweepStalledAnalyses,
  sweepStuckSources,
} from './analysis-sweep';

const NOW = new Date('2026-11-25T12:00:00.000Z').getTime();

interface UpdateCall {
  values: Record<string, unknown>;
  ids: string[];
}

function makeAdmin(candidateIds: string[], reportedIds: string[]) {
  const updates: UpdateCall[] = [];

  const admin = {
    from(table: string) {
      if (table === 'sources') {
        return {
          select: () => ({
            in: () => ({
              lt: (_column: string, cutoff: string) => {
                expect(cutoff).toBe(new Date(NOW - STUCK_ANALYSIS_AFTER_MS).toISOString());
                return Promise.resolve({ data: candidateIds.map((id) => ({ id })), error: null });
              },
            }),
          }),
          update: (values: Record<string, unknown>) => ({
            in: (_column: string, ids: string[]) => {
              updates.push({ values, ids });
              return Promise.resolve({ error: null });
            },
          }),
        };
      }
      if (table === 'ai_reports') {
        return {
          select: () => ({
            in: (_column: string, ids: string[]) => {
              expect(ids).toEqual(candidateIds);
              return {
                is: (_column2: string, value: null) => {
                  expect(value).toBeNull();
                  return Promise.resolve({
                    data: reportedIds.map((id) => ({ source_id: id })),
                    error: null,
                  });
                },
              };
            },
          }),
        };
      }
      throw new Error(`tabla no esperada: ${table}`);
    },
  };

  return { admin: admin as unknown as SupabaseClient, updates };
}

describe('sweepStuckSources', () => {
  it('recupera una fuente de hace 10 minutos en procesando sin reportes', async () => {
    const { admin, updates } = makeAdmin(['vieja'], []);

    const recovered = await sweepStuckSources(admin, NOW);

    expect(recovered).toBe(1);
    expect(updates).toHaveLength(1);
    expect(updates[0].ids).toEqual(['vieja']);
    expect(updates[0].values).toMatchObject({
      status: 'requiere_revision',
      requires_review: true,
    });
  });

  it('no recupera fuentes que ya tienen ai_reports', async () => {
    const { admin, updates } = makeAdmin(['con-reportes'], ['con-reportes']);

    const recovered = await sweepStuckSources(admin, NOW);

    expect(recovered).toBe(0);
    expect(updates).toHaveLength(0);
  });
});


function makeStalledAdmin(candidateIds: string[]) {
  const updates: UpdateCall[] = [];

  const admin = {
    from(table: string) {
      if (table !== 'sources') throw new Error(`tabla no esperada: ${table}`);
      return {
        select: () => ({
          neq: (column: string, value: string) => {
            expect(column).toBe('analysis_stage');
            expect(value).toBe('completo');
            return {
              neq: (column2: string, value2: string) => {
                expect(column2).toBe('status');
                expect(value2).toBe('error');
                return {
                  lt: (column3: string, cutoff: string) => {
                    expect(column3).toBe('analysis_started_at');
                    expect(cutoff).toBe(
                      new Date(NOW - STALLED_ANALYSIS_AFTER_MS).toISOString()
                    );
                    return Promise.resolve({
                      data: candidateIds.map((id) => ({ id })),
                      error: null,
                    });
                  },
                };
              },
            };
          },
        }),
        update: (values: Record<string, unknown>) => ({
          in: (_column: string, ids: string[]) => {
            updates.push({ values, ids });
            return Promise.resolve({ error: null });
          },
        }),
      };
    },
  };

  return { admin: admin as unknown as SupabaseClient, updates };
}

describe('sweepStalledAnalyses', () => {
  it('marca como error una fuente interrumpida hace más de 10 minutos', async () => {
    const { admin, updates } = makeStalledAdmin(['colgada']);

    const copied = await sweepStalledAnalyses(admin, NOW);

    expect(copied).toBe(1);
    expect(updates).toHaveLength(1);
    expect(updates[0].ids).toEqual(['colgada']);
    expect(updates[0].values).toMatchObject({
      status: 'error',
      analysis_error: INTERRUPTED_ANALYSIS_ERROR,
    });
    expect(updates[0].values.analysis_finished_at).toBe(new Date(NOW).toISOString());
  });

  it('no actualiza nada si no hay fuentes colgadas', async () => {
    const { admin, updates } = makeStalledAdmin([]);

    const copied = await sweepStalledAnalyses(admin, NOW);

    expect(copied).toBe(0);
    expect(updates).toHaveLength(0);
  });
});
