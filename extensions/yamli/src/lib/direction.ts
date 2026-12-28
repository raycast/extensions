/*
 * A digit takes the direction of the Arabic before it, so in “يا 7anafi” the 7 would be shown on
 * the far side of “يا”. An invisible left-to-right mark after the Arabic keeps it with its word.
 * Marks are for display only: `unmarked` takes them out of what the search bar reports.
 */
const MARK = "\u200E";

export const unmarked = (text: string): string => text.replaceAll(MARK, "");

/** Letters, or other signs with the space before them, or space. */
const RUN = /\p{L}+|\s*[^\s\p{L}]+|\s+/gu;

/** `text` for display, and whether its last letter is Arabic. One pass, for a long paste. */
function mark(text: string): { shown: string; arabic: boolean } {
  let shown = "";
  let arabic = false;
  const runs = unmarked(text).match(RUN) ?? [];
  runs.forEach((run, i) => {
    if (/^\p{L}/u.test(run)) arabic = /\p{Script=Arabic}$/u.test(run);
    else if (arabic && /\d/.test(run) && /^\p{Script=Latin}/u.test(runs[i + 1] ?? "")) shown += MARK;
    shown += run;
  });
  return { shown, arabic };
}

/** `text` for display, with a mark before each Latin word that starts with a digit after Arabic. */
export const marked = (text: string): string => mark(text).shown;

/** `marked` for the search bar, ready for a word that starts with a digit at the end. */
export function markedBar(text: string): string {
  const { shown, arabic } = mark(text);
  const words = shown.trimEnd();
  return arabic && words !== shown ? words + MARK + shown.slice(words.length) : shown;
}
