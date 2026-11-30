CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" varchar(80) NOT NULL,
	"entity" varchar(80) NOT NULL,
	"entity_id" varchar(180),
	"details" jsonb,
	"ip_hash" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_sessions" (
	"token_hash" varchar(64) PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"csrf_token" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_directory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" varchar(180) NOT NULL,
	"normalized_name" varchar(180) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_directory_normalized_name_unique" UNIQUE("normalized_name")
);
--> statement-breakpoint
ALTER TABLE "incident_messages" ADD COLUMN "position" integer;--> statement-breakpoint
ALTER TABLE "incident_responses" ADD COLUMN "association_confidence" varchar(10) DEFAULT 'media' NOT NULL;--> statement-breakpoint
ALTER TABLE "incident_responses" ADD COLUMN "is_uncertain" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "message_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "normalized_message" text;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "conversation_key" varchar(255);--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "confidence_level" varchar(10);--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "confidence_explanation" text;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "suggested_status" varchar(30);--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "solution" text;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "teacher_match" jsonb;--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "message_position" integer;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "password_hash" varchar(255);--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_profiles_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "user_sessions_profile_idx" ON "user_sessions" USING btree ("profile_id");--> statement-breakpoint
CREATE UNIQUE INDEX "incidents_message_hash_uq" ON "incidents" USING btree ("message_hash");--> statement-breakpoint
CREATE INDEX "incidents_normalized_message_idx" ON "incidents" USING btree ("normalized_message");--> statement-breakpoint
CREATE INDEX "incidents_requester_idx" ON "incidents" USING btree ("requester_name");--> statement-breakpoint
CREATE INDEX "incidents_assigned_idx" ON "incidents" USING btree ("assigned_to");