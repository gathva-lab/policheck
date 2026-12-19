// Sin base de datos en los tests unitarios, estas comprobaciones fijan las
// garantías de la migración: candidatos antes de crear y sin inserción ciega.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SQL = readFileSync(
  new URL('../../supabase/migrations/20261219_importacion_candidatos_duplicados.sql', import.meta.url),
  'utf8'
);

describe('migración de candidatos duplicados en importación', () => {
  it('redefine las RPC de diputados y senadores con candidatosDuplicados', () => {
    expect(SQL).toMatch(/CREATE OR REPLACE FUNCTION "public"\."importar_diputados"/i);
    expect(SQL).toMatch(/CREATE OR REPLACE FUNCTION "public"\."importar_parlamentarios"/i);
    expect(SQL).toMatch(/'candidatosDuplicados', candidatos/);
    expect(SQL).toMatch(/'nombrPadron'/);
    expect(SQL).toMatch(/'politicianId'/);
    expect(SQL).toMatch(/'nombrePolitico'/);
  });

  it('compara nombre normalizado exacto o prefijo antes de crear', () => {
    expect(SQL).toMatch(/public\.normalizar_nombre_texto\(po\.full_name\) = pe\.nombre_normalizado/);
    expect(SQL).toMatch(/LIKE public\.normalizar_nombre_texto\(po\.full_name\) \|\| ' %'/);
  });

  it('excluye del INSERT a los candidatos sin dip_id', () => {
    expect(SQL).toMatch(/SELECT 1 FROM "public"\."politicians" candidato/);
    expect(SQL).toMatch(/candidato\.dip_id IS NULL/);
  });
});

const SQL_NORMALIZACION = readFileSync(
  new URL('../../supabase/migrations/20261220_normalizacion_persistida_politicians.sql', import.meta.url),
  'utf8'
);

describe('migración de normalización persistida', () => {
  it('agrega nombre_normalizado a politicians con índice', () => {
    expect(SQL_NORMALIZACION).toMatch(
      /ALTER TABLE "public"\."politicians"\s+ADD COLUMN IF NOT EXISTS "nombre_normalizado" TEXT/i
    );
    expect(SQL_NORMALIZACION).toMatch(
      /CREATE INDEX IF NOT EXISTS "idx_politicians_nombre_normalizado"\s+ON "public"\."politicians" \("nombre_normalizado"\)/i
    );
  });

  it('mantiene la columna por trigger al escribir full_name', () => {
    expect(SQL_NORMALIZACION).toMatch(
      /CREATE TRIGGER "trg_politicians_nombre_normalizado"\s+BEFORE INSERT OR UPDATE OF "full_name"/i
    );
    expect(SQL_NORMALIZACION).toMatch(/NEW\."nombre_normalizado" := .*NEW\."full_name"/i);
  });

  it('la importación usa la columna persistida en vez de recalcular en JS', () => {
    expect(SQL_NORMALIZACION).toMatch(/po\.nombre_normalizado = pe\.nombre_normalizado/);
    expect(SQL_NORMALIZACION).toMatch(/candidato\.nombre_normalizado = e\.nombre_normalizado/);
    expect(SQL_NORMALIZACION).not.toMatch(/normalizar_nombre_texto\(po\.full_name\)/);
  });
});
