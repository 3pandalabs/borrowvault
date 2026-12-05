CREATE TABLE IF NOT EXISTS "listing_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"society_id" uuid NOT NULL,
	"category" text,
	"q" text,
	"kind" "listing_kind",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wanted_offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wanted_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"listing_id" uuid,
	"message" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wanted_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"society_id" uuid NOT NULL,
	"requester_id" uuid NOT NULL,
	"kind" "listing_kind" NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"needed_from" timestamp with time zone,
	"needed_until" timestamp with time zone,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wanted_status" CHECK ("wanted_requests"."status" in ('open', 'fulfilled', 'closed'))
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_alerts" ADD CONSTRAINT "listing_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "listing_alerts" ADD CONSTRAINT "listing_alerts_society_id_societies_id_fk" FOREIGN KEY ("society_id") REFERENCES "public"."societies"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "wanted_offers" ADD CONSTRAINT "wanted_offers_wanted_id_wanted_requests_id_fk" FOREIGN KEY ("wanted_id") REFERENCES "public"."wanted_requests"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "wanted_offers" ADD CONSTRAINT "wanted_offers_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "wanted_offers" ADD CONSTRAINT "wanted_offers_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "wanted_requests" ADD CONSTRAINT "wanted_requests_society_id_societies_id_fk" FOREIGN KEY ("society_id") REFERENCES "public"."societies"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "wanted_requests" ADD CONSTRAINT "wanted_requests_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_alerts_society" ON "listing_alerts" USING btree ("society_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "listing_alerts_user" ON "listing_alerts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "wanted_offers_one_per_owner" ON "wanted_offers" USING btree ("wanted_id","owner_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wanted_offers_owner" ON "wanted_offers" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wanted_society_status" ON "wanted_requests" USING btree ("society_id","status","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "wanted_requester" ON "wanted_requests" USING btree ("requester_id");