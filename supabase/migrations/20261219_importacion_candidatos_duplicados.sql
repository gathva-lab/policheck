-- =============================================================================
-- Evitar duplicados al importar parlamentarios desde el padrón.
--
-- Antes de crear un político, la RPC busca un político manual compatible por
-- nombre (mismo nombre normalizado o prefijo). Si lo encuentra y no está
-- vinculado a un dip_id, no crea otro registro: lo devuelve como candidato
-- para que un humano confirme el vínculo con el PATCH existente.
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

COMMENT ON FUNCTION "public"."normalizar_nombre_texto"(TEXT) IS
  'Normaliza nombres para comparar: minúsculas, sin tildes, sin puntuación y con espacios colapsados.';

-- =============================================================================
-- Padrón de diputados: candidatos duplicados en vez de creación ciega.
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

  -- 2. Buscar políticos manuales compatibles antes de crear. El nombre
  -- normalizado igual o como prefijo de palabra cubre "Gonzalo Winter" vs
  -- "Gonzalo Winter Etcheberry".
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
     AND public.normalizar_nombre_texto(po.full_name) <> ''
     AND (
       public.normalizar_nombre_texto(po.full_name) = pe.nombre_normalizado
       OR pe.nombre_normalizado LIKE public.normalizar_nombre_texto(po.full_name) || ' %'
       OR public.normalizar_nombre_texto(po.full_name) LIKE pe.nombre_normalizado || ' %'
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

  -- 3. Crear solo los políticos faltantes que no tengan un candidato
  -- compatible. El sexo define el cargo con género.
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
      ("full_name", "position", "origen", "dip_id")
    SELECT
      COALESCE(NULLIF(BTRIM(e.nombre), ''), 'Sin nombre'),
      CASE WHEN e.sexo = 'Femenino' THEN 'Diputada' ELSE 'Diputado' END,
      'padron_camara',
      p.dip_id
    FROM "public"."parliamentarians" p
    JOIN entrada e ON e.dip_id = p.dip_id
    WHERE p.dip_id IS NOT NULL
      AND p.politician_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "public"."politicians" candidato
        WHERE candidato.dip_id IS NULL
          AND e.nombre_normalizado <> ''
          AND public.normalizar_nombre_texto(candidato.full_name) <> ''
          AND (
            public.normalizar_nombre_texto(candidato.full_name) = e.nombre_normalizado
            OR e.nombre_normalizado LIKE public.normalizar_nombre_texto(candidato.full_name) || ' %'
            OR public.normalizar_nombre_texto(candidato.full_name) LIKE e.nombre_normalizado || ' %'
          )
      )
    ON CONFLICT ("dip_id") WHERE "dip_id" IS NOT NULL
    DO UPDATE SET
      "full_name" = EXCLUDED."full_name",
      "position" = EXCLUDED."position",
      "origen" = EXCLUDED."origen"
    RETURNING (xmax = 0) AS insertado
  )
  SELECT COUNT(*) FILTER (WHERE insertado) INTO creados FROM insertados;

  -- 4. Vincular el parlamentario con su político por DIPID, en un solo UPDATE.
  -- Los candidatos no tienen dip_id en politicians, así que no se vinculan
  -- automáticamente: quedan pendientes de confirmación humana.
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
  'Importa el padrón de diputados desde el JSON normalizado del endpoint. Upsert idempotente por dip_id. Si un político manual coincide por nombre normalizado o prefijo, lo devuelve en candidatosDuplicados en vez de crear un duplicado.';

-- =============================================================================
-- Padrón de senadores: misma protección contra duplicados por nombre.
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
  -- 1. Buscar políticos manuales compatibles antes de crear.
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
     AND public.normalizar_nombre_texto(po.full_name) <> ''
     AND (
       public.normalizar_nombre_texto(po.full_name) = pe.nombre_normalizado
       OR pe.nombre_normalizado LIKE public.normalizar_nombre_texto(po.full_name) || ' %'
       OR public.normalizar_nombre_texto(po.full_name) LIKE pe.nombre_normalizado || ' %'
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

  -- 2. Crear los políticos que faltan, sin crear duplicados de candidatos.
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
      ("full_name", "political_party", "position", "origen", "parl_id")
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
      pe.parl_id
    FROM pendientes pe
    WHERE NOT EXISTS (
      SELECT 1 FROM "public"."politicians" candidato
      WHERE candidato.parl_id IS NULL
        AND candidato.dip_id IS NULL
        AND pe.nombre_normalizado <> ''
        AND public.normalizar_nombre_texto(candidato.full_name) <> ''
        AND (
          public.normalizar_nombre_texto(candidato.full_name) = pe.nombre_normalizado
          OR pe.nombre_normalizado LIKE public.normalizar_nombre_texto(candidato.full_name) || ' %'
          OR public.normalizar_nombre_texto(candidato.full_name) LIKE pe.nombre_normalizado || ' %'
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
  'Importa el padrón de senadores a politicians en una sola transacción. Idempotente por parl_id y devuelve candidatosDuplicados en vez de crear políticos que coincidan por nombre con uno manual sin vincular.';
