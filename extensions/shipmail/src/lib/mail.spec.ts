import { describe, expect, test } from "bun:test";

import { groupMessages, inboxSelection, survivingConversationId, type MessageSummary } from "./mail";

const mailbox = { id: "mbx_1", email: "support@acme.test" };

function summary(overrides: Partial<MessageSummary> & Pick<MessageSummary, "id">): MessageSummary {
  return {
    conversationId: "conv_1",
    subject: "Hello",
    senderName: null,
    senderEmail: "jane@client.test",
    date: "2026-11-30T10:00:00Z",
    unread: false,
    inInbox: true,
    ...overrides,
  };
}

describe("groupMessages", () => {
  test("keeps messages without a conversation apart, even on one provider thread", () => {
    const items = groupMessages(mailbox, "fld_inbox", [
      summary({ id: "eml_1", conversationId: null }),
      summary({ id: "eml_2", conversationId: null }),
    ]);
    expect(items.map((item) => item.inbox)).toEqual([
      { folderId: "fld_inbox", messageIds: ["eml_1"] },
      { folderId: "fld_inbox", messageIds: ["eml_2"] },
    ]);
    expect(items.map((item) => [item.conversationId, item.messageId])).toEqual([
      [null, "eml_1"],
      [null, "eml_2"],
    ]);
  });

  test("names a conversation after its newest message and acts only on its Inbox messages", () => {
    const [item, ...rest] = groupMessages(mailbox, "fld_inbox", [
      summary({ id: "eml_old", date: "2026-11-29T10:00:00Z", unread: true }),
      summary({ id: "eml_sent", subject: "Re: Hello", date: "2026-11-30T12:00:00Z", inInbox: false }),
    ]);
    expect(rest).toEqual([]);
    expect(item?.subject).toBe("Re: Hello");
    expect(item?.inbox).toEqual({ folderId: "fld_inbox", messageIds: ["eml_old"] });
    expect(item?.unread).toBe(true);
  });

  test("leaves out conversations shown elsewhere and lists none from a search hit outside the Inbox", () => {
    const items = groupMessages(
      mailbox,
      "fld_inbox",
      [
        summary({ id: "eml_1", conversationId: "conv_needs_you" }),
        summary({ id: "eml_2", conversationId: "conv_sent", inInbox: false }),
      ],
      { exclude: new Set(["conv_needs_you"]) },
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.inbox).toEqual({ folderId: "fld_inbox", messageIds: [] });
  });
});

describe("inboxSelection", () => {
  test("selects the conversation's messages in the Inbox folder", () => {
    const messages = [
      { id: "eml_1", folder_ids: ["fld_inbox"], conversation_id: "conv_1" },
      { id: "eml_2", folder_ids: ["fld_sent"], conversation_id: "conv_1" },
    ];
    expect(inboxSelection(messages, "fld_inbox", "conv_1")).toEqual({ folderId: "fld_inbox", messageIds: ["eml_1"] });
    expect(inboxSelection(messages, null, "conv_1")).toEqual({ folderId: null, messageIds: [] });
  });

  test("leaves out an Inbox message of no conversation or of another one", () => {
    const messages = [
      { id: "eml_1", folder_ids: ["fld_inbox"], conversation_id: "conv_1" },
      { id: "eml_candidate", folder_ids: ["fld_inbox"], conversation_id: null },
      { id: "eml_other", folder_ids: ["fld_inbox"], conversation_id: "conv_2" },
    ];
    expect(inboxSelection(messages, "fld_inbox", "conv_1")).toEqual({ folderId: "fld_inbox", messageIds: ["eml_1"] });
  });
});

describe("survivingConversationId", () => {
  test("selects the survivor's Inbox messages after the requested conversation was merged into it", () => {
    const thread = { conversation_id: "conv_survivor" };
    const messages = [
      { id: "eml_1", folder_ids: ["fld_inbox"], conversation_id: "conv_survivor" },
      { id: "eml_2", folder_ids: ["fld_inbox"], conversation_id: "conv_survivor" },
    ];
    const current = survivingConversationId(thread, "conv_merged");
    expect(current).toBe("conv_survivor");
    expect(inboxSelection(messages, "fld_inbox", current).messageIds).toEqual(["eml_1", "eml_2"]);
  });

  test("keeps the requested ID when the thread has no conversation", () => {
    expect(survivingConversationId({ conversation_id: null }, "conv_1")).toBe("conv_1");
  });
});
