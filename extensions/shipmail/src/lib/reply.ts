import type { InboxEmailHeader, InboxFullMessage } from "shipmail";

import { newestFirst, senderOf } from "./mail";

function addressesOf(headers: readonly InboxEmailHeader[] | null): string[] {
  return (headers ?? []).flatMap((header) => (header.email ? [header.email] : []));
}

export type ReplySource = { readonly messageId: string | null; readonly recipients: readonly string[] };

export function replySource(
  messages: readonly Pick<InboxFullMessage, "id" | "from" | "to" | "reply_to" | "received_at">[],
  selfAddresses: readonly string[],
): ReplySource {
  const self = new Set(selfAddresses.map((address) => address.toLowerCase()));
  const isSelf = (address: string) => self.has(address.toLowerCase());
  const sorted = newestFirst(messages, (message) => message.received_at);
  const inbound = firstInbound(sorted, selfAddresses);
  const source = inbound ?? sorted[0];
  if (!source) return { messageId: null, recipients: [] };
  if (inbound) {
    const replyTo = addressesOf(source.reply_to);
    const recipient = replyTo.length > 0 ? replyTo.find((address) => !isSelf(address)) : addressesOf(source.from)[0];
    return { messageId: source.id, recipients: recipient ? [recipient] : [] };
  }
  const seen = new Set<string>();
  const recipients = addressesOf(source.to).filter((address) => {
    const key = address.toLowerCase();
    if (isSelf(address) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { messageId: source.id, recipients };
}

// `messages` must already be sorted newest first.
export function firstInbound<T extends Pick<InboxFullMessage, "from">>(
  messages: readonly T[],
  selfAddresses: readonly string[],
): T | undefined {
  const self = new Set(selfAddresses.map((address) => address.toLowerCase()));
  return messages.find((message) => {
    const from = senderOf(message).email;
    return from !== null && !self.has(from.toLowerCase());
  });
}
