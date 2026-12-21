-- =============================================================================
-- Normalización persistida de nombres de políticos e índice de búsqueda.
--
-- `nombre_normalizado` se mantiene por trigger para que la detección de
-- candidatos duplicados consulte un índice en vez de normalizar todos los
-- registros en cada importación. Idempotente.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."normalizar_nombre_texto"(texto TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT BTRIM(
    REGEXP_REPLACE(
      TRANSLATE(
        LOWER(COALESCE(texto, '')),
        'áàäâãéèëêíìïîóòöôõúùüûñç',
        'aaaaaeeeeiiiiooooouuuunc'
      ),
      '[^a-z0-9]+',
      ' ',
      'g'
    )
  );
$$;

ALTER TABLE "public"."politicians"
  ADD COLUMN IF NOT EXISTS "nombre_normalizado" TEXT;

-- Rellenar los registros existentes antes de indexar.
UPDATE "public"."politicians"
SET "nombre_normalizado" = "public"."normalizar_nombre_texto"("full_name")
WHERE "nombre_normalizado" IS NULL
   OR "nombre_normalizado" <> "public"."normalizar_nombre_texto"("full_name");

CREATE OR REPLACE FUNCTION "public"."mantener_nombre_normalizado_politicians"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."nombre_normalizado" := "public"."normalizar_nombre_texto"(NEW."full_name");
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "trg_politicians_nombre_normalizado" ON "public"."politicians";
CREATE TRIGGER "trg_politicians_nombre_normalizado"
  BEFORE INSERT OR UPDATE OF "full_name" ON "public"."politicians"
  FOR EACH ROW
  EXECUTE FUNCTION "public"."mantener_nombre_normalizado_politicians"();

CREATE INDEX IF NOT EXISTS "idx_politicians_nombre_normalizado"
  ON "public"."politicians" ("nombre_normalizado");

COMMENT ON COLUMN "public"."politicians"."nombre_normalizado" IS
  'Nombre normalizado (minúsculas, sin tildes ni puntuación) para detectar duplicados por índice. Lo mantiene un trigger desde full_name.';

-- =============================================================================
-- Importación de diputados usando el índice persistente.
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
  candidatos JSONB := '[]'::jsonb;
BEGIN
  -- 1. Upsert del padrón por DIPID. Nunca se borran filas ausentes.
  WITH entrada AS (
    SELECT DISTINCT ON (BTRIM(x.dip_id))
      BTRIM(x.dip_id) AS dip_id,
      COALESCE(NULLIF(BTRIM(x.nombre), ''), 'Sin nombre') AS nombre,
      COALESCE(
        NULLIF(BTRIM(x.nombre_normalizado), ''),
        public.normalizar_nombre_texto(COALESCE(x.nombre, ''))
      ) AS nombre_normalizado,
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

  -- 2. Candidatos duplicados contra políticos manuales sin dip_id,
  -- consultando la columna normalizada indexada.
  WITH entrada AS (
    SELECT DISTINCT ON (BTRIM(x.dip_id))
      BTRIM(x.dip_id) AS dip_id,
      COALESCE(NULLIF(BTRIM(x.nombre), ''), 'Sin nombre') AS nombre,
      COALESCE(
        NULLIF(BTRIM(x.nombre_normalizado), ''),
        public.normalizar_nombre_texto(COALESCE(x.nombre, ''))
      ) AS nombre_normalizado
    FROM jsonb_to_recordset(COALESCE(datos, '[]'::jsonb)) AS x(
      dip_id TEXT,
      nombre TEXT,
      nombre_normalizado TEXT
    )
    WHERE NULLIF(BTRIM(x.dip_id), '') IS NOT NULL
    ORDER BY BTRIM(x.dip_id)
  ), pendientes AS (
    SELECT
      p.dip_id,
      p.nombre,
      COALESCE(
        NULLIF(BTRIM(p.nombre_normalizado), ''),
        public.normalizar_nombre_texto(p.nombre)
      ) AS nombre_normalizado
    FROM "public"."parliamentarians" p
    JOIN entrada e ON e.dip_id = p.dip_id
    WHERE p.politician_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "public"."politicians" po WHERE po.dip_id = p.dip_id
      )
  ), emparejados AS (
    SELECT DISTINCT ON (pe.dip_id)
      pe.dip_id,
      pe.nombre AS nombre_padron,
      po.id AS politician_id,
      po.full_name AS nombre_politico
    FROM pendientes pe
    JOIN "public"."politicians" po
      ON po.dip_id IS NULL
     AND pe.nombre_normalizado <> ''
     AND COALESCE(po.nombre_normalizado, '') <> ''
     AND (
       po.nombre_normalizado = pe.nombre_normalizado
       OR pe.nombre_normalizado LIKE po.nombre_normalizado || ' %'
       OR po.nombre_normalizado LIKE pe.nombre_normalizado || ' %'
     )
    ORDER BY pe.dip_id, po.created_at NULLS LAST, po.id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'nombrPadron', e.nombre_padron,
        'politicianId', e.politician_id,
        'nombrePolitico', e.nombre_politico
      )
    ),
    '[]'::jsonb
  )
  INTO candidatos
  FROM emparejados e;

  -- 3. Crear solo los políticos faltantes que no tengan candidato compatible.
  WITH entrada AS (
    SELECT DISTINCT ON (BTRIM(x.dip_id))
      BTRIM(x.dip_id) AS dip_id,
      COALESCE(NULLIF(BTRIM(x.nombre), ''), 'Sin nombre') AS nombre,
      COALESCE(
        NULLIF(BTRIM(x.nombre_normalizado), ''),
        public.normalizar_nombre_texto(COALESCE(x.nombre, ''))
      ) AS nombre_normalizado,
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
      ("full_name", "position", "origen", "dip_id", "nombre_normalizado")
    SELECT
      COALESCE(NULLIF(BTRIM(e.nombre), ''), 'Sin nombre'),
      CASE WHEN e.sexo = 'Femenino' THEN 'Diputada' ELSE 'Diputado' END,
      'padron_camara',
      p.dip_id,
      e.nombre_normalizado
    FROM "public"."parliamentarians" p
    JOIN entrada e ON e.dip_id = p.dip_id
    WHERE p.dip_id IS NOT NULL
      AND p.politician_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "public"."politicians" candidato
        WHERE candidato.dip_id IS NULL
          AND e.nombre_normalizado <> ''
          AND COALESCE(candidato.nombre_normalizado, '') <> ''
          AND (
            candidato.nombre_normalizado = e.nombre_normalizado
            OR e.nombre_normalizado LIKE candidato.nombre_normalizado || ' %'
            OR candidato.nombre_normalizado LIKE e.nombre_normalizado || ' %'
          )
      )
    ON CONFLICT ("dip_id") WHERE "dip_id" IS NOT NULL
    DO UPDATE SET
      "full_name" = EXCLUDED."full_name",
      "position" = EXCLUDED."position",
      "origen" = EXCLUDED."origen",
      "nombre_normalizado" = EXCLUDED."nombre_normalizado"
    RETURNING (xmax = 0) AS insertado
  )
  SELECT COUNT(*) FILTER (WHERE insertado) INTO creados FROM insertados;

  -- 4. Vincular el parlamentario con su político por DIPID.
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
    'nuevosDiputados', nuevos_diputados,
    'candidatosDuplicados', candidatos
  );
END;
$$;

REVOKE ALL ON FUNCTION "public"."importar_diputados"(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."importar_diputados"(JSONB) TO service_role;

COMMENT ON FUNCTION "public"."importar_diputados"(JSONB) IS
  'Importa el padrón de diputados desde el JSON normalizado del endpoint. Upsert idempotente por dip_id. Usa politicians.nombre_normalizado (indexado) para devolver candidatosDuplicados en vez de crear duplicados.';

-- =============================================================================
-- Importación de senadores usando el índice persistente.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."importar_parlamentarios"()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  creados INT := 0;
  ya_vinculados INT := 0;
  candidatos JSONB := '[]'::jsonb;
  resultado JSONB;
BEGIN
  -- 1. Candidatos duplicados contra políticos manuales sin parl_id ni dip_id.
  WITH pendientes AS (
    SELECT p.parl_id, p.nombre, p.nombre_normalizado
    FROM "public"."parliamentarians" p
    WHERE p.parl_id IS NOT NULL
      AND p.politician_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "public"."politicians" po WHERE po.parl_id = p.parl_id
      )
  ), emparejados AS (
    SELECT DISTINCT ON (pe.parl_id)
      pe.parl_id,
      pe.nombre AS nombre_padron,
      po.id AS politician_id,
      po.full_name AS nombre_politico
    FROM pendientes pe
    JOIN "public"."politicians" po
      ON po.parl_id IS NULL
     AND po.dip_id IS NULL
     AND pe.nombre_normalizado <> ''
     AND COALESCE(po.nombre_normalizado, '') <> ''
     AND (
       po.nombre_normalizado = pe.nombre_normalizado
       OR pe.nombre_normalizado LIKE po.nombre_normalizado || ' %'
       OR po.nombre_normalizado LIKE pe.nombre_normalizado || ' %'
     )
    ORDER BY pe.parl_id, po.created_at NULLS LAST, po.id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'nombrPadron', e.nombre_padron,
        'politicianId', e.politician_id,
        'nombrePolitico', e.nombre_politico
      )
    ),
    '[]'::jsonb
  )
  INTO candidatos
  FROM emparejados e;

  -- 2. Crear los políticos que faltan, sin duplicar candidatos compatibles.
  WITH pendientes AS (
    SELECT p.parl_id, p.nombre, p.partido, p.nombre_normalizado
    FROM "public"."parliamentarians" p
    WHERE p.parl_id IS NOT NULL
      AND p.politician_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "public"."politicians" po WHERE po.parl_id = p.parl_id
      )
  ), insertados AS (
    INSERT INTO "public"."politicians"
      ("full_name", "political_party", "position", "origen", "parl_id", "nombre_normalizado")
    SELECT
      pe.nombre,
      COALESCE(
        (SELECT pa.name FROM "public"."parties" pa
          WHERE pa.sigla_padron = pe.partido LIMIT 1),
        pe.partido,
        'Sin dato'
      ),
      'Senador/a',
      'padron_senado',
      pe.parl_id,
      pe.nombre_normalizado
    FROM pendientes pe
    WHERE NOT EXISTS (
      SELECT 1 FROM "public"."politicians" candidato
      WHERE candidato.parl_id IS NULL
        AND candidato.dip_id IS NULL
        AND pe.nombre_normalizado <> ''
        AND COALESCE(candidato.nombre_normalizado, '') <> ''
        AND (
          candidato.nombre_normalizado = pe.nombre_normalizado
          OR pe.nombre_normalizado LIKE candidato.nombre_normalizado || ' %'
          OR candidato.nombre_normalizado LIKE pe.nombre_normalizado || ' %'
        )
    )
    RETURNING "parl_id"
  )
  SELECT COUNT(*) INTO creados FROM insertados;

  -- 3. Vincular todos los que quedaron con político, en un solo UPDATE.
  WITH vinculados AS (
    UPDATE "public"."parliamentarians" p
    SET "politician_id" = po.id,
        "match_confirmado" = TRUE,
        "updated_at" = now()
    FROM "public"."politicians" po
    WHERE po.parl_id = p.parl_id
      AND (p.politician_id IS NULL OR p.match_confirmado = FALSE)
    RETURNING p.parl_id
  )
  SELECT COUNT(*) INTO ya_vinculados FROM vinculados;

  SELECT jsonb_build_object(
    'creados', creados,
    'vinculados', ya_vinculados,
    'candidatosDuplicados', candidatos,
    'totalPoliticos', (SELECT COUNT(*) FROM "public"."politicians"),
    'sinVincular', (SELECT COUNT(*) FROM "public"."parliamentarians" WHERE politician_id IS NULL)
  ) INTO resultado;

  RETURN resultado;
END;
$$;

REVOKE ALL ON FUNCTION "public"."importar_parlamentarios"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."importar_parlamentarios"() TO service_role;

COMMENT ON FUNCTION "public"."importar_parlamentarios"() IS
  'Importa el padrón de senadores en una sola transacción. Idempotente por parl_id y usa politicians.nombre_normalizado para devolver candidatosDuplicados en vez de crear duplicados.';
