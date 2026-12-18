import { display, displayAddress, label, readPath } from "./forms";
import { literal, plainText, structuredMarkdown } from "./review";
import type { Values } from "./types";

export function messageTitle(record: Values, template = false): string {
  const text = readPath(record, "text.body") ?? record.text;
  return (
    display(template ? record.name || record.slug : record.subject) ||
    (typeof text === "string" ? text.replace(/\s+/g, " ").slice(0, 100) : "") ||
    (record.kind ? label(display(record.kind)) : "") ||
    displayAddress(record.to) ||
    (template ? "Untitled Template" : "Message")
  );
}

export function formattedDate(value: unknown): string {
  const date = new Date(display(value));
  return Number.isNaN(date.getTime()) ? "Unavailable" : date.toLocaleString();
}

export function contentMarkdown(record: Values, template = false): string {
  const sections = [`# ${plainText(template ? messageTitle(record, true) : record.subject || "Message")}`];
  if (template && record.description) sections.push(plainText(record.description));
  const text = readPath(record, "text.body") ?? record.text;
  if (text) sections.push(plainText(typeof text === "object" ? readPath(text, "body") : text));
  if (record.html) sections.push(`## HTML Source\n\n${literal(record.html)}`);
  for (const key of [
    "template",
    "image",
    "video",
    "audio",
    "sticker",
    "document",
    "location",
    "contact_cards",
    "interactive",
    "rich_link",
    "error",
    "last_error",
  ]) {
    if (record[key] != null) sections.push(`## ${label(key)}\n\n${structuredMarkdown(record[key])}`);
  }
  if (template) {
    if (Array.isArray(record.available_languages) && record.available_languages.length)
      sections.push(
        `## Available Languages\n\n${record.available_languages.map((language) => `- ${plainText(language)}`).join("\n")}`,
      );
    // Template reads describe availability; they do not contain rendered version content.
    if (!text && !record.html)
      sections.push(
        record.status === "active"
          ? "Choose Use Template to set the recipient and variables. Preview the template content in Bird."
          : "Preview and manage this template in Bird. It must be active before you can send it.",
      );
  } else if (sections.length === 1) sections.push("No message content was returned.");
  return sections.join("\n\n");
}

export function conversationTitle(record: Values): string {
  return display(readPath(record, "recipient.phone_number")) || `Conversation ${display(record.id).slice(-8)}`;
}

export function conversationMarkdown(record: Values): string {
  const sections = [`# ${plainText(conversationTitle(record))}`];
  sections.push(
    record.status === "open"
      ? "This conversation is open for replies."
      : "The customer must reopen this conversation before you can reply.",
  );
  if (record.closed_reason) sections.push(`**Closed reason:** ${plainText(label(display(record.closed_reason)))}`);
  if (Array.isArray(record.supported_content_kinds) && record.supported_content_kinds.length)
    sections.push(
      `## Supported Messages\n\n${record.supported_content_kinds.map((kind) => `- ${plainText(label(display(kind)))}`).join("\n")}`,
    );
  return sections.join("\n\n");
}

export function isSMSCapacityTest(channel: string, result: Values): boolean {
  return channel === "sms" && typeof result.to === "string" && /^\+15005551\d{3}$/.test(result.to);
}
