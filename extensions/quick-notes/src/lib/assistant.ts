// What Raycast AI can ask of the notes: finding and reading them, and the few changes it may make.
// Plain functions over what a transaction hands out; the caller saves. No Raycast, no file system.
import { format, formatISO } from "date-fns";
import { DEFAULT_ICON, deleteNotes, MAX_TITLE_LENGTH, registerTags } from "./edits";
import type { Collection } from "./edits";
import { searchText, searchWords } from "./listing";
import { sliceWhole } from "./text";
import { fitUniqueTitle } from "./titles";
import type { Note } from "./types";

export const MAX_RESULTS = 20;
/** How many notes the @-mention menu is given at most (Raycast shows no more than this). */
export const MAX_MENTIONS = 50;
/** How much of a note's text is handed to the AI at most, in characters. */
export const MAX_BODY_LENGTH = 100_000;
/** Notes up to this length travel with the mention itself; longer ones are read when the message is sent. */
export const INLINE_MENTION_LENGTH = 2_000;
export const MAX_TAG_LENGTH = 100;
const EXCERPT_LENGTH = 240;
const CONFIRMATION_TEXT_LENGTH = 1_000;

/** Something the AI asked for that cannot be done. The AI reads the message, so it says what to do instead. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

// What the AI sends is JSON it wrote itself, so a value is not always of the promised type
const asText = (value: unknown): string =>
  typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);

const asList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  return typeof value === "string" ? [value] : [];
};

const sameText = (a: string, b: string): boolean => a.toLocaleLowerCase() === b.toLocaleLowerCase();

/** One line, without the spaces around it. Titles and tags end up on one line of a file's header. */
const cleanName = (text: string): string => text.replace(/\s+/g, " ").trim();

/** The text without blank lines in front and without white space at the end. */
const tidyText = (text: string): string => text.replace(/^(?:[ \t]*\r?\n)+/, "").trimEnd();

const time = (stored: string): number => new Date(stored).getTime() || 0;

/** A stored time as local time with its offset, which the AI can repeat to the user as it is. */
const localTime = (stored: string): string => {
  const date = new Date(stored);
  return isNaN(date.getTime()) ? stored : formatISO(date);
};

const remarks = (...parts: (string | undefined)[]): { remark?: string } => {
  const said = parts.filter((part): part is string => part !== undefined && part !== "");
  return said.length > 0 ? { remark: said.join(" ") } : {};
};

/** A note as the AI is told about it. */
export interface NoteInfo {
  /** What the other tools take to act on this note. */
  id: string;
  title: string;
  tags: string[];
  isDraft: boolean;
  /** Local time with its offset, for example 2026-05-07T10:00:00-07:00. */
  createdAt: string;
  updatedAt: string;
}

export const infoOf = (note: Note): NoteInfo => ({
  id: note.id,
  title: note.title,
  tags: [...note.tags],
  isDraft: note.is_draft,
  createdAt: localTime(note.createdAt),
  updatedAt: localTime(note.updatedAt),
});

// --- Mentions: a note picked from the @ menu is handed over as an address the AI can read ---

const URI_PREFIX = "quick-notes://note/";

export const noteUri = (id: string): string => `${URI_PREFIX}${encodeURIComponent(id)}`;

/** The id inside an address made by `noteUri`, or undefined for anything else. */
export const parseNoteUri = (uri: string): string | undefined => {
  if (!uri.startsWith(URI_PREFIX)) {
    return undefined;
  }
  try {
    return decodeURIComponent(uri.slice(URI_PREFIX.length));
  } catch {
    return undefined;
  }
};

// --- Finding notes ---

/** The note the AI means: by id, or by a mention's address or exact title, all it has if it skipped the search. */
export const findNote = (data: Collection, idOrTitle: unknown): Note => {
  const given = asText(idOrTitle).trim();
  const wanted = parseNoteUri(given) ?? given;
  const byId = data.notes.find((note) => note.id === wanted);
  if (byId) {
    return byId;
  }
  if (wanted !== "") {
    const exact = data.notes.filter((note) => note.title === wanted);
    const titled = exact.length > 0 ? exact : data.notes.filter((note) => sameText(note.title.trim(), wanted));
    if (titled.length === 1) {
      return titled[0];
    }
    if (titled.length > 1) {
      throw new ToolError(
        `${titled.length} notes are called "${wanted}". Find them with search-notes and pass the id of the one that is meant.`,
      );
    }
  }
  throw new ToolError(
    wanted === ""
      ? "No note id was given. Find the note with search-notes and pass the id it returns."
      : `There is no note with the id "${wanted}". Find the note with search-notes and pass the id it returns.`,
  );
};

const stripHash = (name: string): string => name.replace(/^#+/, "");

/** Every tag name in use: the tag list first, then the tags that are only on notes. */
const knownTags = (data: Collection): string[] => [
  ...new Set([...data.tags.map((tag) => tag.name), ...data.notes.flatMap((note) => note.tags)]),
];

/** The tag among `names` that is meant by `given`, whatever its capitals and with or without a `#` in front. */
const matchTag = (names: string[], given: string): string | undefined =>
  names.find((name) => name === given) ??
  names.find((name) => sameText(name, given)) ??
  names.find((name) => sameText(name, stripHash(given)));

interface Ranked {
  note: Note;
  /** How many of the words are in the note. */
  found: number;
  /** How many of the words are in its title. */
  inTitle: number;
}

interface Ranking {
  matches: Ranked[];
  /** True when no note has every word, so that notes with some of the words are listed instead. */
  partial: boolean;
}

// The notes that have every word, the ones with the words in their title first and then
// the most recently changed. Without words that is every note, most recently changed first.
const rank = (notes: Note[], words: string[]): Ranking => {
  const scored = notes.map((note): Ranked => {
    const text = searchText(note);
    const title = note.title.toLowerCase();
    return {
      note,
      found: words.filter((word) => text.includes(word)).length,
      inTitle: words.filter((word) => title.includes(word)).length,
    };
  });
  const complete = scored.filter((entry) => entry.found === words.length);
  const partial = complete.length === 0 && words.length > 1;
  const matches = partial ? scored.filter((entry) => entry.found > 0) : complete;
  matches.sort((a, b) => b.found - a.found || b.inTitle - a.inTitle || time(b.note.updatedAt) - time(a.note.updatedAt));
  return { matches, partial };
};

/** A piece of the note's text on one line: around the first word that was searched for, or its beginning. */
const excerptOf = (note: Note, words: string[]): string => {
  const text = note.body.replace(/\s+/g, " ").trim();
  if (text.length <= EXCERPT_LENGTH) {
    return text;
  }
  const lower = text.toLowerCase();
  const hits = words.map((word) => lower.indexOf(word)).filter((index) => index >= 0);
  const first = hits.length > 0 ? Math.min(...hits) : 0;
  // A little of what comes before the word, starting at a word of its own where there is one
  let start = Math.max(0, first - 60);
  if (start > 0) {
    const space = text.indexOf(" ", start);
    if (space !== -1 && space < first) {
      start = space + 1;
    }
  }
  const end = Math.min(text.length, start + EXCERPT_LENGTH);
  const piece = sliceWhole(text, start, end).trim();
  return `${start > 0 ? "…" : ""}${piece}${end < text.length ? "…" : ""}`;
};

export interface SearchInput {
  query?: string;
  tag?: string;
}

// The fields of NoteInfo are spelled out in the next two: Raycast builds the description
// of what a tool returns from the members an interface declares itself
export interface NoteMatch {
  /** What the other tools take to act on this note. */
  id: string;
  title: string;
  tags: string[];
  isDraft: boolean;
  /** Local time with its offset, for example 2026-05-07T10:00:00-07:00. */
  createdAt: string;
  updatedAt: string;
  /** A piece of the note's text, on one line. */
  excerpt: string;
}

export interface SearchResult {
  /** How many notes match, which can be more than are listed. */
  total: number;
  notes: NoteMatch[];
  /** Something to know about the list: that it is cut short, or that no note had every word. */
  remark?: string;
}

export const searchNotes = (data: Collection, input: SearchInput): SearchResult => {
  const words = searchWords(asText(input.query));
  const givenTag = cleanName(asText(input.tag));
  let notes = data.notes;
  let unknownTag: string | undefined;
  if (givenTag !== "") {
    const tag = matchTag(knownTags(data), givenTag);
    if (tag === undefined) {
      unknownTag = `There is no tag "${givenTag}". Use list-tags to see the tags that exist.`;
    }
    notes = tag === undefined ? [] : notes.filter((note) => note.tags.some((name) => sameText(name, tag)));
  }

  const { matches, partial } = rank(notes, words);
  const listed = matches.slice(0, MAX_RESULTS);
  return {
    total: matches.length,
    notes: listed.map(({ note }) => ({ ...infoOf(note), excerpt: excerptOf(note, words) })),
    ...remarks(
      unknownTag,
      partial && matches.length > 0 ? "No note has all of these words. These notes have some of them." : undefined,
      matches.length > listed.length
        ? `Only ${listed.length} of the ${matches.length} matching notes are listed. Search with more specific words or a tag to find the others.`
        : undefined,
    ),
  };
};

export interface NoteDetails {
  /** What the other tools take to act on this note. */
  id: string;
  title: string;
  tags: string[];
  isDraft: boolean;
  /** Local time with its offset, for example 2026-05-07T10:00:00-07:00. */
  createdAt: string;
  updatedAt: string;
  /** The note's text, in Markdown. */
  body: string;
  /** Set when the text is cut short because the note is very long. */
  remark?: string;
}

export const readNote = (data: Collection, id: unknown): NoteDetails => {
  const note = findNote(data, id);
  const cut = note.body.length > MAX_BODY_LENGTH;
  return {
    ...infoOf(note),
    body: cut ? sliceWhole(note.body, 0, MAX_BODY_LENGTH) : note.body,
    ...remarks(
      cut
        ? `This note has ${note.body.length} characters; only the first ${MAX_BODY_LENGTH} are given here. Its text cannot be replaced with update-note.`
        : undefined,
    ),
  };
};

export interface TagCount {
  name: string;
  /** How many notes carry the tag. */
  notes: number;
}

export interface TagList {
  tags: TagCount[];
  /** How many notes have no tag at all. */
  untagged: number;
}

export const listTags = (data: Collection): TagList => {
  const counts = new Map<string, number>(data.tags.map((tag) => [tag.name, 0]));
  for (const note of data.notes) {
    for (const name of new Set(note.tags)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return {
    tags: [...counts].map(([name, notes]) => ({ name, notes })),
    untagged: data.notes.filter((note) => note.tags.length === 0).length,
  };
};

// --- Changing notes ---

export interface WriteContext {
  now: Date;
  newId: () => string;
  /** The color a tag gets that did not exist before. */
  tagColor: () => string;
}

export interface Written {
  /** The note as it is now. */
  note: NoteInfo;
  /** Something that went differently from what was asked. */
  remark?: string;
}

// The names as Quick Notes spells them: an existing tag whatever its capitals, otherwise
// the name as it was given
const resolveTags = (data: Collection, names: unknown): string[] => {
  const known = knownTags(data);
  const resolved: string[] = [];
  for (const given of asList(names)) {
    const name = cleanName(given);
    const tag = matchTag(known, name) ?? stripHash(name).trim();
    if (tag === "") {
      continue;
    }
    if (tag.length > MAX_TAG_LENGTH) {
      throw new ToolError(`A tag can be at most ${MAX_TAG_LENGTH} characters long. Pass a shorter tag.`);
    }
    if (!resolved.some((other) => sameText(other, tag))) {
      resolved.push(tag);
    }
  }
  return resolved;
};

const checkTitle = (title: string): void => {
  if (title.length > MAX_TITLE_LENGTH) {
    throw new ToolError(
      `A title can be at most ${MAX_TITLE_LENGTH} characters long and this one has ${title.length}. Pass a shorter title.`,
    );
  }
};

export interface CreateInput {
  title: string;
  body?: string;
  tags?: string[];
}

/** Adds a note. A title another note has already gets a number behind it. */
export const createNote = (data: Collection, input: CreateInput, context: WriteContext): Written => {
  const title = cleanName(asText(input.title));
  if (title === "") {
    throw new ToolError("A note needs a title. Pass a short title for the note.");
  }
  checkTitle(title);
  const tags = resolveTags(data, input.tags);
  const free = fitUniqueTitle(title, new Set(data.notes.map((note) => note.title)), MAX_TITLE_LENGTH);
  const now = context.now.toISOString();
  const note: Note = {
    id: context.newId(),
    title: free,
    icon: DEFAULT_ICON,
    body: tidyText(asText(input.body)),
    tags,
    is_draft: false,
    createdAt: now,
    updatedAt: now,
  };
  data.notes.push(note);
  registerTags(data, tags, context.tagColor);
  return {
    note: infoOf(note),
    ...remarks(
      free !== title ? `A note called "${title}" exists already, so this one is called "${free}".` : undefined,
    ),
  };
};

const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;

const blockKind = (line: string): "list" | "table" | undefined => {
  if (LIST_ITEM.test(line)) {
    return "list";
  }
  return line.trimStart().startsWith("|") ? "table" : undefined;
};

// The text with the addition behind it. A blank line goes in between, except where the
// addition carries on a list or a table that the text ends with.
const joinText = (body: string, addition: string): string => {
  const before = body.trimEnd();
  if (before === "") {
    return addition;
  }
  const lastLine = before.slice(before.lastIndexOf("\n") + 1);
  const firstLine = addition.split("\n", 1)[0];
  const kind = blockKind(lastLine);
  return `${before}${kind !== undefined && kind === blockKind(firstLine) ? "\n" : "\n\n"}${addition}`;
};

export interface AppendInput {
  id: string;
  text: string;
}

export interface AppendPlan {
  note: Note;
  /** What is added, tidied up. */
  text: string;
}

/** What `appendToNote` is going to do, without doing it. Throws when it cannot be done. */
export const planAppend = (data: Collection, input: AppendInput): AppendPlan => {
  const note = findNote(data, input.id);
  const text = tidyText(asText(input.text));
  if (text === "") {
    throw new ToolError("There is no text to add. Pass the text that goes at the end of the note.");
  }
  return { note, text };
};

export const appendToNote = (data: Collection, input: AppendInput, context: Pick<WriteContext, "now">): Written => {
  const { note, text } = planAppend(data, input);
  note.body = joinText(note.body, text);
  note.updatedAt = context.now.toISOString();
  return { note: infoOf(note) };
};

export interface UpdateInput {
  id: string;
  title?: string;
  body?: string;
  addTags?: string[];
  removeTags?: string[];
}

export interface UpdatePlan {
  note: Note;
  /** The new title. Left out when the title stays. */
  title?: string;
  /**
   * The title that was passed, if any. Like `givenBody`: it is what the note will be called
   * even when it is called that right now, since it may be renamed before the change is made.
   */
  givenTitle?: string;
  /** The new text. Left out when the text stays. */
  body?: string;
  /**
   * The text that was passed, if any. It is what the note will say even when the note says the
   * same right now: by the time the change is made, the note may say something else.
   */
  givenBody?: string;
  /** Tags the note gets, as Quick Notes spells them. */
  addTags: string[];
  /** Tags the note loses, as they are on the note. */
  removeTags: string[];
  /** Tags that were to be taken off but are not on the note. */
  missingTags: string[];
}

/** What `updateNote` is going to do, without doing it. Throws when it cannot be done. */
export const planUpdate = (data: Collection, input: UpdateInput): UpdatePlan => {
  const note = findNote(data, input.id);
  const plan: UpdatePlan = { note, addTags: [], removeTags: [], missingTags: [] };

  // An empty title or text is how the AI says "leave it": a note is never emptied this way
  const title = cleanName(asText(input.title));
  if (title !== "") {
    plan.givenTitle = title;
  }
  if (title !== "" && title !== note.title) {
    checkTitle(title);
    if (data.notes.some((other) => other !== note && other.title === title)) {
      throw new ToolError(`Another note is called "${title}" already. Pass a different title.`);
    }
    plan.title = title;
  }

  const body = tidyText(asText(input.body));
  if (body !== "") {
    plan.givenBody = body;
  }
  if (body !== "" && body !== note.body && body !== tidyText(note.body)) {
    if (note.body.length > MAX_BODY_LENGTH) {
      throw new ToolError(
        "This note is too long for its text to be replaced through Raycast AI. Add to it with append-to-note, or tell the user to edit it in Quick Notes.",
      );
    }
    plan.body = body;
  }

  for (const given of asList(input.removeTags)) {
    const name = cleanName(given);
    const tag = matchTag(note.tags, name);
    if (tag === undefined) {
      if (name !== "") {
        plan.missingTags.push(name);
      }
    } else if (!plan.removeTags.includes(tag)) {
      plan.removeTags.push(tag);
    }
  }
  const kept = note.tags.filter((tag) => !plan.removeTags.includes(tag));
  plan.addTags = resolveTags(data, input.addTags).filter((tag) => !kept.some((other) => sameText(other, tag)));
  return plan;
};

/** True when only tags are to change, or nothing at all: no title and no text was passed. */
export const onlyTags = (plan: UpdatePlan): boolean => plan.givenTitle === undefined && plan.givenBody === undefined;

export interface Updated {
  /** The note as it is now. */
  note: NoteInfo;
  /** The parts of the note that changed: "title", "text", "tags". */
  changed: string[];
  /** Something that went differently from what was asked. */
  remark?: string;
}

export const updateNote = (data: Collection, input: UpdateInput, context: WriteContext): Updated => {
  const plan = planUpdate(data, input);
  const { note } = plan;
  const changed: string[] = [];
  if (plan.title !== undefined) {
    note.title = plan.title;
    changed.push("title");
  }
  if (plan.body !== undefined) {
    note.body = plan.body;
    changed.push("text");
  }
  if (changed.length > 0) {
    // As in the list: tagging alone does not count as writing in the note
    note.updatedAt = context.now.toISOString();
  }
  if (plan.addTags.length > 0 || plan.removeTags.length > 0) {
    note.tags = [...note.tags.filter((tag) => !plan.removeTags.includes(tag)), ...plan.addTags];
    registerTags(data, plan.addTags, context.tagColor);
    changed.push("tags");
  }
  return {
    note: infoOf(note),
    changed,
    ...remarks(
      changed.length === 0 ? "Nothing was changed: the note is like this already." : undefined,
      plan.missingTags.length > 0
        ? `The note does not have ${plan.missingTags.length === 1 ? "the tag" : "the tags"} ${plan.missingTags.map((tag) => `"${tag}"`).join(", ")}.`
        : undefined,
    ),
  };
};

export const removeNote = (data: Collection, id: unknown): NoteInfo => {
  const note = findNote(data, id);
  deleteNotes(data, [note.id]);
  return infoOf(note);
};

/** Text for a confirmation, cut where it would fill the whole dialog. */
export const clipForConfirmation = (text: string, limit = CONFIRMATION_TEXT_LENGTH): string =>
  text.length <= limit ? text : `${sliceWhole(text, 0, limit).trimEnd()}… (${text.length - limit} more characters)`;

// --- Mentions ---

/** A note as the AI reads it when it is mentioned: its title, what the tools need to act on it, and its text. */
export const renderNote = (note: Note): string => {
  const cut = note.body.length > MAX_BODY_LENGTH;
  const body = cut ? sliceWhole(note.body, 0, MAX_BODY_LENGTH) : note.body;
  const lines = [
    `# ${note.title}`,
    "",
    `- Note id: ${note.id}`,
    ...(note.tags.length > 0 ? [`- Tags: ${note.tags.join(", ")}`] : []),
    ...(note.is_draft ? ["- Draft: yes"] : []),
    `- Created: ${localTime(note.createdAt)}`,
    `- Updated: ${localTime(note.updatedAt)}`,
    "",
    "---",
    "",
    body.trim() === "" ? "(This note has no text yet.)" : body,
  ];
  if (cut) {
    lines.push("", `(Only the first ${MAX_BODY_LENGTH} of this note's ${note.body.length} characters are shown.)`);
  }
  return lines.join("\n");
};

export interface MentionItem {
  title: string;
  description: string;
  uri: string;
  content?: string;
}

const describeNote = (note: Note): string => {
  const updated = new Date(note.updatedAt);
  return [
    note.is_draft ? "Draft" : "",
    note.tags.join(", "),
    isNaN(updated.getTime()) ? "" : `Updated ${format(updated, "MMM d, yyyy")}`,
  ]
    .filter((part) => part !== "")
    .join(" · ");
};

/** The notes offered in the @ menu of AI Chat for what was typed there. */
export const mentionItems = (data: Collection, query: unknown): MentionItem[] =>
  rank(data.notes, searchWords(asText(query)))
    .matches.slice(0, MAX_MENTIONS)
    .map(({ note }) => {
      const content = renderNote(note);
      return {
        title: note.title,
        description: describeNote(note),
        uri: noteUri(note.id),
        ...(content.length <= INLINE_MENTION_LENGTH ? { content } : {}),
      };
    });

/** What the AI reads for a mentioned note. A note that is gone gives a sentence saying so. */
export const readMention = (data: Collection, uri: unknown): string => {
  const address = asText(uri);
  const id = parseNoteUri(address);
  if (id === undefined) {
    return `"${address}" is not a note in Quick Notes.`;
  }
  const note = data.notes.find((candidate) => candidate.id === id);
  return note ? renderNote(note) : "This note is not in Quick Notes any more. It was deleted after it was mentioned.";
};
