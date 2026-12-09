// node scripts/help-check.mjs: the panda helper picks the right answer, typos
// included, and admits when it has none.
import assert from "node:assert";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const src = new URL("../src/", import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    if (!spec.startsWith("@/")) return next(spec, ctx);
    const url = new URL(spec.slice(2) + ".ts", src);
    return next(existsSync(fileURLToPath(url)) ? url.href : spec, ctx);
  },
});
const { matchTopics } = await import("../src/lib/help/match.ts");
const { TOPICS, STARTERS } = await import("../src/lib/help/topics.ts");

const CASES = {
  "how does borrowvault work": "start",
  "how do I lend my drill": "list",
  "can I borrow a ladder": "borrow",
  "how do I pay the owner": "payment",
  "do I get my deposit back": "deposit",
  "what are the handover photos": "handover",
  "how do I return the item": "return",
  "how do I message the owner": "messages",
  "can I cancel my booking": "cancel",
  "can I offer a gig": "gigs",
  "is it safe": "safety",
  "the item came back damaged": "dispute",
  "how do I join my society": "society",
  "is there a fee": "fees",
  "i forgot my pasword": "login",
  "delete my account": "delete",
  "how do I report a listing": "report",
  "what is the weather in paris": null,
  "asdf qwer": null,
  "": null,
};
let bad = 0;
for (const [q, want] of Object.entries(CASES)) {
  const got = matchTopics(q, TOPICS)[0]?.id ?? null;
  if (got !== want) {
    bad++;
    console.error(`"${q}": wanted ${want}, got ${got}`);
  }
}
assert.equal(new Set(TOPICS.map((t) => t.id)).size, TOPICS.length);
for (const id of STARTERS) assert(TOPICS.some((t) => t.id === id), id);
for (const t of TOPICS) assert.equal(matchTopics(t.q, TOPICS)[0]?.id, t.id, `its own question: ${t.q}`);
assert.equal(bad, 0);
console.log(`ok: ${Object.keys(CASES).length} questions, ${TOPICS.length} topics`);
