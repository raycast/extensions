// What View Notes lists for a search, a tag filter and a sort order. No Raycast in here.
import { compareDesc } from "date-fns";
import slugify from "slugify";
import { getH1Title } from "./titles";
import type { Note, Tag } from "./types";

export const sortTitles = {
  created: "Created At",
  updated: "Updated At",
  alphabetical: "Alphabetical",
  tags: "Tags",
} as const;

export type Sort = keyof typeof sortTitles;

/** How the list and the note views write a date, in date-fns terms. */
export const DATE_FORMAT = "MMMM d, yyyy '@' HH:mm";

/** The words of a search, lower-cased. */
export const searchWords = (text: string): string[] =>
  text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== "");

/** What a search looks through: the note's title, body, AI summary and tags, lower-cased. */
export const searchText = (note: Note): string =>
  [note.title, note.body, note.summary ?? "", ...note.tags].join("\n").toLowerCase();

export const matchesSearch = (note: Note, words: string[]): boolean => {
  if (words.length === 0) {
    return true;
  }
  const text = searchText(note);
  return words.every((word) => text.includes(word));
};

export const filterNotes = (notes: Note[], search: string, tag: string): Note[] => {
  const words = searchWords(search);
  return notes.filter((note) => (tag === "" || note.tags.includes(tag)) && matchesSearch(note, words));
};

/** A sorted copy. Sorting by tags keeps the stored order; the tags become sections instead. */
export const sortNotes = (notes: Note[], sort: Sort): Note[] => {
  if (sort === "created") {
    return [...notes].sort((a, b) => compareDesc(new Date(a.createdAt), new Date(b.createdAt)));
  }
  if (sort === "updated") {
    return [...notes].sort((a, b) => compareDesc(new Date(a.updatedAt), new Date(b.updatedAt)));
  }
  if (sort === "alphabetical") {
    const keys = new Map(notes.map((note) => [note, slugify(note.title)]));
    return [...notes].sort((a, b) => (keys.get(a) as string).localeCompare(keys.get(b) as string));
  }
  return [...notes];
};

export interface NoteSection {
  /** Unique within the list. */
  key: string;
  title: string;
  subtitle: string;
  notes: Note[];
}

const count = (notes: Note[]): string => `${notes.length}`;

/**
 * Splits notes that are already filtered and sorted into the sections of the list. Sections
 * without notes are left out. When sorting by tags, a note is listed under each of its tags.
 */
export const groupNotes = (notes: Note[], tags: Tag[], sort: Sort): NoteSection[] => {
  const sections: NoteSection[] = [];
  const add = (section: NoteSection) => {
    if (section.notes.length > 0) {
      sections.push(section);
    }
  };

  // A pinned note is listed once, at the top, whatever else it is
  const pinned = notes.filter((note) => note.pinned);
  const others = notes.filter((note) => !note.pinned);
  add({ key: "pinned", title: "Pinned", subtitle: count(pinned), notes: pinned });

  const drafts = others.filter((note) => note.is_draft);
  const published = others.filter((note) => !note.is_draft);
  add({
    key: "drafts",
    title: "Drafts",
    subtitle: `${drafts.length} note${drafts.length === 1 ? "" : "s"}`,
    notes: drafts,
  });

  if (sort !== "tags") {
    add({
      key: "notes",
      title: sort === "alphabetical" ? "Sorting Alphabetically" : `Sorting by ${sortTitles[sort]}`,
      subtitle: count(published),
      notes: published,
    });
    return sections;
  }

  tags.forEach((tag, index) => {
    const tagged = published.filter((note) => note.tags.includes(tag.name));
    add({ key: `tag-${index}`, title: tag.name, subtitle: count(tagged), notes: tagged });
  });
  // A tag can be on a note without being in the tag list, after an import for example.
  // Without a section of their own those notes would not be listed at all.
  const known = new Set(tags.map((tag) => tag.name));
  const otherTags = published.filter((note) => note.tags.length > 0 && !note.tags.some((tag) => known.has(tag)));
  add({ key: "other-tags", title: "Other Tags", subtitle: count(otherTags), notes: otherTags });
  const untagged = published.filter((note) => note.tags.length === 0);
  add({ key: "no-tags", title: "No Tags", subtitle: count(untagged), notes: untagged });
  return sections;
};

/** What the list shows next to a selected note: its text, below its AI summary if it has one. */
export const detailMarkdown = (note: Note): string =>
  note.summary
    ? `
### AI Summary

${note.summary}

---

${note.body}
`
    : note.body;

/** The whole note for a view of its own: the same, below the title. */
export const fullNoteMarkdown = (note: Note): string => {
  // A text that opens with the title as its heading needs no second one
  if (!note.summary && getH1Title(note.body) === note.title) {
    return note.body;
  }
  return `# ${note.title}\n\n${detailMarkdown(note).trimStart()}`;
};
