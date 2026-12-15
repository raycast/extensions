import { NodeHtmlMarkdown } from "node-html-markdown";
import type { InboxFullMessage } from "shipmail";

import { formatDate, newestFirst, senderLabel, senderOf } from "./mail";
import { escapeMarkdown, sanitizeMarkdown } from "./markdown";

const CONVERSATION_MESSAGE_LIMIT = 10;

type MessageParts = Pick<InboxFullMessage, "text_body" | "html_body" | "body_values">;

function partsText(message: MessageParts, parts: InboxFullMessage["text_body"]): string {
  return parts
    .map((part) => message.body_values[part.part_id]?.value ?? "")
    .join("\n\n")
    .trim();
}

const htmlToMarkdown = new NodeHtmlMarkdown({ ignore: ["img", "picture", "svg"] });
// The anchor, table cell and code block translators do not inherit `ignore`.
for (const translators of [
  htmlToMarkdown.translators,
  htmlToMarkdown.aTagTranslators,
  htmlToMarkdown.tableCellTranslators,
  htmlToMarkdown.codeBlockTranslators,
]) {
  translators.set("img", { ignore: true });
}
// Emails lay out their content with tables, and Raycast shows a Markdown table as raw pipes, so
// every table part becomes a plain block.
htmlToMarkdown.translators.set("table,thead,tbody,tfoot,tr,td,th,caption", { surroundingNewlines: 1 });

export function messageBody(message: MessageParts): string {
  const html = partsText(
    message,
    message.html_body.filter((part) => part.type === "text/html"),
  );
  const converted = sanitizeMarkdown(
    htmlToMarkdown
      .translate(html)
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );
  if (converted.length > 0) return converted;
  return escapeMarkdown(
    partsText(
      message,
      message.text_body.filter((part) => part.type === "text/plain"),
    ),
  );
}

type ConversationMessage = Pick<InboxFullMessage, "from" | "received_at" | "text_body" | "html_body" | "body_values">;

function messageMarkdown(message: ConversationMessage): string {
  const sender = senderOf(message);
  return `**${escapeMarkdown(senderLabel(sender.name, sender.email))}** · ${formatDate(message.received_at)}\n\n${messageBody(message)}`;
}

// Raycast opens a Detail at the top, so the newest message comes first.
export function conversationMarkdown(subject: string, messages: readonly ConversationMessage[]): string {
  const sorted = newestFirst(messages, (message) => message.received_at);
  const shown = sorted.slice(0, CONVERSATION_MESSAGE_LIMIT);
  const earlier = sorted.length - shown.length;
  const note =
    earlier > 0
      ? [`_${earlier} earlier ${earlier === 1 ? "message" : "messages"}. Open in Shipmail (⌘O) to read them._`]
      : [];
  return [`# ${escapeMarkdown(subject)}`, ...shown.map(messageMarkdown), ...note].join("\n\n---\n\n");
}
