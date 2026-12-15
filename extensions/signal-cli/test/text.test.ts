import assert from "node:assert/strict";
import { test } from "node:test";
import type { Conversation } from "../src/api.ts";
import {
  ago,
  attachmentLabel,
  conversationPreview,
  day,
  dayLabel,
  escapeMarkdown,
  formatBytes,
  messagePreview,
  signalDesktopUrl,
  snippet,
  tildePath,
  when,
} from "../src/lib/text.ts";
import { attachment } from "./helpers.ts";

test("messagePreview prefers deleted, then text, then sticker, then attachments", () => {
  const base = { body: null, attachments: [], sticker: false, deleted: false };
  assert.equal(messagePreview({ ...base, body: "x", deleted: true }), "This message was deleted");
  assert.equal(messagePreview({ ...base, body: "  two\n lines " }), "two lines");
  assert.equal(messagePreview({ ...base, body: "   ", sticker: true }), "Sticker");
  assert.equal(
    messagePreview({
      ...base,
      attachments: [attachment(), attachment({ contentType: "application/pdf", filename: "cv.pdf" })],
    }),
    "📷 Photo, 📎 cv.pdf",
  );
  assert.equal(messagePreview(base), "");
});

test("attachmentLabel by content type", () => {
  assert.equal(attachmentLabel(attachment({ contentType: "video/mp4" })), "🎬 Video");
  assert.equal(attachmentLabel(attachment({ contentType: "audio/aac" })), "🎤 Audio");
  assert.equal(attachmentLabel(attachment({ contentType: "application/zip", filename: null })), "📎 File");
});

test("conversationPreview prefixes the author in groups and You for own messages", () => {
  const conv = {
    type: "group",
    lastBody: "hello",
    lastAttachments: null,
    lastSticker: 0,
    lastDeleted: 0,
    lastAuthor: "Bob",
    lastOutgoing: 0,
  } as unknown as Conversation;
  assert.equal(conversationPreview(conv), "Bob: hello");
  assert.equal(conversationPreview({ ...conv, type: "direct", lastOutgoing: 1 }), "You: hello");
  assert.equal(
    conversationPreview({ ...conv, type: "direct", lastBody: null, lastAttachments: JSON.stringify([attachment()]) }),
    "📷 Photo",
  );
});

test("escapeMarkdown escapes markdown syntax", () => {
  assert.equal(
    escapeMarkdown("*bold* _it_ `code` # [x](y) a|b"),
    "\\*bold\\* \\_it\\_ \\`code\\` \\# \\[x\\](y) a\\|b",
  );
});

test("formatBytes", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
});

test("snippet flattens whitespace and truncates", () => {
  assert.equal(snippet("a\n  b"), "a b");
  assert.equal(snippet("x".repeat(50), 10), `${"x".repeat(9)}…`);
});

test("dayLabel relative to now", () => {
  const now = new Date(2026, 11, 15, 12, 0).getTime();
  assert.equal(dayLabel(new Date(2026, 11, 15, 0, 5).getTime(), now), "Today");
  assert.equal(dayLabel(new Date(2026, 11, 14, 23, 59).getTime(), now), "Yesterday");
  const weekday = new Date(2026, 11, 11).toLocaleDateString(undefined, { weekday: "long" });
  assert.equal(dayLabel(new Date(2026, 11, 11).getTime(), now), weekday);
  assert.doesNotMatch(dayLabel(new Date(2026, 10, 1).getTime(), now), /2026/); // same year: no year
  assert.match(dayLabel(new Date(2025, 10, 1).getTime(), now), /2025/);
});

test("ago, when and day", () => {
  const now = 1_765_000_000_000;
  assert.equal(ago(null, now), "never");
  assert.equal(ago(now - 10_000, now), "just now");
  assert.equal(ago(now - 5 * 60_000, now), "5 min ago");
  assert.equal(ago(now - 3 * 3_600_000, now), "3 h ago");
  assert.equal(ago(now - 5 * 86_400_000, now), new Date(now - 5 * 86_400_000).toLocaleDateString());
  assert.equal(when(undefined), "never");
  assert.equal(day(null), "unknown");
});

test("signalDesktopUrl only for direct chats with a number", () => {
  assert.equal(signalDesktopUrl({ type: "direct", number: "+4911111111" }), "sgnl://signal.me/#p/+4911111111");
  assert.equal(signalDesktopUrl({ type: "direct", number: null }), undefined);
  assert.equal(signalDesktopUrl({ type: "group", number: "+4911111111" }), undefined);
});

test("tildePath shortens paths under the home folder only", () => {
  assert.equal(tildePath("/Users/a/.config/x.json", "/Users/a"), "~/.config/x.json");
  assert.equal(tildePath("/Users/a", "/Users/a"), "~");
  assert.equal(tildePath("/Users/ab/x", "/Users/a"), "/Users/ab/x");
  assert.equal(tildePath("/opt/x", "/Users/a"), "/opt/x");
});
