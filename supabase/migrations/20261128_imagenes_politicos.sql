-- =============================================================================
-- Imágenes de políticos desde Wikidata, con crédito y trazabilidad.
-- Idempotente: se puede aplicar sobre una base ya poblada sin duplicar nada.
--
-- La foto se enlaza desde Wikimedia Commons (no se re-aloja) y se guarda el
-- Q-ID usado para poder auditar que corresponde a la persona correcta. La
-- licencia concreta vive en image_credit_url, nunca se inventa aquí.
-- =============================================================================

ALTER TABLE "public"."politicians"
  ADD COLUMN IF NOT EXISTS "image_source" TEXT,
  ADD COLUMN IF NOT EXISTS "image_credit_url" TEXT,
  ADD COLUMN IF NOT EXISTS "wikidata_id" TEXT;

COMMENT ON COLUMN "public"."politicians"."image_source" IS
  'Origen de la imagen del político: wikidata | manual | null.';

COMMENT ON COLUMN "public"."politicians"."image_credit_url" IS
  'Página de Wikimedia Commons con el autor y la licencia de la imagen. Requerido para cumplir la atribución.';

COMMENT ON COLUMN "public"."politicians"."wikidata_id" IS
  'Q-ID de Wikidata usado para obtener la imagen. Permite auditar que la foto corresponde a la persona.';

CREATE INDEX IF NOT EXISTS idx_politicians_wikidata ON "public"."politicians" ("wikidata_id")
  WHERE "wikidata_id" IS NOT NULL;
