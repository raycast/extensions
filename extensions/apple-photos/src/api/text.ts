/**
 * Live Text's transcript, tidied: no spaces ending a line, one blank line at most between its blocks,
 * none around them.
 */
export const tidyText = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The characters of `text` as a reader counts them: an emoji of several code points is one. */
const characters = (text: string) => Array.from(segmenter.segment(text), (part) => part.segment);

/** The most characters of a picture's text Show Details and the List show; Copy Text copies all. */
export const MAX_SHOWN_TEXT = 1000;

/** `text`, cut to `max` characters with an ellipsis ending it when longer. */
export function cutText(text: string, max: number): string {
  // No more UTF-16 units than `max`, so no more characters.
  if (text.length <= max) return text;
  // Only as far as the cut: a scrolled page's text runs to tens of thousands.
  const kept: string[] = [];
  for (const { segment } of segmenter.segment(text)) {
    if (kept.length === max) {
      kept.length = max - 1;
      return `${kept.join("").trimEnd()}…`;
    }
    kept.push(segment);
  }
  return text;
}

/**
 * `text` as its first and last `edge` characters, a line with an ellipsis between, when longer than
 * both: a receipt's total, at its end, stays.
 */
export function headAndTail(text: string, edge: number): string {
  if (text.length <= edge * 2) return text;
  const all = characters(text);
  if (all.length <= edge * 2) return text;
  return `${all.slice(0, edge).join("").trimEnd()}\n…\n${all.slice(-edge).join("").trimStart()}`;
}

/** Every ASCII punctuation mark escaped, so a picture's `*`, `#` or `<b>` shows as it is. */
const escapeMarkdown = (line: string) => line.replace(/[!-/:-@[-`{-~]/g, "\\$&");

/** A section under a picture's preview, headed Text. */
const textSection = (body: string) => `\n\n### Text\n\n${body}`;

/**
 * A picture's text as a section under its preview, its blocks and line breaks kept and cut at
 * `MAX_SHOWN_TEXT` characters; nothing when it has none.
 */
export function textMarkdown(text: string | undefined): string {
  if (!text) return "";
  const shown = cutText(text, MAX_SHOWN_TEXT);
  // A line break inside a block is a hard break; a blank line between blocks stays.
  const body = escapeMarkdown(shown).replace(/(?<!\n)\n(?!\n)/g, "\\\n");
  const more = shown === text ? "" : `\n\n_${characters(text).length} characters in all: Copy Text copies every one._`;
  return textSection(body + more);
}

/** A picture's text section saying `line` in place of the text: a read still running, or one that failed. */
export const textNote = (line: string) => textSection(`_${escapeMarkdown(line)}_`);
