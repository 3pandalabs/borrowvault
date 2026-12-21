// Chat email notices (api/ROUTES.md "Chat email notices"): the other
// participant gets at most one email per conversation per 45 min. Runs
// fire-and-forget after a message is stored, next to the Expo push; never throws.

import { env } from "../env.js";
import { actionMail, sendMail, type Mail } from "../lib/mailer.js";
import { regionOfSociety } from "../lib/societyRegion.js";
import { pushPreview } from "./push.js";
import { CHAT_EMAIL_THROTTLE_MINUTES, chatEmailRecipient, claimChatEmailSlot } from "./emailThrottle.js";
import * as store from "./store.js";

const log = (msg: string) => console.log(`[chat-email] ${msg}`);

export type ChatEmailNotice = {
  senderName: string;
  listingTitle: string;
  body: string;
  conversationId: string;
  /** Country of the conversation's society: wording only (neighbour / neighbor). */
  country: "IN" | "US";
};

export function chatEmailSubject(n: Pick<ChatEmailNotice, "senderName">): string {
  const who = n.senderName.trim();
  return who ? `New message from ${who}` : "New message on BorrowVault";
}

export function chatEmailMail(to: string, n: ChatEmailNotice): Mail {
  const neighbour = n.country === "US" ? "neighbor" : "neighbour";
  const who = n.senderName.trim() || `A ${neighbour}`;
  const about = n.listingTitle.trim() ? ` about "${n.listingTitle.trim()}"` : "";
  const text = `${who} sent you a message${about} on BorrowVault: "${pushPreview(n.body)}"`;
  const footer =
    `You're getting this because a ${neighbour} messaged you on BorrowVault. ` +
    `We email at most once every ${CHAT_EMAIL_THROTTLE_MINUTES} minutes per conversation; open the chat to see everything.`;
  return actionMail(to, chatEmailSubject(n), text, "Reply", `${env.WEB_ORIGIN}/messages/${n.conversationId}`, footer);
}

/** Emails the other participant of `m` (throttled). Admins are never participants. */
export async function notifyNewMessageByEmail(
  c: Pick<store.ConversationRow, "id" | "listingId" | "societyId" | "ownerId" | "borrowerId">,
  m: Pick<store.MessageRow, "senderId" | "body">,
): Promise<void> {
  try {
    const recipientId = m.senderId === c.ownerId ? c.borrowerId : c.ownerId;
    if (recipientId === m.senderId) return;
    const to = await chatEmailRecipient(recipientId);
    if (!to) return; // deleted account or no address
    if (!(await claimChatEmailSlot(c.id, recipientId))) return; // emailed within the window
    const [names, listing, region] = await Promise.all([
      store.userNames([m.senderId]),
      store.findListing(c.listingId),
      regionOfSociety(c.societyId),
    ]);
    await sendMail(
      [
        chatEmailMail(to, {
          senderName: names.get(m.senderId) ?? "",
          listingTitle: listing?.title ?? "",
          body: m.body,
          conversationId: c.id,
          country: region.country,
        }),
      ],
      log,
    );
  } catch (err) {
    log(`notify failed: ${String(err)}`);
  }
}
