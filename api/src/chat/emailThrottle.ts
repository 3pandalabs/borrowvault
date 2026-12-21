// Database side of chat email notices (api/ROUTES.md "Chat email notices").
// Route and unit tests mock this module (no Postgres in the unit run).

import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { chatEmailThrottle, users } from "../db/schema.js";

export const CHAT_EMAIL_THROTTLE_MINUTES = 45;

/**
 * Atomic claim: inserts the (conversation, recipient) row, or moves it to now()
 * only when the last email is older than the throttle window. Exported
 * separately so a unit test can assert the SQL without a database.
 */
export function claimChatEmailSlotQuery(conversationId: string, userId: string) {
  return db
    .insert(chatEmailThrottle)
    .values({ conversationId, userId })
    .onConflictDoUpdate({
      target: [chatEmailThrottle.conversationId, chatEmailThrottle.userId],
      set: { lastSentAt: sql`now()` },
      setWhere: sql`${chatEmailThrottle.lastSentAt} < now() - make_interval(mins => ${CHAT_EMAIL_THROTTLE_MINUTES})`,
    })
    .returning({ conversationId: chatEmailThrottle.conversationId });
}

/** true = this call may send the email (and the window starts now). */
export async function claimChatEmailSlot(conversationId: string, userId: string): Promise<boolean> {
  const rows = await claimChatEmailSlotQuery(conversationId, userId);
  return rows.length > 0;
}

/** The recipient's address, or null for a deleted (tombstoned) or unknown account. */
export async function chatEmailRecipient(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ email: users.email })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt), eq(users.chatPushEnabled, true)))
    .limit(1);
  return row?.email?.trim() ? row.email : null;
}
