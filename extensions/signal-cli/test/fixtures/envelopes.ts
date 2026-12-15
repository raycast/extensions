// Realistic signal-cli envelopes, one per kind the extension handles or deliberately ignores.
// test/contract/schemas.test.ts validates every export of ENVELOPES against signal-cli's own
// message-envelope.schema.json, so these stay true to what `signal-cli -o json receive` prints.
// signal-cli leaves out empty fields rather than printing null.
import type { JsonEnvelope } from "../../src/signal/ingest.ts";

export const SELF = { number: "+4900000000", uuid: "00000000-0000-4000-8000-000000000000" };
export const ALICE = { number: "+4911111111", uuid: "11111111-1111-4111-8111-111111111111", name: "Alice" };
export const BOB = { number: "+4922222222", uuid: "22222222-2222-4222-8222-222222222222", name: "Bob" };
export const GROUP = { id: "Pmpi+EfPWmsxiomLe9Nx2XF9HOE483p6iKiFj65iMwI=", name: "Friends" };

/** Envelope fields signal-cli always prints. */
function envelope(
  from: { number: string; uuid: string; name?: string },
  timestamp: number,
  rest: object,
): JsonEnvelope {
  return {
    source: from.number,
    sourceNumber: from.number,
    sourceUuid: from.uuid,
    sourceName: from.name ?? "",
    sourceDevice: 1,
    timestamp,
    serverReceivedTimestamp: timestamp + 100,
    serverDeliveredTimestamp: timestamp + 200,
    isUnidentifiedSender: from !== SELF,
    ...rest,
  } as JsonEnvelope;
}

const group = { groupId: GROUP.id, groupName: GROUP.name, revision: 7, type: "DELIVER" };

export const text = envelope(ALICE, 1000, {
  dataMessage: { timestamp: 1000, message: "Hallo!", expiresInSeconds: 0, viewOnce: false },
});

export const photo = envelope(ALICE, 1100, {
  dataMessage: {
    timestamp: 1100,
    expiresInSeconds: 0,
    viewOnce: false,
    attachments: [
      {
        contentType: "image/jpeg",
        filename: "IMG_0001.jpg",
        id: "kz9Hb2xqTj1c.jpg",
        size: 284_112,
        width: 1536,
        height: 2048,
        uploadTimestamp: 1090,
        isVoiceNote: false,
      },
    ],
  },
});

export const sticker = envelope(ALICE, 1200, {
  dataMessage: {
    timestamp: 1200,
    expiresInSeconds: 0,
    viewOnce: false,
    sticker: { packId: "9acc9e8aba563d26a4994e69263e3b25", stickerId: 3 },
  },
});

export const viewOnce = envelope(ALICE, 1300, {
  dataMessage: {
    timestamp: 1300,
    expiresInSeconds: 0,
    viewOnce: true,
    attachments: [{ contentType: "image/jpeg", id: "once.jpg", size: 1000, isVoiceNote: false }],
  },
});

export const groupText = envelope(BOB, 2000, {
  dataMessage: { timestamp: 2000, message: "Hi all", expiresInSeconds: 0, viewOnce: false, groupInfo: group },
});

export const groupQuoteReply = envelope(BOB, 2100, {
  dataMessage: {
    timestamp: 2100,
    message: "Agreed",
    expiresInSeconds: 0,
    viewOnce: false,
    groupInfo: group,
    quote: {
      id: 2000,
      author: BOB.number,
      authorNumber: BOB.number,
      authorUuid: BOB.uuid,
      text: "Hi all",
      attachments: [],
    },
  },
});

export const groupMention = envelope(BOB, 2200, {
  dataMessage: {
    timestamp: 2200,
    message: "￼ can you check?",
    expiresInSeconds: 0,
    viewOnce: false,
    groupInfo: group,
    mentions: [{ name: ALICE.number, number: ALICE.number, uuid: ALICE.uuid, start: 0, length: 1 }],
  },
});

/** A group change (name, members) without text: no message bubble. */
export const groupUpdate = envelope(BOB, 2300, {
  dataMessage: {
    timestamp: 2300,
    expiresInSeconds: 0,
    viewOnce: false,
    groupInfo: { ...group, revision: 8, type: "UPDATE" },
  },
});

export const reaction = envelope(BOB, 3000, {
  dataMessage: {
    timestamp: 3000,
    expiresInSeconds: 0,
    viewOnce: false,
    reaction: {
      emoji: "👍",
      targetAuthor: ALICE.number,
      targetAuthorNumber: ALICE.number,
      targetAuthorUuid: ALICE.uuid,
      targetSentTimestamp: 1000,
      isRemove: false,
    },
  },
});

export const reactionRemoved = envelope(BOB, 3100, {
  dataMessage: {
    timestamp: 3100,
    expiresInSeconds: 0,
    viewOnce: false,
    reaction: {
      emoji: "👍",
      targetAuthor: ALICE.number,
      targetAuthorNumber: ALICE.number,
      targetAuthorUuid: ALICE.uuid,
      targetSentTimestamp: 1000,
      isRemove: true,
    },
  },
});

/** A reaction to a message this device never received. */
export const reactionToUnknown = envelope(BOB, 3200, {
  dataMessage: {
    timestamp: 3200,
    expiresInSeconds: 0,
    viewOnce: false,
    reaction: {
      emoji: "❤️",
      targetAuthorNumber: ALICE.number,
      targetAuthorUuid: ALICE.uuid,
      targetSentTimestamp: 42,
      isRemove: false,
    },
  },
});

export const edit = envelope(ALICE, 4000, {
  editMessage: {
    targetSentTimestamp: 1000,
    dataMessage: { timestamp: 4000, message: "Hallo, edited", expiresInSeconds: 0, viewOnce: false },
  },
});

export const editOfUnknown = envelope(ALICE, 4100, {
  editMessage: {
    targetSentTimestamp: 42,
    dataMessage: { timestamp: 4100, message: "edit of a message we never saw", expiresInSeconds: 0, viewOnce: false },
  },
});

export const remoteDelete = envelope(ALICE, 4200, {
  dataMessage: {
    timestamp: 4200,
    expiresInSeconds: 0,
    viewOnce: false,
    remoteDelete: { targetTimestamp: 1100, timestamp: 4200 },
  },
});

export const expiring = envelope(ALICE, 4300, {
  dataMessage: { timestamp: 4300, message: "This disappears", expiresInSeconds: 60, viewOnce: false },
});

/** A message we sent to Alice from the phone, synced to this device. */
export const syncSent = envelope(SELF, 5000, {
  syncMessage: {
    sentMessage: {
      destination: ALICE.number,
      destinationNumber: ALICE.number,
      destinationUuid: ALICE.uuid,
      timestamp: 5000,
      message: "Sent from my phone",
      expiresInSeconds: 0,
      viewOnce: false,
    },
  },
});

/** Alice's message 1000 was read on another of our devices. */
export const syncRead = envelope(SELF, 5100, {
  syncMessage: {
    readMessages: [{ sender: ALICE.number, senderNumber: ALICE.number, senderUuid: ALICE.uuid, timestamp: 1000 }],
  },
});

export const deliveryReceipt = envelope(ALICE, 6000, {
  receiptMessage: { when: 6000, isDelivery: true, isRead: false, isViewed: false, timestamps: [5000] },
});

export const readReceipt = envelope(ALICE, 6100, {
  receiptMessage: { when: 6100, isDelivery: false, isRead: true, isViewed: false, timestamps: [5000] },
});

/** A late delivery receipt after the read receipt; must not downgrade the status. */
export const lateDeliveryReceipt = envelope(ALICE, 6200, {
  receiptMessage: { when: 6200, isDelivery: true, isRead: false, isViewed: false, timestamps: [5000] },
});

export const receiptForUnknown = envelope(ALICE, 6300, {
  receiptMessage: { when: 6300, isDelivery: false, isRead: true, isViewed: false, timestamps: [42] },
});

// Envelopes the extension deliberately ignores.
export const typing = envelope(ALICE, 7000, { typingMessage: { action: "STARTED", timestamp: 7000 } });
export const call = envelope(ALICE, 7100, { callMessage: { offerMessage: { id: 123, type: "AUDIO_CALL" } } });
export const story = envelope(ALICE, 7200, {
  storyMessage: { allowsReplies: true, textAttachment: { text: "A story" } },
});

export const ENVELOPES: Record<string, JsonEnvelope> = {
  text,
  photo,
  sticker,
  viewOnce,
  groupText,
  groupQuoteReply,
  groupMention,
  groupUpdate,
  reaction,
  reactionRemoved,
  reactionToUnknown,
  edit,
  editOfUnknown,
  remoteDelete,
  expiring,
  syncSent,
  syncRead,
  deliveryReceipt,
  readReceipt,
  lateDeliveryReceipt,
  receiptForUnknown,
  typing,
  call,
  story,
};
