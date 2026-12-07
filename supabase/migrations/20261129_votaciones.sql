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

-- =============================================================================
-- 5. RPC de importación del padrón de diputados
--
-- El endpoint descarga el XML y entrega el padrón ya normalizado en `datos`.
-- Toda la escritura ocurre en una sola llamada para no agotar el límite de
-- subrequests de Cloudflare Workers. Es idempotente por dip_id: ejecutarla dos
-- veces actualiza las mismas filas y no duplica parlamentarios ni políticos.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."importar_diputados"(datos JSONB DEFAULT '[]'::jsonb)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  total_diputados INT := 0;
  nuevos_diputados INT := 0;
  creados INT := 0;
  vinculados INT := 0;
BEGIN
  -- 1. Upsert del padrón por DIPID. Nunca se borran filas ausentes.
  WITH entrada AS (
    SELECT DISTINCT ON (BTRIM(x.dip_id))
      BTRIM(x.dip_id) AS dip_id,
      COALESCE(NULLIF(BTRIM(x.nombre), ''), 'Sin nombre') AS nombre,
      COALESCE(NULLIF(BTRIM(x.nombre_normalizado), ''), LOWER(COALESCE(x.nombre, ''))) AS nombre_normalizado,
      NULLIF(BTRIM(x.apellido_paterno), '') AS apellido_paterno,
      NULLIF(BTRIM(x.apellido_materno), '') AS apellido_materno,
      COALESCE(NULLIF(BTRIM(x.sexo), ''), '') AS sexo
    FROM jsonb_to_recordset(COALESCE(datos, '[]'::jsonb)) AS x(
      dip_id TEXT,
      nombre TEXT,
      nombre_normalizado TEXT,
      apellido_paterno TEXT,
      apellido_materno TEXT,
      fecha_nacimiento TEXT,
      sexo TEXT
    )
    WHERE NULLIF(BTRIM(x.dip_id), '') IS NOT NULL
    ORDER BY BTRIM(x.dip_id)
  ), guardados AS (
    INSERT INTO "public"."parliamentarians" AS p
      ("dip_id", "camara", "nombre", "nombre_normalizado",
       "apellido_paterno", "apellido_materno", "origen", "updated_at")
    SELECT
      e.dip_id,
      'diputados',
      e.nombre,
      e.nombre_normalizado,
      e.apellido_paterno,
      e.apellido_materno,
      'camara_wscamaradiputados',
      now()
    FROM entrada e
    ON CONFLICT ("dip_id") WHERE "dip_id" IS NOT NULL
    DO UPDATE SET
      "camara" = 'diputados',
      "nombre" = EXCLUDED."nombre",
      "nombre_normalizado" = EXCLUDED."nombre_normalizado",
      "apellido_paterno" = EXCLUDED."apellido_paterno",
      "apellido_materno" = EXCLUDED."apellido_materno",
      "origen" = EXCLUDED."origen",
      "updated_at" = now()
    RETURNING (xmax = 0) AS insertado
  )
  SELECT COUNT(*), COUNT(*) FILTER (WHERE insertado)
  INTO total_diputados, nuevos_diputados
  FROM guardados;

  -- 2. Crear solo los políticos faltantes. El sexo define el cargo con género.
  WITH entrada AS (
    SELECT DISTINCT ON (BTRIM(x.dip_id))
      BTRIM(x.dip_id) AS dip_id,
      COALESCE(NULLIF(BTRIM(x.nombre), ''), 'Sin nombre') AS nombre,
      COALESCE(NULLIF(BTRIM(x.sexo), ''), '') AS sexo
    FROM jsonb_to_recordset(COALESCE(datos, '[]'::jsonb)) AS x(
      dip_id TEXT,
      nombre TEXT,
      nombre_normalizado TEXT,
      apellido_paterno TEXT,
      apellido_materno TEXT,
      fecha_nacimiento TEXT,
      sexo TEXT
    )
    WHERE NULLIF(BTRIM(x.dip_id), '') IS NOT NULL
    ORDER BY BTRIM(x.dip_id)
  ), insertados AS (
    INSERT INTO "public"."politicians" AS po
      ("full_name", "position", "origen", "dip_id")
    SELECT
      COALESCE(NULLIF(BTRIM(p.nombre), ''), 'Sin nombre'),
      CASE WHEN e.sexo = 'Femenino' THEN 'Diputada' ELSE 'Diputado' END,
      'padron_camara',
      p.dip_id
    FROM "public"."parliamentarians" p
    JOIN entrada e ON e.dip_id = p.dip_id
    WHERE p.dip_id IS NOT NULL
      AND p.politician_id IS NULL
    ON CONFLICT ("dip_id") WHERE "dip_id" IS NOT NULL
    DO UPDATE SET
      "full_name" = EXCLUDED."full_name",
      "position" = EXCLUDED."position",
      "origen" = EXCLUDED."origen"
    RETURNING (xmax = 0) AS insertado
  )
  SELECT COUNT(*) FILTER (WHERE insertado) INTO creados FROM insertados;

  -- 3. Vincular el parlamentario con su político por DIPID, en un solo UPDATE.
  WITH entrada AS (
    SELECT DISTINCT ON (BTRIM(x.dip_id)) BTRIM(x.dip_id) AS dip_id
    FROM jsonb_to_recordset(COALESCE(datos, '[]'::jsonb)) AS x(dip_id TEXT)
    WHERE NULLIF(BTRIM(x.dip_id), '') IS NOT NULL
    ORDER BY BTRIM(x.dip_id)
  ), vinculados_cte AS (
    UPDATE "public"."parliamentarians" p
    SET "politician_id" = po.id,
        "match_confirmado" = TRUE,
        "updated_at" = now()
    FROM "public"."politicians" po
    JOIN entrada e ON e.dip_id = po.dip_id
    WHERE p.dip_id = po.dip_id
      AND (p.politician_id IS NULL OR p.match_confirmado = FALSE)
    RETURNING p.id
  )
  SELECT COUNT(*) INTO vinculados FROM vinculados_cte;

  RETURN jsonb_build_object(
    'diputados', total_diputados,
    'creados', creados,
    'vinculados', vinculados,
    'nuevosDiputados', nuevos_diputados
  );
END;
$$;

REVOKE ALL ON FUNCTION "public"."importar_diputados"(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."importar_diputados"(JSONB) TO service_role;

COMMENT ON FUNCTION "public"."importar_diputados"(JSONB) IS
  'Importa el padrón de diputados desde el JSON normalizado del endpoint. Upsert idempotente por dip_id, crea el político con origen padron_camara y vincula. Una sola llamada para no agotar el límite de subrequests de Cloudflare Workers.';

-- =============================================================================
-- 6. RPC de guardado de una votación y sus votos nominales
--
-- Recibe el detalle ya convertido a snake_case por aFormatoRpc:
--   { resumen: {...}, informe, totales: {...}, votos: [{ dip_id, opcion }] }
-- La RPC usa snake_case porque lee con jsonb_to_recordset; el cliente usa
-- camelCase. La conversión es obligatoria: sin ella los votos se descartan en
-- silencio. La guardia contra totales sin votos vive en la migración
-- 20261207_guard_votos_nominales.sql.
-- Inserta o actualiza en una transacción. Es idempotente por
-- camara_votacion_id y por (votacion_id, dip_id). El dip_id se guarda siempre,
-- aunque no exista vínculo con parliamentarians.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."guardar_votacion"(datos JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  votacion_uuid UUID;
  camara_id TEXT := NULLIF(BTRIM(datos->'resumen'->>'id'), '');
  total_votos INT := 0;
  total_vinculados INT := 0;
BEGIN
  IF camara_id IS NULL THEN
    RAISE EXCEPTION 'La votación llegó sin el id oficial de la Cámara';
  END IF;

  INSERT INTO "public"."votaciones" (
    "camara_votacion_id", "fecha", "tipo", "resultado", "quorum",
    "boletin", "articulo", "tramite", "informe",
    "total_afirmativos", "total_negativos", "total_abstenciones", "total_dispensados"
  ) VALUES (
    camara_id,
    NULLIF(datos->'resumen'->>'fecha', '')::timestamptz,
    NULLIF(BTRIM(datos->'resumen'->>'tipo'), ''),
    NULLIF(BTRIM(datos->'resumen'->>'resultado'), ''),
    NULLIF(BTRIM(datos->'resumen'->>'quorum'), ''),
    NULLIF(BTRIM(datos->'resumen'->>'boletin'), ''),
    NULLIF(BTRIM(datos->'resumen'->>'articulo'), ''),
    NULLIF(BTRIM(datos->'resumen'->>'tramite'), ''),
    NULLIF(BTRIM(datos->>'informe'), ''),
    NULLIF(datos->'totales'->>'afirmativos', '')::int,
    NULLIF(datos->'totales'->>'negativos', '')::int,
    NULLIF(datos->'totales'->>'abstenciones', '')::int,
    NULLIF(datos->'totales'->>'dispensados', '')::int
  )
  ON CONFLICT ("camara_votacion_id") DO UPDATE SET
    "fecha" = EXCLUDED."fecha",
    "tipo" = EXCLUDED."tipo",
    "resultado" = EXCLUDED."resultado",
    "quorum" = EXCLUDED."quorum",
    "boletin" = EXCLUDED."boletin",
    "articulo" = EXCLUDED."articulo",
    "tramite" = EXCLUDED."tramite",
    "informe" = EXCLUDED."informe",
    "total_afirmativos" = EXCLUDED."total_afirmativos",
    "total_negativos" = EXCLUDED."total_negativos",
    "total_abstenciones" = EXCLUDED."total_abstenciones",
    "total_dispensados" = EXCLUDED."total_dispensados"
  RETURNING "id" INTO votacion_uuid;

  WITH entrada AS (
    SELECT DISTINCT ON (BTRIM(v.dip_id))
      BTRIM(v.dip_id) AS dip_id,
      COALESCE(NULLIF(BTRIM(v.opcion), ''), 'No Vota') AS opcion
    FROM jsonb_to_recordset(COALESCE(datos->'votos', '[]'::jsonb)) AS v(
      dip_id TEXT,
      opcion TEXT
    )
    WHERE NULLIF(BTRIM(v.dip_id), '') IS NOT NULL
    ORDER BY BTRIM(v.dip_id)
  ), insertados AS (
    INSERT INTO "public"."votos_parlamentario" AS vp
      ("votacion_id", "parliamentarian_id", "dip_id", "opcion")
    SELECT
      votacion_uuid,
      p.id,
      e.dip_id,
      e.opcion
    FROM entrada e
    LEFT JOIN "public"."parliamentarians" p ON p.dip_id = e.dip_id
    ON CONFLICT ("votacion_id", "dip_id") DO UPDATE SET
      "parliamentarian_id" = EXCLUDED."parliamentarian_id",
      "opcion" = EXCLUDED."opcion"
    RETURNING "parliamentarian_id"
  )
  SELECT COUNT(*), COUNT("parliamentarian_id")
  INTO total_votos, total_vinculados
  FROM insertados;

  RETURN jsonb_build_object(
    'votacion_id', votacion_uuid,
    'camara_votacion_id', camara_id,
    'votos', total_votos,
    'vinculados', total_vinculados
  );
END;
$$;

REVOKE ALL ON FUNCTION "public"."guardar_votacion"(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."guardar_votacion"(JSONB) TO service_role;

COMMENT ON FUNCTION "public"."guardar_votacion"(JSONB) IS
  'Guarda una votación y sus votos nominales en una transacción. Idempotente por camara_votacion_id y (votacion_id, dip_id). Vincula parliamentarian_id por dip_id cuando existe, pero guarda dip_id siempre.';
