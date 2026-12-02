CREATE TYPE "public"."incident_origin" AS ENUM('importacion', 'manual', 'api');--> statement-breakpoint
CREATE TYPE "public"."incident_time_event_type" AS ENUM('creacion', 'asignacion', 'inicio', 'pausa', 'reanudacion', 'resolucion', 'cierre', 'reapertura', 'nota');--> statement-breakpoint
CREATE TYPE "public"."requester_kind" AS ENUM('docente', 'estudiante', 'otra_area', 'ti', 'desconocido');--> statement-breakpoint
CREATE TABLE "incident_corrections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"time_event_id" uuid,
	"field" varchar(80) NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"reason" text DEFAULT '' NOT NULL,
	"actor_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incident_students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"is_requester" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "incident_time_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"incident_id" uuid NOT NULL,
	"event_type" "incident_time_event_type" NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"actor_id" uuid,
	"from_status" "incident_status",
	"to_status" "incident_status",
	"note" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" varchar(180) NOT NULL,
	"normalized_name" varchar(180) NOT NULL,
	"email" varchar(254),
	"code" varchar(40),
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "requester_kind" "requester_kind";--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "origin" "incident_origin" DEFAULT 'importacion' NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "first_response_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "attention_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "closed_at" timestamp with time zone;--> statement-breakpoint
-- Relleno aditivo de filas existentes: no altera mensajes ni resultados del clasificador.
UPDATE "incidents" SET "origin" = 'manual' WHERE "channel" = 'manual';--> statement-breakpoint
UPDATE "incidents" SET "requester_kind" = 'docente' WHERE "teacher_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "incident_corrections" ADD CONSTRAINT "incident_corrections_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_corrections" ADD CONSTRAINT "incident_corrections_time_event_id_incident_time_events_id_fk" FOREIGN KEY ("time_event_id") REFERENCES "public"."incident_time_events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_corrections" ADD CONSTRAINT "incident_corrections_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_students" ADD CONSTRAINT "incident_students_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_students" ADD CONSTRAINT "incident_students_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_time_events" ADD CONSTRAINT "incident_time_events_incident_id_incidents_id_fk" FOREIGN KEY ("incident_id") REFERENCES "public"."incidents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_time_events" ADD CONSTRAINT "incident_time_events_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "incident_corrections_incident_idx" ON "incident_corrections" USING btree ("incident_id","created_at");--> statement-breakpoint
CREATE INDEX "incident_corrections_event_idx" ON "incident_corrections" USING btree ("time_event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "incident_students_unique" ON "incident_students" USING btree ("incident_id","student_id");--> statement-breakpoint
CREATE INDEX "incident_students_incident_idx" ON "incident_students" USING btree ("incident_id");--> statement-breakpoint
CREATE INDEX "incident_students_student_idx" ON "incident_students" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "incident_time_events_incident_idx" ON "incident_time_events" USING btree ("incident_id","occurred_at");--> statement-breakpoint
CREATE INDEX "incident_time_events_type_idx" ON "incident_time_events" USING btree ("event_type");--> statement-breakpoint
CREATE INDEX "students_name_idx" ON "students" USING btree ("normalized_name");--> statement-breakpoint
CREATE INDEX "students_email_idx" ON "students" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "students_code_uq" ON "students" USING btree ("code");--> statement-breakpoint
CREATE INDEX "students_active_idx" ON "students" USING btree ("active");--> statement-breakpoint
CREATE INDEX "incidents_status_date_idx" ON "incidents" USING btree ("status","incident_date");--> statement-breakpoint
CREATE INDEX "incidents_request_type_date_idx" ON "incidents" USING btree ("request_type","incident_date");--> statement-breakpoint
CREATE INDEX "incidents_resolved_idx" ON "incidents" USING btree ("resolved_at");