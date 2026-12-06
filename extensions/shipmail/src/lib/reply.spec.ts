import { describe, expect, test } from "bun:test";
import type { InboxFullMessage } from "shipmail";

import { replySource } from "./reply";

const mailbox = { id: "mbx_1", email: "support@acme.test" };

type ReplyMessage = Pick<InboxFullMessage, "id" | "from" | "to" | "reply_to" | "received_at">;

function message(id: string, from: string, overrides: Partial<ReplyMessage> = {}): ReplyMessage {
  return {
    id,
    from: [{ name: null, email: from }],
    to: [{ name: null, email: mailbox.email }],
    reply_to: null,
    received_at: "2026-11-30T10:00:00Z",
    ...overrides,
  };
}

describe("replySource", () => {
  const self = [mailbox.email, "sales@acme.test"];

  test("answers Reply-To before From", () => {
    const replied = message("eml_1", "jane@client.test", {
      reply_to: [{ name: null, email: "tickets@client.test" }],
    });
    expect(replySource([replied], self)).toEqual({ messageId: "eml_1", recipients: ["tickets@client.test"] });
  });

  test("answers one Reply-To address, the first that is not the mailbox's own", () => {
    const replied = message("eml_1", "jane@client.test", {
      reply_to: [
        { name: null, email: "support@acme.test" },
        { name: null, email: "tickets@client.test" },
        { name: null, email: "audit@client.test" },
      ],
    });
    expect(replySource([replied], self)).toEqual({ messageId: "eml_1", recipients: ["tickets@client.test"] });
  });

  test("answers the newest inbound message, even when a Sent copy is newer", () => {
    const inbound = message("eml_in", "jane@client.test", { received_at: "2026-11-30T09:00:00Z" });
    const fromAlias = message("eml_sent", "Sales@acme.test", {
      to: [{ name: null, email: "jane@client.test" }],
      received_at: "2026-11-30T11:00:00Z",
    });
    expect(replySource([fromAlias, inbound], self)).toEqual({ messageId: "eml_in", recipients: ["jane@client.test"] });
  });

  test("never prefills the mailbox's own addresses from Reply-To", () => {
    const toSelf = message("eml_1", "jane@client.test", {
      reply_to: [
        { name: null, email: "SUPPORT@acme.test" },
        { name: null, email: "sales@acme.test" },
      ],
    });
    expect(replySource([toSelf], self)).toEqual({ messageId: "eml_1", recipients: [] });
  });

  test("answers the recipients of the newest message when the mailbox sent every one", () => {
    const sent = message("eml_sent", mailbox.email, {
      to: [
        { name: null, email: "jane@client.test" },
        { name: null, email: "sales@acme.test" },
        { name: null, email: "JANE@client.test" },
      ],
    });
    expect(replySource([sent], self)).toEqual({ messageId: "eml_sent", recipients: ["jane@client.test"] });
  });

  test("has no source in an empty conversation", () => {
    expect(replySource([], self)).toEqual({ messageId: null, recipients: [] });
  });
});
