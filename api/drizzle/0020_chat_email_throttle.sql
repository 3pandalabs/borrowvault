-- Hand-written. IDEMPOTENT: runs on every container start.
-- Chat email notices (api/ROUTES.md "Chat email notices"): one row per
-- (conversation, recipient) = when that recipient was last emailed about it.
CREATE TABLE IF NOT EXISTS "chat_email_throttle" (
  "conversation_id" uuid NOT NULL REFERENCES "conversations"("id") ON DELETE CASCADE,
  "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "last_sent_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "chat_email_throttle_pk" PRIMARY KEY ("conversation_id", "user_id")
);
