-- =============================================================================
-- Guardia de integridad para guardar_votacion.
--
-- Una votación con totales > 0 no puede guardarse sin votos nominales: el bug
-- de `dipId` vs `dip_id` hacía que jsonb_to_recordset dejara todos los dip_id en
-- NULL y el WHERE los descartara, sin error. Ahora el fallo es ruidoso.
--
-- También conserva la idempotencia por camara_votacion_id y por
-- (votacion_id, dip_id). El ON CONFLICT actualiza la votación y los votos, pero
-- nunca borra los votos existentes.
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
  votos_entrada INT := 0;
  totales_esperados INT := 0;
BEGIN
  IF camara_id IS NULL THEN
    RAISE EXCEPTION 'La votación llegó sin el id oficial de la Cámara';
  END IF;

  votos_entrada := COALESCE(
    jsonb_array_length(COALESCE(datos->'votos', '[]'::jsonb)),
    0
  );
  totales_esperados :=
    COALESCE(NULLIF(datos->'totales'->>'afirmativos', '')::int, 0) +
    COALESCE(NULLIF(datos->'totales'->>'negativos', '')::int, 0) +
    COALESCE(NULLIF(datos->'totales'->>'abstenciones', '')::int, 0) +
    COALESCE(NULLIF(datos->'totales'->>'dispensados', '')::int, 0);

  IF totales_esperados > 0 AND votos_entrada = 0 THEN
    RAISE EXCEPTION
      'La votación % tiene % votos en los totales pero llegó sin votos nominales',
      camara_id, totales_esperados;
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
  'Guarda una votación y sus votos nominales en una transacción. Rechaza totales > 0 sin votos nominales. Idempotente por camara_votacion_id y (votacion_id, dip_id); nunca borra votos existentes al reejecutar.';
