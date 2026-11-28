-- =============================================================================
-- Partidos del padrón del Senado y origen de los políticos importados.
-- Idempotente: se puede aplicar sobre una base ya poblada sin duplicar filas.
--
-- La tabla parties existente usa `acronym` para la sigla (no `sigla`) y `name`
-- para el nombre. Se conserva ese esquema y se agrega `sigla_padron`, que
-- guarda la abreviatura exacta publicada por el Senado.
-- =============================================================================

-- =============================================================================
-- 1. Columnas nuevas
-- =============================================================================

ALTER TABLE "public"."parties"
  ADD COLUMN IF NOT EXISTS "sigla_padron" TEXT;

ALTER TABLE "public"."politicians"
  ADD COLUMN IF NOT EXISTS "origen" TEXT;

ALTER TABLE "public"."politicians"
  ADD COLUMN IF NOT EXISTS "parl_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_parties_sigla_padron
  ON "public"."parties" ("sigla_padron")
  WHERE "sigla_padron" IS NOT NULL;

-- Un político importado del padrón no puede quedar duplicado por parl_id.
CREATE UNIQUE INDEX IF NOT EXISTS idx_politicians_parl_id
  ON "public"."politicians" ("parl_id")
  WHERE "parl_id" IS NOT NULL;

COMMENT ON COLUMN "public"."parties"."sigla_padron" IS
  'Abreviatura exacta que usa el padrón público del Senado, no el nombre libre de la ficha del político.';
COMMENT ON COLUMN "public"."politicians"."origen" IS
  'Fuente de alta del político, por ejemplo padron_senado.';
COMMENT ON COLUMN "public"."politicians"."parl_id" IS
  'Identificador oficial del Senado cuando el político fue creado desde el padrón.';

-- =============================================================================
-- 2. Los diez partidos del padrón con su nombre oficial
-- =============================================================================

INSERT INTO "public"."parties" ("name", "acronym", "sigla_padron") VALUES
  ('Partido Socialista de Chile',               'PS',        'P.S.'),
  ('Unión Demócrata Independiente',             'UDI',       'U.D.I.'),
  ('Renovación Nacional',                       'RN',        'R.N.'),
  ('Partido Demócrata Cristiano',               'PDC',       'P.D.C.'),
  ('Partido por la Democracia',                 'PPD',       'P.P.D.'),
  ('Partido Comunista de Chile',                'PC',        'P.C'),
  ('Federación Regionalista Verde Social',      'FREVS',     'F.R.E.V.S.'),
  ('Evolución Política',                        'EVOPOLI',   'Evópoli'),
  ('Demócratas',                                'DEMOCRATAS', 'Demócratas'),
  ('Independiente',                             'IND',       'Independiente')
ON CONFLICT DO NOTHING;

-- =============================================================================
-- 3. RLS de lectura pública (sin duplicar políticas existentes)
-- =============================================================================

ALTER TABLE "public"."parties" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."politicians" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'parties'
      AND policyname = 'parties_select_public'
  ) THEN
    CREATE POLICY "parties_select_public" ON "public"."parties"
      FOR SELECT USING (true);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'politicians'
      AND policyname = 'politicians_select_public'
  ) THEN
    CREATE POLICY "politicians_select_public" ON "public"."politicians"
      FOR SELECT USING (true);
  END IF;
END $$;
