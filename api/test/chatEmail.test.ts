import { beforeEach, describe, expect, it, vi } from "vitest";

// Chat email notices (api/ROUTES.md "Chat email notices"): who gets one, the
// 45-min throttle, wording per country, and fire-and-forget failure handling.
// The db side (chat/emailThrottle.ts) is an in-memory fake; its SQL is asserted.
vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://nobody:nothing@127.0.0.1:1/none",
    JWT_SECRET: "test-secret-test-secret-test-secret",
    R2_ACCOUNT_ID: "test",
    R2_ACCESS_KEY_ID: "test",
    R2_SECRET_ACCESS_KEY: "test",
    R2_ENDPOINT: "https://r2.invalid",
    WEB_ORIGIN: "https://borrowvault.example",
  });
});

const OWNER = "11111111-1111-4111-8111-111111111111";
const BORROWER = "22222222-2222-4222-8222-222222222222";
const SOCIETY = "55555555-5555-4555-8555-555555555555";
const LISTING = "66666666-6666-4666-8666-666666666666";
const CONV = "88888888-8888-4888-8888-888888888888";

const s = vi.hoisted(() => ({
  emails: new Map<string, string>(),
  lastSent: new Map<string, number>(),
  now: 0,
  country: "IN" as "IN" | "US",
  mailThrows: false,
  sent: [] as { to: string; subject: string; text: string; html: string }[],
}));

vi.mock("../src/chat/emailThrottle.js", async () => {
  const actual = await vi.importActual<typeof import("../src/chat/emailThrottle.js")>("../src/chat/emailThrottle.js");
  return {
    CHAT_EMAIL_THROTTLE_MINUTES: actual.CHAT_EMAIL_THROTTLE_MINUTES,
    claimChatEmailSlotQuery: actual.claimChatEmailSlotQuery,
    chatEmailRecipient: vi.fn(async (id: string) => s.emails.get(id) ?? null),
    // Mirrors the SQL: claim when no row, or the row is older than the window.
    claimChatEmailSlot: vi.fn(async (cid: string, uid: string) => {
      const k = `${cid}:${uid}`;
      const prev = s.lastSent.get(k);
      if (prev !== undefined && s.now - prev < actual.CHAT_EMAIL_THROTTLE_MINUTES * 60_000) return false;
      s.lastSent.set(k, s.now);
      return true;
    }),
  };
});

vi.mock("../src/lib/mailer.js", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/mailer.js")>("../src/lib/mailer.js");
  return {
    ...actual,
    sendMail: vi.fn(async (msgs: { to: string; subject: string; text: string; html: string }[]) => {
      if (s.mailThrows) throw new Error("smtp down");
      s.sent.push(...msgs);
      return { delivered: msgs.length, failed: 0, skipped: 0 };
    }),
  };
});

vi.mock("../src/lib/societyRegion.js", async () => {
  const { regionFor } = await vi.importActual<typeof import("../src/lib/region.js")>("../src/lib/region.js");
  return { regionOfSociety: vi.fn(async () => regionFor(s.country)) };
});

vi.mock("../src/chat/store.js", () => ({
  findListing: async () => ({ id: LISTING, societyId: SOCIETY, ownerId: OWNER, title: "Bosch drill", status: "active", photoKeys: [] }),
  userNames: async (ids: string[]) => new Map(ids.map((i) => [i, i === OWNER ? "Asha" : "Ravi"])),
}));

const conv = { id: CONV, listingId: LISTING, societyId: SOCIETY, ownerId: OWNER, borrowerId: BORROWER };

beforeEach(() => {
  s.emails = new Map([
    [OWNER, "owner@example.com"],
    [BORROWER, "borrower@example.com"],
  ]);
  s.lastSent = new Map();
  s.now = 1_000_000_000;
  s.country = "IN";
  s.mailThrows = false;
  s.sent = [];
});

const notify = async (senderId: string, body = "Is it free on Saturday?") => {
  const { notifyNewMessageByEmail } = await import("../src/chat/email.js");
  await notifyNewMessageByEmail(conv, { senderId, body });
};

describe("chat email notices", () => {
  it("emails only the other participant, with a reply link and the preview", async () => {
    await notify(BORROWER);
    expect(s.sent).toHaveLength(1);
    const m = s.sent[0]!;
    expect(m.to).toBe("owner@example.com");
    expect(m.subject).toBe("New message from Ravi");
    expect(m.text).toContain('Ravi sent you a message about "Bosch drill" on BorrowVault: "Is it free on Saturday?"');
    expect(m.text).toContain(`https://borrowvault.example/messages/${CONV}`);
    expect(m.text).toContain("neighbour");
    await notify(OWNER, "Yes");
    expect(s.sent.map((x) => x.to)).toEqual(["owner@example.com", "borrower@example.com"]);
  });

  it("uses US wording for a US society", async () => {
    s.country = "US";
    await notify(BORROWER);
    expect(s.sent[0]!.text).toContain("neighbor");
    expect(s.sent[0]!.text).not.toContain("neighbour");
  });

  it("throttles to one email per (conversation, recipient) per 45 min", async () => {
    await notify(BORROWER, "one");
    s.now += 10 * 60_000;
    await notify(BORROWER, "two");
    s.now += 34 * 60_000;
    await notify(BORROWER, "three");
    expect(s.sent).toHaveLength(1);
    // The other direction has its own slot.
    await notify(OWNER, "reply");
    expect(s.sent).toHaveLength(2);
    s.now += 2 * 60_000; // 46 min after the first
    await notify(BORROWER, "four");
    expect(s.sent).toHaveLength(3);
    expect(s.sent[2]!.text).toContain('"four"');
  });

  it("skips a deleted account / missing address without claiming the slot", async () => {
    s.emails.delete(OWNER);
    await notify(BORROWER);
    expect(s.sent).toHaveLength(0);
    expect(s.lastSent.size).toBe(0);
  });

  it("never throws when mail fails", async () => {
    s.mailThrows = true;
    await expect(notify(BORROWER)).resolves.toBeUndefined();
  });

  it("escapes the message in the HTML", async () => {
    await notify(BORROWER, "<b>hi</b>");
    expect(s.sent[0]!.html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(s.sent[0]!.html).not.toContain("<b>hi</b>");
  });

  it("claim SQL is one atomic upsert gated on the 45-min window", async () => {
    const { claimChatEmailSlotQuery } = await import("../src/chat/emailThrottle.js");
    const q = claimChatEmailSlotQuery(CONV, OWNER).toSQL();
    expect(q.sql).toMatch(/insert into "chat_email_throttle"/);
    expect(q.sql).toMatch(/on conflict \("conversation_id","user_id"\) do update set "last_sent_at" = now\(\) where "chat_email_throttle"\."last_sent_at" < now\(\) - make_interval\(mins => \$\d+\)/);
    expect(q.sql).toMatch(/returning/);
    expect(q.params).toEqual(expect.arrayContaining([CONV, OWNER, 45]));
  });
});
