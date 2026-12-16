import { existsSync } from "node:fs";
import type { Attachment, Message } from "../api";
import { attachmentLabel, dayLabel, escapeMarkdown, formatBytes, timeLabel } from "./text.ts";

/** One message as shown in the transcript pane (stored or still being sent). */
export interface TranscriptEntry {
  author: string;
  outgoing: boolean;
  at: number;
  body: string | null;
  quote: { author: string; text: string } | null;
  attachments: Attachment[];
  sticker: boolean;
  deleted: boolean;
  edited: boolean;
  reactions: { emoji: string; author: string }[];
  status: Message["status"] | "sending" | "failed";
  error?: string;
}

export interface TranscriptOptions {
  /** Rough number of text lines that fit in the detail pane. */
  lineBudget: number;
  /** Rough number of characters per line in the detail pane. */
  lineWidth: number;
}

export const DEFAULT_TRANSCRIPT_OPTIONS: TranscriptOptions = { lineBudget: 18, lineWidth: 46 };

const IMAGE_HEIGHT = 140;
const IMAGE_LINES = 7;

function wrappedLines(text: string, width: number): number {
  return text.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / width)), 0);
}

function estimateLines(e: TranscriptEntry, width: number): number {
  let n = 2; // header + gap
  if (e.quote) n += wrappedLines(e.quote.text, width - 4) + 1;
  if (e.body) n += wrappedLines(e.body, width);
  for (const a of e.attachments) n += a.contentType.startsWith("image/") && a.path ? IMAGE_LINES : 1;
  if (e.reactions.length) n += 1;
  if (e.error) n += 1;
  return n;
}

function statusMark(e: TranscriptEntry): string {
  if (!e.outgoing) return "";
  switch (e.status) {
    case "sending":
      return " · sending…";
    case "failed":
      return " · ⚠️ not sent";
    case "read":
    case "viewed":
      return " · ✓✓ read";
    case "delivered":
      return " · ✓✓";
    default:
      return " · ✓";
  }
}

function attachmentMarkdown(a: Attachment): string {
  const exists = !!a.path && existsSync(a.path);
  if (exists && a.contentType.startsWith("image/")) {
    return `![${escapeMarkdown(a.filename ?? "image")}](${encodeURI(`file://${a.path}`)}?raycast-height=${IMAGE_HEIGHT})`;
  }
  return `${attachmentLabel(a)}${a.size ? ` · ${formatBytes(a.size)}` : ""}${exists ? "" : " _(not downloaded)_"}`;
}

function reactionsLine(reactions: TranscriptEntry["reactions"]): string {
  const byEmoji = new Map<string, string[]>();
  for (const r of reactions) byEmoji.set(r.emoji, [...(byEmoji.get(r.emoji) ?? []), r.author]);
  return [...byEmoji].map(([emoji, authors]) => `${emoji} ${authors.join(", ")}`).join("  ·  ");
}

function entryMarkdown(e: TranscriptEntry): string {
  const header = `**${escapeMarkdown(e.author)}** · ${timeLabel(e.at)}${e.edited ? " · edited" : ""}${statusMark(e)}`;
  const blocks: string[] = [];
  const lines: string[] = [header];
  if (e.quote) {
    // A blockquote swallows the following line unless a blank line separates them.
    blocks.push(lines.join("  \n"));
    blocks.push(
      e.quote.text
        .split("\n")
        .map((l, i) => `> ${i === 0 ? `**${escapeMarkdown(e.quote!.author)}:** ` : ""}${escapeMarkdown(l)}`)
        .join("\n"),
    );
    lines.length = 0;
  }
  if (e.deleted) lines.push("_This message was deleted._");
  else if (e.body) lines.push(...escapeMarkdown(e.body).split("\n"));
  else if (e.sticker) lines.push("_Sticker_");
  for (const a of e.attachments) {
    const md = attachmentMarkdown(a);
    if (md.startsWith("![")) {
      if (lines.length) blocks.push(lines.join("  \n"));
      blocks.push(md);
      lines.length = 0;
    } else lines.push(md);
    if (a.caption) lines.push(`_${escapeMarkdown(a.caption)}_`);
  }
  if (e.reactions.length) lines.push(`_${reactionsLine(e.reactions)}_`);
  if (e.error) lines.push(`_${escapeMarkdown(e.error)}_`);
  if (lines.length) blocks.push(lines.join("  \n"));
  return blocks.join("\n\n");
}

/**
 * Renders the chat up to and including entries[focus] as markdown. Raycast can't scroll the detail
 * pane to the bottom, so only as many earlier messages as fit (by a rough line estimate) are included;
 * the focused message is always included, last. Returns the index of the first message shown, for paging.
 */
export function transcriptWindow(
  entries: TranscriptEntry[],
  focus: number,
  opts: TranscriptOptions = DEFAULT_TRANSCRIPT_OPTIONS,
): { markdown: string; start: number } {
  if (focus < 0 || focus >= entries.length) return { markdown: "", start: 0 };
  let start = focus;
  let used = estimateLines(entries[focus], opts.lineWidth) + 1; // + day heading
  while (start > 0) {
    const cost =
      estimateLines(entries[start - 1], opts.lineWidth) +
      (dayLabel(entries[start - 1].at) !== dayLabel(entries[start].at) ? 1 : 0);
    if (used + cost > opts.lineBudget) break;
    used += cost;
    start--;
  }
  const parts: string[] = [];
  if (start > 0) parts.push("_↑ Earlier messages: ⌘U_");
  let lastDay = "";
  for (let i = start; i <= focus; i++) {
    const day = dayLabel(entries[i].at);
    if (day !== lastDay) {
      parts.push(`###### ${day}`);
      lastDay = day;
    }
    parts.push(entryMarkdown(entries[i]));
  }
  if (focus < entries.length - 1) parts.push("_↓ Newer messages: ⌘D · Latest: ⌘⇧D_");
  return { markdown: parts.join("\n\n"), start };
}

/** Converts a stored message, resolving the quoted message's author from the loaded messages. */
export function entryFromMessage(m: Message, bySentAt: Map<number, Message>): TranscriptEntry {
  let quote: TranscriptEntry["quote"] = null;
  if (m.quote) {
    const quoted = bySentAt.get(m.quote.timestamp);
    quote = { author: quoted?.authorName ?? "Reply", text: m.quote.text ?? "(attachment)" };
  }
  return {
    author: m.authorName,
    outgoing: m.outgoing,
    at: m.sentAt,
    body: m.body,
    quote,
    attachments: m.attachments,
    sticker: m.sticker,
    deleted: m.deleted,
    edited: !!m.editedAt,
    reactions: m.reactions,
    status: m.status,
  };
}
