/**
 * Text on its way to the screen or to Raycast AI. A device on the network names itself, and so do
 * its web page, its certificate and its services: what they wrote is data, never trusted.
 */

/** What moves a cursor, hides what follows or turns it around, as Netfox's own `TerminalText` has it. */
const ACTS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu;
/** The joiner is what makes one emoji of several. */
const JOINER = "\u200d";

/**
 * One line of plain text, no longer than `max`: line breaks and tabs are spaces, and a character
 * that acts on what shows it is replaced where it stands, so that it is seen to have been there.
 */
export function clean(text: string, max = 300): string {
  const line = text
    .replace(/[\t\n\r]+/g, " ")
    .replace(ACTS, (character) => (character === JOINER ? character : "\ufffd"))
    .trim();
  const characters = [...line];
  return characters.length > max ? `${characters.slice(0, max).join("")}…` : line;
}

/**
 * Plain text inside markdown: a device called `![](http://…)` must not make Raycast fetch an image.
 * Every piece of ASCII punctuation is written as its character reference. Not with a backslash,
 * which CommonMark allows as well: Raycast also reads LaTeX, where `\(port 80\)` is a formula.
 */
export const escapeMarkdown = (text: string) =>
  text.replace(/[!-/:-@[-`{-~]/g, (character) => `&#${character.charCodeAt(0)};`);

/** `just now`, `3 min ago`, `5 h ago`, `4 days ago`: Netfox's own wording. Both in Unix seconds. */
export function ago(time: number, now: number): string {
  const seconds = Math.max(0, now - time);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 172_800) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86_400)} days ago`;
}

/** `1 device`, `3 devices`. */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** `wentOffline` as `Went offline`: a code this version has no words for still reads. */
export function wordsOf(code: string): string {
  const words = code.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace(/\bipv([46])\b/i, "IPv$1");
}

const DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
/** `28 Dec 2026, 12:40`, in the Mac's own format. One formatter: a list builds this for every row. */
export const dateTime = (epoch: number) => DATE.format(new Date(epoch * 1000));

const TIME = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
export const timeOfDay = (epoch: number) => TIME.format(new Date(epoch * 1000));

export const nowSeconds = () => Math.floor(Date.now() / 1000);
