// No hay una base de datos en los tests unitarios. Estas comprobaciones fijan
// las garantías que la migración debe conservar: idempotencia por dip_id y por
// camara_votacion_id, dip_id siempre presente y RLS de lectura pública.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SQL = readFileSync(
  new URL('../../supabase/migrations/20261129_votaciones.sql', import.meta.url),
  'utf8'
);

const SQL_GUARDIA = readFileSync(
  new URL('../../supabase/migrations/20261207_guard_votos_nominales.sql', import.meta.url),
  'utf8'
);

describe('migración de votaciones', () => {
  it('agrega dip_id a parliamentarians con índice único parcial', () => {
    expect(SQL).toMatch(
      /ALTER TABLE "public"\."parliamentarians"\s+ADD COLUMN IF NOT EXISTS "dip_id" TEXT/i
    );
    expect(SQL).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS idx_parliamentarians_dip_id/i);
    expect(SQL).toMatch(/WHERE "dip_id" IS NOT NULL/i);
  });

  it('permite parl_id NULL para los diputados sin inventar un ID del Senado', () => {
    expect(SQL).toMatch(/ALTER COLUMN "parl_id" DROP NOT NULL/i);
  });

  it('guarda dip_id siempre en votos_parlamentario aunque no haya vínculo', () => {
    expect(SQL).toMatch(/"dip_id" TEXT NOT NULL/i);
    expect(SQL).toMatch(
      /"parliamentarian_id" UUID REFERENCES "public"\."parliamentarians"\(id\) ON DELETE SET NULL/i
    );
    expect(SQL).toMatch(/LEFT JOIN "public"\."parliamentarians" p ON p\.dip_id = e\.dip_id/i);
  });

  it('hace idempotentes las dos RPC', () => {
    expect(SQL).toMatch(/CREATE OR REPLACE FUNCTION "public"\."importar_diputados"/i);
    expect(SQL).toMatch(/ON CONFLICT \("dip_id"\) WHERE "dip_id" IS NOT NULL/i);
    expect(SQL).toMatch(/CREATE OR REPLACE FUNCTION "public"\."guardar_votacion"/i);
    expect(SQL).toMatch(/ON CONFLICT \("camara_votacion_id"\)/i);
    expect(SQL).toMatch(/ON CONFLICT \("votacion_id", "dip_id"\)/i);
  });

  it('deja ambas tablas nuevas con lectura pública y escritura por servicio', () => {
    expect(SQL).toMatch(
      /ALTER TABLE "public"\."votaciones" ENABLE ROW LEVEL SECURITY/i
    );
    expect(SQL).toMatch(
      /ALTER TABLE "public"\."votos_parlamentario" ENABLE ROW LEVEL SECURITY/i
    );
    expect(SQL).toMatch(
      /CREATE POLICY "votaciones_select_public" ON "public"\."votaciones"\s+FOR SELECT USING \(true\)/i
    );
    expect(SQL).toMatch(
      /CREATE POLICY "votos_parlamentario_select_public" ON "public"\."votos_parlamentario"\s+FOR SELECT USING \(true\)/i
    );
    expect(SQL).toMatch(/COMMENT ON TABLE "public"\."votaciones"/i);
  });
});

describe('migración de guardia de votos nominales', () => {
  it('rechaza una votación con totales > 0 y cero votos dentro de la RPC', () => {
    expect(SQL_GUARDIA).toMatch(
      /CREATE OR REPLACE FUNCTION "public"\."guardar_votacion"/i
    );
    expect(SQL_GUARDIA).toMatch(
      /jsonb_array_length\(COALESCE\(datos->'votos', '\[\]'::jsonb\)\)/i
    );
    expect(SQL_GUARDIA).toMatch(
      /IF totales_esperados > 0 AND votos_entrada = 0 THEN\s+RAISE EXCEPTION/i
    );
    expect(SQL_GUARDIA).toMatch(/llegó sin votos nominales/i);
  });

  it('mantiene la idempotencia y no borra votos existentes al reejecutar', () => {
    expect(SQL_GUARDIA).toMatch(/ON CONFLICT \("camara_votacion_id"\) DO UPDATE SET/i);
    expect(SQL_GUARDIA).toMatch(
      /ON CONFLICT \("votacion_id", "dip_id"\) DO UPDATE SET/i
    );
    expect(SQL_GUARDIA).not.toMatch(/DELETE FROM "public"\."votos_parlamentario"/i);
  });
});
