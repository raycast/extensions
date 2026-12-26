/*
 * A digit takes the direction of the Arabic before it, so in “يا 7anafi” the 7 would be shown on
 * the far side of “يا”. An invisible left-to-right mark after the Arabic keeps it with its word.
 * Marks are for display only: `unmarked` takes them out of what the search bar reports.
 */
const MARK = '\u200E';

export const unmarked = (text: string): string => text.replaceAll(MARK, '');

const endsInArabic = (text: string): boolean =>
  /\p{Script=Arabic}/u.test(text.match(/\p{L}(?=\P{L}*$)/u)?.[0] ?? '');

/** `text` for display, with a mark before each Latin word that starts with a digit after Arabic. */
export function marked(text: string): string {
  return unmarked(text).replace(
    /\s*[^\s\p{L}]*\d[^\s\p{L}]*(?=\p{Script=Latin})/gu,
    (start, offset: number, whole: string) =>
      endsInArabic(whole.slice(0, offset)) ? MARK + start : start,
  );
}

/** `marked` for the search bar, ready for a word that starts with a digit at the end. */
export function markedBar(text: string): string {
  const [, words, space] = /^(.*?)(\s*)$/s.exec(marked(text))!;
  return space && endsInArabic(words!) ? words + MARK + space : words! + space;
}
