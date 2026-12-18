// Text formatting without Raycast imports, so it can be unit-tested in plain Node.
import type { Attachment, Conversation, Message } from "../api";

export function attachmentLabel(a: Attachment): string {
  if (a.contentType.startsWith("image/")) return "📷 Photo";
  if (a.contentType.startsWith("video/")) return "🎬 Video";
  if (a.contentType.startsWith("audio/")) return "🎤 Audio";
  return `📎 ${a.filename ?? "File"}`;
}

export function messagePreview(m: Pick<Message, "body" | "attachments" | "sticker" | "deleted">): string {
  if (m.deleted) return "This message was deleted";
  if (m.body && m.body.trim()) return m.body.replace(/\s+/g, " ").trim();
  if (m.sticker) return "Sticker";
  if (m.attachments.length > 0) return m.attachments.map(attachmentLabel).join(", ");
  return "";
}

export function conversationPreview(c: Conversation): string {
  const preview = messagePreview({
    body: c.lastBody,
    attachments: c.lastAttachments ? (JSON.parse(c.lastAttachments) as Attachment[]) : [],
    sticker: c.lastSticker === 1,
    deleted: c.lastDeleted === 1,
  });
  if (c.type === "group" && c.lastAuthor) return `${c.lastAuthor}: ${preview}`;
  if (c.lastOutgoing === 1) return `You: ${preview}`;
  return preview;
}

/** Escapes text so it renders literally: inline syntax, and lists, rules and headings at line starts. */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/([\\`*_{}[\]<>#|~])/g, "\\$1")
    .replace(/^(\s*)([-+=])/gm, "$1\\$2")
    .replace(/^(\s*\d+)([.)])(?=\s|$)/gm, "$1\\$2");
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** "Today", "Yesterday", a weekday within the last week, otherwise the date. */
export function dayLabel(ts: number, now = Date.now()): string {
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const d = new Date(ts);
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: sameYear ? undefined : "numeric" });
}

export function timeLabel(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/** One line, at most `n` characters. */
export function snippet(text: string, n = 40): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > n ? `${flat.slice(0, n - 1)}…` : flat;
}

/** Full local date and time, or "never". */
export function when(ts: number | null | undefined): string {
  return ts ? new Date(ts).toLocaleString() : "never";
}

/** "just now", "5 min ago", "3 h ago", otherwise the date. */
export function ago(ts: number | null | undefined, now = Date.now()): string {
  if (!ts) return "never";
  const min = Math.round((now - ts) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(ts).toLocaleDateString();
}

/** Local date, or "unknown". */
export function day(ts: number | null): string {
  return ts ? new Date(ts).toLocaleDateString() : "unknown";
}

/** The sgnl:// link that opens a 1:1 chat, or undefined for groups and contacts without a known number. */
export function signalDesktopUrl(target: { type: string; number?: string | null }): string | undefined {
  return target.type === "direct" && target.number ? `sgnl://signal.me/#p/${target.number}` : undefined;
}

/** The reactions offered in the React submenus, with names for the action titles. */
export const QUICK_REACTIONS: { emoji: string; name: string }[] = [
  { emoji: "❤️", name: "Heart" },
  { emoji: "👍", name: "Thumbs Up" },
  { emoji: "👎", name: "Thumbs Down" },
  { emoji: "😂", name: "Laughing" },
  { emoji: "😮", name: "Surprised" },
  { emoji: "😢", name: "Sad" },
  { emoji: "🙏", name: "Thank You" },
];

/** Shows a path under the home folder as ~/…, so screenshots and copied text don't carry the user name. */
export function tildePath(path: string, home: string): string {
  return path === home || path.startsWith(home + "/") ? "~" + path.slice(home.length) : path;
}
