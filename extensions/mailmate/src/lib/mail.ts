import { promises as fs } from "node:fs";
import { runInNewContext } from "node:vm";
import { NodeHtmlMarkdown, TranslatorConfigFactory } from "node-html-markdown";
import PostalMime from "postal-mime";
import { isInbox, Message, Scope } from "./index-db";

/** Text that Markdown shows as it is: no headings, lists or links made by accident. */
export const escapePlainText = (text: string) =>
  text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/([\\`*_{}[\]<>#|])/g, "\\$1").replace(/^(\s*)([-+]|\d+\.)(\s)/, "$1\\$2$3"))
    .join("  \n");

/** An image as its alternative text, so that its address never reaches the Markdown. */
const imageAsText: TranslatorConfigFactory = ({ node }) => {
  const alt = (node.getAttribute("alt") ?? "").replace(/\s+/g, " ").trim();
  return alt ? { content: escapePlainText(`[image: ${alt}]`), recurse: false } : { ignore: true };
};

const converter = new NodeHtmlMarkdown({ ignore: ["style", "script", "head"] }, { img: imageAsText });
// Links and table cells have rules of their own, which `ignore` and the custom rules above do not change.
converter.aTagTranslators.set("img", imageAsText);
converter.tableCellTranslators.set("img", imageAsText);

/**
 * Stops text that looks like an image or an HTML tag from working as one, such as a written-out `<img src=…>`. A
 * zero-width space does this also inside code, where a backslash would show. Links such as `<https://…>` stay.
 */
const withoutImagesAndTags = (markdown: string) =>
  markdown.replace(/!(?=\[)|<(?=[a-z/!?])(?!(?:https?|mailto):[^\s<>]*>)/gi, "$&\u200b");

const MAX_HTML_LENGTH = 500_000;
const MAX_HTML_DEPTH = 200;
const CONVERSION_TIMEOUT = 2000;
const TOO_COMPLEX = "*This message is too complex to show here. Open it in MailMate to read it.*";
/** Tags that hold nothing, or that HTML lets a sender leave open: they say nothing about the depth. */
const NOT_NESTED =
  /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr|p|li|td|th|tr|dt|dd|option|html|head|body)$/i;

/** Roughly how deep the tags are nested. A sender can hide a part, for example with extra closing tags: the time limit is for that. */
function htmlDepth(html: string): number {
  let depth = 0;
  let deepest = 0;
  // `(?!…)` keeps the whole name together. Without it, a long tag that is never closed takes quadratic time.
  for (const [, close, tag, rest] of html.matchAll(/<(\/?)([a-z][^\s/<>]*)(?![^\s/<>])([^<>]*)>/gi)) {
    if (rest.endsWith("/") || NOT_NESTED.test(tag)) continue;
    depth = close ? Math.max(0, depth - 1) : depth + 1;
    deepest = Math.max(deepest, depth);
  }
  return deepest;
}

/**
 * HTML as Markdown, or `undefined` when it is too long, too deep or too slow to convert. The converter blocks the
 * command while it works, and its time grows much faster than the depth: 18 KB of nested lists took 20 seconds.
 */
function convertHtml(original: string): string | undefined {
  // Images are not shown, so the data of an image inside the HTML does not count. Short data can be normal text.
  const html = original.replace(/data:image\/[^"'\s)>]{1000,}/gi, "");
  if (html.length > MAX_HTML_LENGTH || htmlDepth(html) > MAX_HTML_DEPTH) return undefined;
  try {
    // `timeout` also stops the code outside the new context that `convert` runs. The context is no sandbox.
    const convert = () => converter.translate(html);
    return runInNewContext("convert()", { convert }, { timeout: CONVERSION_TIMEOUT }) as string;
  } catch {
    // Too slow, or too deep for the stack. The parser keeps its position in two global patterns, and the next message
    // would start there. The first conversion resets the pattern for tags, the second the one for attributes.
    converter.translate("<p>x</p>");
    converter.translate("<p>x</p>");
    return undefined;
  }
}

/**
 * The body as Markdown: the HTML part converted without images, else the text part. At most 60,000 characters.
 * An HTML part that cannot be converted safely gives the text part, or a note when there is none.
 */
export function bodyToMarkdown(email: Pick<PostalMime.Email, "html" | "text">): string {
  const converted = email.html ? convertHtml(email.html) : undefined;
  const text = escapePlainText(email.text ?? "");
  const markdown =
    converted !== undefined ? withoutImagesAndTags(converted) : text.trim() || (email.html ? TOO_COMPLEX : "");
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

/** The addresses that an answer to a message file goes to: its Reply-To, else `from`. */
export async function readReplyAddresses(file: string, from: string): Promise<string[]> {
  const { replyTo = [] } = await PostalMime.parse(await fs.readFile(file));
  const addresses = replyTo.flatMap((a) => a.group ?? [a]).flatMap(({ address }) => address || []);
  return addresses.length > 0 ? addresses : [from];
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
