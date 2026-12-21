import type { ChatMessage } from "./codex-html";

const context =
  /^[\r\n]*# (?:Context from my IDE[^\n]*|Files mentioned by the user:)[\s\S]*?\n(?:## My request(?: for Codex)?:[ \t]*(?:\r?\n)?|(?=# Response annotations:))/i;

function quoted(text: string) {
  return "> " + text.replace(/\r\n?|\n/g, "\n> ");
}

function readItems(json: string): Record<string, unknown>[] | undefined {
  try {
    const items: unknown = JSON.parse(json);
    if (Array.isArray(items) && items.every((item) => item && typeof item === "object")) return items;
  } catch {
    // Keep the original message when a wrapper is incomplete.
  }
}

function questionReply(text: string) {
  const wrapper = /^\s*<send_user_message_question_reply>([\s\S]*?)<\/send_user_message_question_reply>\s*$/.exec(text);
  if (!wrapper) return text;
  const items = readItems(wrapper[1]);
  if (!items?.length) return text;
  const replies = [];
  for (const { question, answer } of items) {
    if (typeof question !== "string" || typeof answer !== "string") return text;
    replies.push(quoted(question), answer);
  }
  return replies.join("\n\n");
}

// Only consume a wrapper at the beginning of a prompt. Users may discuss the format in the question itself.
export function userRequest(raw: string): Pick<ChatMessage, "text" | "annotations"> {
  const text = questionReply(raw.replace(context, ""));
  const wrapper =
    /^[\r\n]*# Response annotations:\s*(?:Each\s+item\s+contains\s+text\s+selected[\s\S]*?)?<response-annotations>\s*(\[[\s\S]*?\])\s*<\/response-annotations>\s*(?:## My request(?: for Codex)?:[ \t]*(?:\r?\n)?|(?=# Files mentioned by the user:)|$)/i.exec(
      text,
    );
  if (!wrapper) return { text };
  const items = readItems(wrapper[1]);
  if (!items) return { text };
  const annotations = [];
  for (const item of items) {
    if (typeof item.text !== "string" && typeof item.annotation !== "string") return { text };
    const quote = typeof item.text === "string" ? item.text : "";
    const comment =
      typeof item.annotation === "string" ? item.annotation : typeof item.comment === "string" ? item.comment : "";
    if (quote.trim() || comment.trim()) annotations.push({ quote, comment });
  }
  const request = text.slice(wrapper[0].length).replace(context, "");
  return annotations.length ? { text: request, annotations } : { text: request };
}

export function assistantText(text: string) {
  if (!text.includes(":codex-annotation{")) return text;
  let fence = "";
  const lines = text.split("\n").map((line) => {
    const delimiter = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (delimiter?.startsWith(fence) && line.trim() === delimiter) fence = "";
      return line;
    }
    if (delimiter) fence = delimiter;
    if (fence || /^(?: {4}|\t)/.test(line)) return line;
    return line.replace(
      /(`+).*?\1|[ \t]*(?<!\\):codex-annotation\{index="[1-9]\d*"(?:[ \t]+id="[^"]*")?\}[ \t]*/g,
      (match, code, offset) => {
        if (code) return match;
        if (offset === 0 || offset + match.length === line.length) return "";
        return match.trim() === match ? "" : " ";
      },
    );
  });
  return lines.join("\n").replace(/^[\r\n]+|[\r\n]+$/g, "");
}

export function markdownMessage({ speaker, text, annotations }: ChatMessage) {
  const parts = [`## ${speaker}`];
  for (const { quote, comment } of annotations ?? []) {
    if (quote.trim()) parts.push(quoted(quote));
    if (comment.trim()) parts.push(comment);
  }
  if (text.trim()) parts.push(text);
  return parts.join("\n\n");
}
