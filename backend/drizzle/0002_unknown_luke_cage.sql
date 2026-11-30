ALTER TABLE "chat_imports" ADD COLUMN "duplicates_omitted" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_imports" ADD COLUMN "rejected_count" integer DEFAULT 0 NOT NULL;