import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { entryFromMessage, transcriptWindow } from "../src/lib/transcript.ts";
import { attachment, entry, message } from "./helpers.ts";

const dir = mkdtempSync(join(tmpdir(), "signal-transcript-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const T = new Date(2026, 11, 15, 10, 0).getTime();
const opts = { lineBudget: 12, lineWidth: 40 };
const many = Array.from({ length: 20 }, (_, i) => entry({ at: T + i * 60_000, body: `message ${i}` }));

test("an out-of-range focus renders nothing", () => {
  assert.deepEqual(transcriptWindow([], 0), { markdown: "", start: 0 });
  assert.deepEqual(transcriptWindow(many, 20), { markdown: "", start: 0 });
});

test("the window ends at the focus and fits the line budget", () => {
  const { markdown, start } = transcriptWindow(many, 19, opts);
  assert.ok(start > 0 && start < 19);
  assert.match(markdown, /message 19/);
  assert.doesNotMatch(markdown, new RegExp(`message ${start - 1}\\b`));
  assert.match(markdown, /Earlier messages: ⌘U/);
  assert.doesNotMatch(markdown, /Newer messages/);
});

test("paging back shows the newer-messages hint and keeps the focus last", () => {
  const { markdown } = transcriptWindow(many, 10, opts);
  assert.match(markdown, /message 10\n\n_↓ Newer messages: ⌘D · Latest: ⌘⇧D_$/);
});

test("a short chat fits entirely without hints", () => {
  const { markdown, start } = transcriptWindow(many.slice(0, 2), 1, opts);
  assert.equal(start, 0);
  assert.doesNotMatch(markdown, /⌘U|⌘D/);
});

test("long messages wrap and take more of the budget", () => {
  const long = many.slice(0, 5).map((e, i) => ({ ...e, body: i === 3 ? "word ".repeat(80) : e.body }));
  assert.equal(transcriptWindow(long, 4, opts).start, 4);
});

test("a day heading starts each day", () => {
  const twoDays = [entry({ at: T - 86_400_000, body: "yesterday" }), entry({ at: T, body: "today" })];
  const { markdown } = transcriptWindow(twoDays, 1, { lineBudget: 40, lineWidth: 40 });
  assert.equal(markdown.match(/^###### /gm)?.length, 2);
});

test("outgoing status marks, quotes, reactions and errors", () => {
  const md = (e: Parameters<typeof entry>[0]) =>
    transcriptWindow([entry(e)], 0, { lineBudget: 40, lineWidth: 40 }).markdown;
  assert.match(md({ outgoing: true, status: "read", author: "You" }), /✓✓ read/);
  assert.match(md({ outgoing: true, status: "delivered" }), / · ✓✓ *$/m);
  assert.match(md({ outgoing: true, status: "sending" }), /sending…/);
  assert.match(md({ outgoing: true, status: "failed", error: "no network" }), /not sent[\s\S]*_no network_/);
  assert.doesNotMatch(md({ outgoing: false, status: "read" }), /✓/);
  assert.match(md({ quote: { author: "Bob", text: "original" } }), /\n\n> \*\*Bob:\*\* original\n\nhi/);
  assert.match(
    md({
      reactions: [
        { emoji: "👍", author: "Bob" },
        { emoji: "👍", author: "Carol" },
      ],
    }),
    /_👍 Bob, Carol_/,
  );
  assert.match(md({ deleted: true, body: "secret" }), /_This message was deleted._/);
  assert.match(md({ body: null, sticker: true }), /_Sticker_/);
  assert.match(md({ edited: true }), / · edited/);
});

test("images show inline only when downloaded; markdown in text is escaped", () => {
  const file = join(dir, "photo 1.jpg");
  writeFileSync(file, "jpg");
  const md = (a: ReturnType<typeof attachment>) =>
    transcriptWindow([entry({ body: "*look*", attachments: [a] })], 0, { lineBudget: 40, lineWidth: 40 }).markdown;
  assert.match(md(attachment({ path: file })), /!\[a\.jpg\]\(file:\/\/.*photo%201\.jpg\?raycast-height=140\)/);
  assert.match(md(attachment({ path: join(dir, "missing.jpg") })), /📷 Photo · 2 KB _\(not downloaded\)_/);
  assert.match(md(attachment()), /\\\*look\\\*/);
});

test("entryFromMessage resolves the quoted author from loaded messages", () => {
  const original = message({ sentAt: 1000, authorName: "Bob" });
  const reply = message({ sentAt: 2000, quote: { timestamp: 1000, authorUuid: null, authorNumber: null, text: "q" } });
  const bySentAt = new Map([original, reply].map((m) => [m.sentAt, m]));
  assert.deepEqual(entryFromMessage(reply, bySentAt).quote, { author: "Bob", text: "q" });
  const orphan = message({ quote: { timestamp: 5, authorUuid: null, authorNumber: null, text: null } });
  assert.deepEqual(entryFromMessage(orphan, bySentAt).quote, { author: "Reply", text: "(attachment)" });
  assert.equal(entryFromMessage(message({ editedAt: 3000 }), bySentAt).edited, true);
});
