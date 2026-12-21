import { promises as fs } from "node:fs";
import { NodeHtmlMarkdown } from "node-html-markdown";
import PostalMime from "postal-mime";
import { isInbox, Message, Scope } from "./index-db";

/** Text that Markdown shows as it is: no headings, lists or links made by accident. */
export const escapePlainText = (text: string) =>
  text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/([\\`*_{}[\]<>#|])/g, "\\$1").replace(/^(\s*)([-+]|\d+\.)(\s)/, "$1\\$2$3"))
    .join("  \n");

/** The body as Markdown: the HTML part converted without remote images, or the text part. At most 60,000 characters. */
export function bodyToMarkdown(email: Pick<PostalMime.Email, "html" | "text">): string {
  const markdown = email.html
    ? NodeHtmlMarkdown.translate(email.html, { ignore: ["style", "script", "head"] }).replace(
        /!\[([^\]]*)\]\([^)]*\)/g,
        (_, alt: string) => (alt ? `[image: ${alt}]` : ""),
      )
    : escapePlainText(email.text ?? "");
  return markdown.trim().length > 60_000 ? `${markdown.trim().slice(0, 60_000)}\n\n…` : markdown.trim();
}

const formatAddresses = (list: PostalMime.Address[] = []) =>
  list
    .flatMap((a) => a.group ?? [a])
    .map((m) => (m.name ? `${m.name} <${m.address}>` : m.address))
    .join(", ");

/** The body, attachments and Cc of a message file, for the detail view. */
export async function readMessageContent(file: string) {
  const email = await PostalMime.parse(await fs.readFile(file));
  return {
    markdown: bodyToMarkdown(email),
    attachments: email.attachments
      .filter((a) => a.disposition === "attachment" || (!a.related && a.filename))
      .map((a) => a.filename ?? "Untitled"),
    cc: formatAddresses(email.cc),
  };
}

/** Short date: the time today, day and month this year, else day, month and year. */
export function shortDate(time: number, now = new Date(), locale?: string): string {
  const date = new Date(time);
  if (date.toDateString() === now.toDateString())
    return date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const year = date.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year });
}

export const sortTime = (m: Pick<Message, "date" | "mtimeMs">) => m.date ?? m.mtimeMs;
export const dateOf = (m: Message, now?: Date) => shortDate(sortTime(m), now);
export const subjectOf = (m: Pick<Message, "subject">) => m.subject || "(No Subject)";
export const senderOf = (m: Pick<Message, "fromName" | "fromAddress">) =>
  m.fromName || m.fromAddress || "Unknown Sender";
/** The titles with a number after each repeat: "Hi", "Hi", "Hi" become "Hi", "Hi (2)", "Hi (3)". */
export function uniqueTitles(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    let unique = title;
    for (let n = 2; used.has(unique); n++) unique = `${title} (${n})`;
    used.add(unique);
    return unique;
  });
}

/** A scope as the value of a dropdown item, and back. Values saved by older versions still decode. */
export const scopeToValue = (s: Scope) => JSON.stringify([s.account ?? null, s.mailbox ?? null, s.inboxes ? 1 : 0]);
export function scopeFromValue(value: string | undefined): Scope {
  try {
    const [account, mailbox, inboxes] = JSON.parse(value ?? "[]") as [string | null, string | null, number?];
    return { account: account ?? undefined, mailbox: mailbox ?? undefined, ...(inboxes ? { inboxes: true } : {}) };
  } catch {
    return {};
  }
}

/** Accounts and their mailboxes in alphabetical order, with the inbox first. */
export function accountsAndMailboxes(rows: { account: string; mailbox: string }[]) {
  const byAccount = new Map<string, Set<string>>();
  for (const { account, mailbox } of rows) byAccount.set(account, (byAccount.get(account) ?? new Set()).add(mailbox));
  return [...byAccount.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([account, set]) => ({
      account,
      mailboxes: [...set].sort((a, b) => Number(isInbox(b)) - Number(isInbox(a)) || a.localeCompare(b)),
    }));
}
