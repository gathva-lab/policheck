-- =============================================================================
-- Importa el padrón de parlamentarios a politicians en una sola transacción.
--
-- Cloudflare Workers limita los subrequests por petición (50 en el plan
-- gratuito). El endpoint anterior hacía tres consultas por senador en serie:
-- 16 senadores × 3 = 48 quedaban justo bajo el límite y el decimoséptimo lo
-- excedía. Esta función concentra toda la importación en un único subrequest.
-- =============================================================================

CREATE OR REPLACE FUNCTION "public"."importar_parlamentarios"()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  creados INT := 0;
  ya_vinculados INT := 0;
  resultado JSONB;
BEGIN
  -- 1. Crear los políticos que faltan, desde el padrón, en un solo INSERT.
  WITH pendientes AS (
    SELECT p.parl_id, p.nombre, p.partido
    FROM "public"."parliamentarians" p
    WHERE p.politician_id IS NULL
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
    RETURNING "parl_id"
  )
  SELECT COUNT(*) INTO creados FROM insertados;

  -- 2. Vincular todos los que quedaron con político, en un solo UPDATE.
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
    'totalPoliticos', (SELECT COUNT(*) FROM "public"."politicians"),
    'sinVincular', (SELECT COUNT(*) FROM "public"."parliamentarians" WHERE politician_id IS NULL)
  ) INTO resultado;

  RETURN resultado;
END;
$$;

REVOKE ALL ON FUNCTION "public"."importar_parlamentarios"() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "public"."importar_parlamentarios"() TO service_role;

COMMENT ON FUNCTION "public"."importar_parlamentarios"() IS
  'Importa el padrón de parlamentarios a politicians en una sola transacción. Existe para no agotar el límite de subrequests de Cloudflare Workers al iterar fila por fila. Idempotente: solo crea los parl_id que faltan y vincula los pendientes.';
