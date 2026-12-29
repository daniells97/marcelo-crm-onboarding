CREATE TYPE "public"."lead_magnet_status" AS ENUM('pending', 'running', 'done', 'error');--> statement-breakpoint
CREATE TABLE "lead_magnets" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"location_id" text NOT NULL,
	"status" "lead_magnet_status" DEFAULT 'pending' NOT NULL,
	"content" jsonb,
	"html" text,
	"pdf_url" text,
	"drive_file_id" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "calendar_id" text;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "conferencing_provider" text;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "facebook_page" jsonb;--> statement-breakpoint
ALTER TABLE "lead_magnets" ADD CONSTRAINT "lead_magnets_location_id_locations_location_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("location_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lead_magnets_location_idx" ON "lead_magnets" USING btree ("location_id","created_at");