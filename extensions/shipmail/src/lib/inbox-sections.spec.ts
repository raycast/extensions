import { describe, expect, test } from "bun:test";

import { appendChunk, hasMore, rowCount, sectionsOf, type MailboxChunk } from "./inbox-sections";
import type { MessageSummary, ThreadItem } from "./mail";

const mailbox = { id: "mbx_1", email: "support@acme.test" };

function summary(id: string, conversationId: string | null, date: string, unread = false): MessageSummary {
  return { id, conversationId, subject: "Hi", senderName: null, senderEmail: null, date, unread, inInbox: true };
}

function needsYou(conversationId: string): ThreadItem {
  return {
    key: `${mailbox.id}:${conversationId}`,
    mailbox,
    conversationId,
    messageId: null,
    subject: "Hi",
    senderName: null,
    senderEmail: null,
    date: "2026-11-30T10:00:00Z",
    unread: null,
    inbox: "load",
    attention: { state: "needs_reply", version: 1, followUpAt: null },
  };
}

function chunk(overrides: Partial<MailboxChunk>): MailboxChunk {
  return {
    mailbox,
    inboxFolderId: "fld_inbox",
    needsYou: [],
    messages: [],
    cursors: { threads: null, messages: null },
    ...overrides,
  };
}

describe("inbox sections", () => {
  test("a conversation whose messages span two pages stays one row", () => {
    const first = chunk({
      messages: [summary("eml_2", "conv_1", "2026-11-30T10:00:00Z")],
      cursors: { threads: null, messages: "cur_2" },
    });
    expect(hasMore([first])).toBe(true);
    expect(rowCount(sectionsOf([first], "search"))).toBe(1);
    const both = appendChunk(first, chunk({ messages: [summary("eml_1", "conv_1", "2026-11-29T10:00:00Z")] }));
    expect(hasMore([both])).toBe(false);
    const { inbox } = sectionsOf([both], "search");
    expect(inbox).toHaveLength(1);
    expect(inbox[0]?.inbox).toEqual({ folderId: "fld_inbox", messageIds: ["eml_2", "eml_1"] });
  });

  test("Inbox rows read the conversation's Inbox messages when an action runs", () => {
    const { inbox } = sectionsOf(
      [
        chunk({
          messages: [
            summary("eml_new", "conv_1", "2026-11-30T10:00:00Z"),
            summary("eml_loose", null, "2026-11-29T10:00:00Z"),
          ],
          cursors: { threads: null, messages: "cur_2" },
        }),
      ],
      "inbox",
    );
    expect(inbox.map((row) => row.inbox)).toEqual(["load", { folderId: "fld_inbox", messageIds: ["eml_loose"] }]);
  });

  test("Needs You rows load their Inbox messages and take the read state of the loaded ones", () => {
    const { needsYou: rows, inbox } = sectionsOf(
      [
        chunk({
          needsYou: [needsYou("conv_1")],
          messages: [summary("eml_1", "conv_1", "2026-11-30T10:00:00Z", true)],
        }),
      ],
      "inbox",
    );
    expect(inbox).toEqual([]);
    expect(rows[0]?.inbox).toBe("load");
    expect(rows[0]?.unread).toBe(true);
  });

  test("a Needs You row with no unread message loaded does not claim to be read", () => {
    const { needsYou: rows } = sectionsOf(
      [
        chunk({
          needsYou: [needsYou("conv_1")],
          messages: [summary("eml_1", "conv_1", "2026-11-30T10:00:00Z", false)],
        }),
      ],
      "inbox",
    );
    expect(rows[0]?.unread).toBeNull();
  });
});
