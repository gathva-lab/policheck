-- =============================================================================
-- Votaciones nominales de la Cámara de Diputados.
--
-- Origen: https://opendata.camara.cl/wscamaradiputados.asmx
--   getDiputados_Vigentes  → padrón (DIPID estable)
--   getVotaciones_Boletin  → votaciones de un proyecto (parámetro prmBoletin)
--   getVotacion_Detalle    → votos nominales por diputado
--
-- dip_id es el identificador oficial de la Cámara y se guarda SIEMPRE, aunque
-- no exista vínculo con parliamentarians: así ningún voto se pierde si el
-- mapeo falla y se puede reparar después.
-- Idempotente: puede aplicarse dos veces sobre una base ya poblada.
-- =============================================================================

-- =============================================================================
-- 1. Identificador de la Cámara en el padrón de parlamentarios
-- =============================================================================

-- parl_id sigue siendo el identificador del Senado. Se usa una columna por
-- cámara para no mezclar identificadores de origen distinto.
ALTER TABLE "public"."parliamentarians"
  ADD COLUMN IF NOT EXISTS "dip_id" TEXT;

-- Un diputado no tiene parl_id del Senado: la columna debe admitir NULL para
-- no inventar un identificador que después atribuya votos a otra persona.
ALTER TABLE "public"."parliamentarians"
  ALTER COLUMN "parl_id" DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_parliamentarians_dip_id
  ON "public"."parliamentarians" ("dip_id")
  WHERE "dip_id" IS NOT NULL;

COMMENT ON COLUMN "public"."parliamentarians"."dip_id" IS
  'Identificador oficial de la Cámara de Diputados (DIPID). Es independiente de parl_id, que identifica al Senado.';

-- El político creado desde el padrón de la Cámara también guarda su DIPID para
-- que la importación sea idempotente sin depender del nombre ni del vínculo.
ALTER TABLE "public"."politicians"
  ADD COLUMN IF NOT EXISTS "dip_id" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_politicians_dip_id
  ON "public"."politicians" ("dip_id")
  WHERE "dip_id" IS NOT NULL;

COMMENT ON COLUMN "public"."politicians"."dip_id" IS
  'DIPID oficial de la Cámara de Diputados cuando el político fue creado desde el padrón de diputados.';

-- =============================================================================
-- 2. Votaciones de la Cámara
-- =============================================================================

CREATE TABLE IF NOT EXISTS "public"."votaciones" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "camara_votacion_id" TEXT UNIQUE NOT NULL,
  "fecha" TIMESTAMPTZ,
  "tipo" TEXT,
  "resultado" TEXT,
  "quorum" TEXT,
  "boletin" TEXT,
  "articulo" TEXT,
  "tramite" TEXT,
  "informe" TEXT,
  "total_afirmativos" INT,
  "total_negativos" INT,
  "total_abstenciones" INT,
  "total_dispensados" INT,
  "origen" TEXT NOT NULL DEFAULT 'camara_wscamaradiputados',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_votaciones_boletin
  ON "public"."votaciones" ("boletin");

CREATE INDEX IF NOT EXISTS idx_votaciones_fecha
  ON "public"."votaciones" ("fecha");

-- =============================================================================
-- 3. Votos nominales por parlamentario
-- =============================================================================

CREATE TABLE IF NOT EXISTS "public"."votos_parlamentario" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "votacion_id" UUID NOT NULL REFERENCES "public"."votaciones"(id) ON DELETE CASCADE,
  "parliamentarian_id" UUID REFERENCES "public"."parliamentarians"(id) ON DELETE SET NULL,
  "dip_id" TEXT NOT NULL,
  "opcion" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("votacion_id", "dip_id")
);

CREATE INDEX IF NOT EXISTS idx_votos_parlamentario_dip_id
  ON "public"."votos_parlamentario" ("dip_id");

-- =============================================================================
-- 4. RLS: lectura pública, escritura solo con clave de servicio
-- =============================================================================

ALTER TABLE "public"."votaciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."votos_parlamentario" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "votaciones_select_public" ON "public"."votaciones";
CREATE POLICY "votaciones_select_public" ON "public"."votaciones"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "votos_parlamentario_select_public" ON "public"."votos_parlamentario";
CREATE POLICY "votos_parlamentario_select_public" ON "public"."votos_parlamentario"
  FOR SELECT USING (true);

COMMENT ON TABLE "public"."votaciones" IS
  'Votaciones nominales de la Cámara de Diputados. Origen: opendata.camara.cl/wscamaradiputados.asmx (getVotaciones_Boletin y getVotacion_Detalle). camara_votacion_id es el ID oficial de la Cámara y la clave de idempotencia.';

COMMENT ON TABLE "public"."votos_parlamentario" IS
  'Voto nominal de un diputado en una votación. dip_id es el identificador oficial de la Cámara y se guarda siempre, aunque parliamentarian_id quede NULL por un mapeo pendiente.';

COMMENT ON COLUMN "public"."votos_parlamentario"."dip_id" IS
  'DIPID oficial de la Cámara de Diputados. Permite reconstruir el vínculo con parliamentarians si el mapeo se confirma después.';

COMMENT ON POLICY "votaciones_select_public" ON "public"."votaciones" IS
  'Las votaciones son información pública: lectura anónima permitida. La escritura queda restringida a la clave de servicio.';

COMMENT ON POLICY "votos_parlamentario_select_public" ON "public"."votos_parlamentario" IS
  'Los votos nominales son información pública: lectura anónima permitida. La escritura queda restringida a la clave de servicio.';
