CREATE TABLE "teacher_phones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"teacher_id" uuid NOT NULL,
	"original_number" varchar(40) NOT NULL,
	"normalized_number" varchar(16) NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "incident_responses" ADD COLUMN "association_source" varchar(20) DEFAULT 'automatic' NOT NULL;--> statement-breakpoint
ALTER TABLE "teacher_phones" ADD CONSTRAINT "teacher_phones_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "teacher_phones_teacher_idx" ON "teacher_phones" USING btree ("teacher_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_phones_active_number_uq" ON "teacher_phones" USING btree ("normalized_number") WHERE "teacher_phones"."active" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "teacher_phones_active_primary_uq" ON "teacher_phones" USING btree ("teacher_id") WHERE "teacher_phones"."active" = true AND "teacher_phones"."is_primary" = true;