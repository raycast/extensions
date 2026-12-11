// What Raycast AI is asked about a note from the list, and what is made of its answers.
// No Raycast in here: asking is the caller's job.
import { MAX_TITLE_LENGTH } from "./edits";
import { sliceWhole } from "./text";
import type { Note } from "./types";

/** How much of a note's text goes along with a question, in characters. */
const MAX_TEXT_LENGTH = 8_000;
export const MAX_SUGGESTED_TAGS = 5;
// Longer than this and it is a sentence, not a tag
const MAX_SUGGESTED_TAG_LENGTH = 40;

const textOf = (note: Note): string =>
  note.body.length > MAX_TEXT_LENGTH ? `${sliceWhole(note.body, 0, MAX_TEXT_LENGTH)}\n…` : note.body;

export const nothingToGoBy = (note: Note): boolean => note.body.trim() === "";

const sameText = (a: string, b: string): boolean => a.toLocaleLowerCase() === b.toLocaleLowerCase();

export const tagPrompt = (note: Note, knownTags: string[]): string =>
  [
    `Suggest up to ${MAX_SUGGESTED_TAGS} tags for the note below.`,
    knownTags.length > 0
      ? `These tags exist already. Use them where they fit, and suggest a new tag only where none of them does: ${knownTags.join(", ")}.`
      : "Suggest short, general tags of one or two words in lower case.",
    ...(note.tags.length > 0 ? [`The note has these tags already, so leave them out: ${note.tags.join(", ")}.`] : []),
    "Answer with the tags only, one per line, without numbering, without # and without any other text.",
    "",
    `Title: ${note.title}`,
    "",
    textOf(note),
  ].join("\n");

// What is left of a line once the things an answer is dressed up with are taken off
const bare = (piece: string): string =>
  piece
    .replace(/^\s*(?:[-*•]+|\d+[.)])\s+/, "")
    .trim()
    .replace(/^#+/, "")
    .replace(/^["'`*_]+|["'`*_.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Something other than punctuation and spaces: a bullet with nothing after it says nothing
const saysSomething = (text: string): boolean => /[^\p{P}\p{Z}\p{C}]/u.test(text);

/**
 * The tags in the AI's answer that the note does not have yet: spelled like the tag that
 * exists where there is one, each one once, and no more than were asked for.
 */
export const parseTagSuggestions = (answer: string, tags: { known: string[]; onNote: string[] }): string[] => {
  const suggested: string[] = [];
  for (const piece of answer.split(/[\n,;]/)) {
    const name = bare(piece);
    // "Here are some tags:" is not a tag
    if (!saysSomething(name) || name.length > MAX_SUGGESTED_TAG_LENGTH || name.endsWith(":")) {
      continue;
    }
    const tag = tags.known.find((known) => sameText(known, name)) ?? name;
    if (tags.onNote.some((other) => sameText(other, tag)) || suggested.some((other) => sameText(other, tag))) {
      continue;
    }
    suggested.push(tag);
    if (suggested.length === MAX_SUGGESTED_TAGS) {
      break;
    }
  }
  return suggested;
};

export const titlePrompt = (note: Note): string =>
  [
    "Suggest a title for the note below: specific, in the language the note is written in, at most 60 characters.",
    "Answer with the title only, on one line, without quotes and without Markdown.",
    "",
    `Current title: ${note.title}`,
    "",
    textOf(note),
  ].join("\n");

/** The title in the AI's answer, on one line and short enough for the note form. Empty when there is none. */
export const parseTitleSuggestion = (answer: string): string => {
  const line = answer.split("\n").find((candidate) => candidate.trim() !== "") ?? "";
  const title = bare(line.replace(/^\s*(?:new\s+)?title\s*:\s*/i, ""));
  return saysSomething(title) ? sliceWhole(title, 0, MAX_TITLE_LENGTH).trimEnd() : "";
};
