-- Rollback manual de 0005_students_and_traceability.
-- La migración es aditiva: este script elimina sólo los objetos que creó.
-- No modifica mensajes, canales, categorías ni resultados del clasificador.
-- Ejecutar sólo con autorización y respaldo previo de la base.

BEGIN;

DROP INDEX IF EXISTS "incidents_resolved_idx";
DROP INDEX IF EXISTS "incidents_request_type_date_idx";
DROP INDEX IF EXISTS "incidents_status_date_idx";

ALTER TABLE "incidents" DROP COLUMN IF EXISTS "closed_at";
ALTER TABLE "incidents" DROP COLUMN IF EXISTS "attention_started_at";
ALTER TABLE "incidents" DROP COLUMN IF EXISTS "first_response_at";
ALTER TABLE "incidents" DROP COLUMN IF EXISTS "origin";
ALTER TABLE "incidents" DROP COLUMN IF EXISTS "requester_kind";

-- El orden respeta las claves foráneas: correcciones -> hitos -> vínculo -> estudiantes.
DROP TABLE IF EXISTS "incident_corrections";
DROP TABLE IF EXISTS "incident_time_events";
DROP TABLE IF EXISTS "incident_students";
DROP TABLE IF EXISTS "students";

DROP TYPE IF EXISTS "incident_time_event_type";
DROP TYPE IF EXISTS "incident_origin";
DROP TYPE IF EXISTS "requester_kind";

COMMIT;
