import { marked } from "marked";
import striptags from "striptags";

/** The number of words in a note as a reader sees it, without the Markdown syntax. */
export const countWords = (markdownString: string): number => {
  const htmlString = marked.parse(markdownString, { async: false });
  const plainText = striptags(htmlString as string);
  const words = plainText
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((word) => word !== "");
  return words.length;
};

// Counting words means rendering the note's Markdown, so it is done once per version of a note
const counted = new WeakMap<object, number>();

export const wordCountOf = (note: { body: string }): number => {
  let count = counted.get(note);
  if (count === undefined) {
    try {
      count = countWords(note.body);
    } catch {
      count = 0;
    }
    counted.set(note, count);
  }
  return count;
};
