// Every change the commands make to notes and tags, as plain functions over the data a
// transaction hands out. Saving is the caller's job. No Raycast and no file system in here.
import { parseMarkdownNote } from "./frontmatter";
import { fitUniqueTitle, getH1Title, makeUniqueTitle } from "./titles";
import type { Note, Tag } from "./types";

export interface Collection {
  notes: Note[];
  tags: Tag[];
}

/** What the note form edits. */
export interface NoteValues {
  title: string;
  icon: string;
  body: string;
  tags: string[];
}

export const DEFAULT_ICON = "Document";
export const MAX_TITLE_LENGTH = 100;

export const valuesOf = (note: Note): NoteValues => ({
  title: note.title,
  icon: note.icon ?? DEFAULT_ICON,
  body: note.body,
  tags: [...note.tags],
});

const FIELDS = ["title", "icon", "body", "tags"] as const;
type Field = (typeof FIELDS)[number];

const sameField = (field: Field, a: NoteValues, b: NoteValues): boolean =>
  field === "tags"
    ? a.tags.length === b.tags.length && a.tags.every((tag, i) => tag === b.tags[i])
    : a[field] === b[field];

export const sameValues = (a: NoteValues, b: NoteValues): boolean => FIELDS.every((field) => sameField(field, a, b));

const titles = (data: Collection): Set<string> => new Set(data.notes.map((note) => note.title));

const titleTaken = (data: Collection, title: string, except?: Note): boolean =>
  data.notes.some((note) => note !== except && note.title === title);

interface FormContext {
  /** The note the form is about, as it was when editing began. Left out for a note that does not exist yet. */
  original?: Note;
  values: NoteValues;
  now: Date;
  newId: () => string;
}

const addNote = (data: Collection, context: FormContext, title: string, isDraft: boolean): Note => {
  const { values, now } = context;
  const note: Note = {
    id: context.newId(),
    title,
    icon: values.icon,
    body: values.body,
    tags: [...values.tags],
    is_draft: isDraft,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  data.notes.push(note);
  return note;
};

// Compares the form, the note as it was when the form opened and the note as it is now.
// `mine` are the parts the form changed; they clash when the same part was changed by
// something else in the meantime (a sync, an AI tool, another window) to something different.
const compare = (context: FormContext, stored: Note) => {
  const before = valuesOf(context.original as Note);
  const theirs = valuesOf(stored);
  const mine = (field: Field) => !sameField(field, context.values, before);
  const clash = FIELDS.some(
    (field) => mine(field) && !sameField(field, theirs, before) && !sameField(field, context.values, theirs),
  );
  return { theirs, mine, clash };
};

export interface FormSave extends FormContext {
  /** What to do when something else changed the same part of the note while the form was open. */
  ifChanged: "ask" | "overwrite" | "copy";
}

export type FormSaveResult =
  | { status: "saved"; note: Note; copied: boolean }
  /** Nothing was saved: the caller has to ask whether to overwrite or to keep both. */
  | { status: "conflict" }
  /** Nothing was saved: another note has this title by now. */
  | { status: "title-taken" };

/** What a note form goes by from when it is opened until it is closed. */
export interface FormState {
  /** The note the form is about, holding what the form started from. Left out for a form that makes a new note. */
  original?: Note;
  /**
   * What the form held when it was opened or, once it has saved, when it was last saved.
   * None of that needs keeping when the form is closed: only what was changed after it does.
   */
  settled: NoteValues[];
}

/** A form as it is when it opens: on `note`, or on a new note that starts with `start`. */
export const openedForm = (note: Note | undefined, start: NoteValues): FormState => ({
  original: note,
  settled: [start],
});

/**
 * What a form goes by once it has saved `note`. `held` is what it held then: as it was
 * submitted, and as the form itself had it if that can differ.
 *
 * A form that was opened for a note is about the note it saved from then on, holding what
 * the form holds. A save keeps what something else changed in a part of the note the form
 * did not touch, and that must not look like something the form changed back afterwards.
 * A form for a new note stays one: saving it again makes another note, as it always did.
 */
export const afterSave = (form: FormState, note: Note, held: NoteValues[]): FormState => {
  const [submitted] = held;
  return {
    original: form.original && {
      ...note,
      title: submitted.title,
      icon: submitted.icon,
      body: submitted.body,
      tags: [...submitted.tags],
    },
    settled: held,
  };
};

export const saveForm = (data: Collection, save: FormSave): FormSaveResult => {
  const { values, now } = save;
  const stored = save.original && data.notes.find((note) => note.id === save.original?.id);
  if (!stored) {
    // A new note, or one that was deleted while its form was open
    if (titleTaken(data, values.title)) {
      return { status: "title-taken" };
    }
    return { status: "saved", note: addNote(data, save, values.title, false), copied: false };
  }

  const { theirs, mine, clash } = compare(save, stored);
  if (clash && save.ifChanged === "ask") {
    return { status: "conflict" };
  }
  if (clash && save.ifChanged === "copy") {
    return {
      status: "saved",
      note: addNote(data, save, fitUniqueTitle(values.title, titles(data), MAX_TITLE_LENGTH), false),
      copied: true,
    };
  }
  // The parts the form did not touch keep what they hold now. Overwriting is about the part
  // that was changed on both sides: what something else did to the rest of the note stays.
  const pick = <F extends Field>(field: F): NoteValues[F] => (mine(field) ? values[field] : theirs[field]);
  const title = pick("title");
  if (title !== stored.title && titleTaken(data, title, stored)) {
    return { status: "title-taken" };
  }
  stored.title = title;
  stored.icon = pick("icon");
  stored.body = pick("body");
  stored.tags = [...pick("tags")];
  stored.is_draft = false;
  stored.updatedAt = now.toISOString();
  return { status: "saved", note: stored, copied: false };
};

export interface FormAutosave extends FormContext {
  /** Whether a note that does not exist yet is kept as a draft. */
  asDraft: boolean;
  /** What needs no keeping, if the form knows; see `FormState`. */
  settled?: NoteValues[];
}

// A changed title, text or icon is kept when a form is closed. Tags alone are not, and
// neither is a text that was only emptied, as it always was.
const worthKeeping = (values: NoteValues, before: NoteValues): boolean =>
  (values.body !== "" && values.body !== before.body) || values.title !== before.title || values.icon !== before.icon;

/**
 * Keeps what is in a note form closed without saving. A form for a new note is kept when it has a
 * title, a form for an existing note when its title, text or icon was changed; and in either, only
 * what was changed since the form was opened or last saved. Returns the note written, if any.
 */
export const autosaveForm = (data: Collection, save: FormAutosave): Note | undefined => {
  const { values, now } = save;
  if (values.title === "" || values.title.length > MAX_TITLE_LENGTH) {
    return undefined;
  }
  if (save.settled?.some((held) => !worthKeeping(values, held))) {
    // Nothing was changed since the form was opened, or since it was saved
    return undefined;
  }
  const addUnderFreeTitle = (isDraft: boolean) =>
    addNote(data, save, fitUniqueTitle(values.title, titles(data), MAX_TITLE_LENGTH), isDraft);
  if (!save.original) {
    return addUnderFreeTitle(save.asDraft);
  }

  if (!worthKeeping(values, valuesOf(save.original))) {
    return undefined;
  }
  const stored = data.notes.find((note) => note.id === save.original?.id);
  if (!stored) {
    // Deleted while its form was open
    return addUnderFreeTitle(save.asDraft);
  }
  const { theirs, mine, clash } = compare(save, stored);
  if (clash) {
    // Nobody can be asked any more, so both versions are kept
    return addUnderFreeTitle(true);
  }
  const kept: NoteValues = {
    // A title another note has by now is not taken over
    title: mine("title") && !titleTaken(data, values.title, stored) ? values.title : theirs.title,
    icon: mine("icon") ? values.icon : theirs.icon,
    body: mine("body") ? values.body : theirs.body,
    tags: mine("tags") ? [...values.tags] : theirs.tags,
  };
  if (sameValues(kept, theirs)) {
    // The note already says all of it
    return undefined;
  }
  stored.title = kept.title;
  stored.icon = kept.icon;
  stored.body = kept.body;
  stored.tags = kept.tags;
  stored.updatedAt = now.toISOString();
  return stored;
};

const find = (data: Collection, id: string): Note | undefined => data.notes.find((note) => note.id === id);

export const toggleTag = (data: Collection, id: string, tag: string): Note | undefined => {
  const note = find(data, id);
  if (note) {
    note.tags = note.tags.includes(tag) ? note.tags.filter((name) => name !== tag) : [...note.tags, tag];
  }
  return note;
};

/** Sets the AI summary of a note, or removes it when `summary` is left out. */
export const setSummary = (data: Collection, id: string, summary?: string): Note | undefined => {
  const note = find(data, id);
  if (note) {
    if (summary === undefined) {
      delete note.summary;
    } else {
      note.summary = summary;
    }
  }
  return note;
};

export const togglePinned = (data: Collection, id: string): Note | undefined => {
  const note = find(data, id);
  if (note) {
    if (note.pinned) {
      // Left out rather than set to false, so a note that is not pinned is stored as it always was
      delete note.pinned;
    } else {
      note.pinned = true;
    }
  }
  return note;
};

export const duplicateNote = (
  data: Collection,
  id: string,
  options: { now: Date; newId: () => string },
): Note | undefined => {
  const source = find(data, id);
  if (!source) {
    return undefined;
  }
  const now = options.now.toISOString();
  const copy: Note = {
    id: options.newId(),
    title: fitUniqueTitle(source.title, titles(data), MAX_TITLE_LENGTH),
    ...(source.icon === undefined ? {} : { icon: source.icon }),
    body: source.body,
    tags: [...source.tags],
    is_draft: source.is_draft,
    ...(source.summary === undefined ? {} : { summary: source.summary }),
    createdAt: now,
    updatedAt: now,
  };
  data.notes.push(copy);
  return copy;
};

export type Rename = "renamed" | "same" | "taken" | "gone";

export const renameNote = (data: Collection, id: string, title: string, now: Date): Rename => {
  const note = find(data, id);
  if (!note) {
    return "gone";
  }
  if (note.title === title) {
    return "same";
  }
  if (titleTaken(data, title, note)) {
    return "taken";
  }
  note.title = title;
  note.updatedAt = now.toISOString();
  return "renamed";
};

/** Puts the tag on the note or takes it off, and adds a tag that is new to the tag list. */
export const toggleTagWithList = (data: Collection, id: string, tag: string, color: () => string): Note | undefined => {
  const note = toggleTag(data, id, tag);
  if (note?.tags.includes(tag)) {
    registerTags(data, [tag], color);
  }
  return note;
};

export const deleteNotes = (data: Collection, ids: string[]): Note[] => {
  const gone = data.notes.filter((note) => ids.includes(note.id));
  if (gone.length > 0) {
    data.notes = data.notes.filter((note) => !ids.includes(note.id));
  }
  return gone;
};

/** True when a tag with this name exists already, whatever its capitals. */
export const tagNameTaken = (tags: Tag[], name: string, except?: string): boolean =>
  tags.some((tag) => tag.name.toLocaleLowerCase() === name.toLocaleLowerCase() && tag.name !== except);

export const addTag = (data: Collection, tag: Tag): "saved" | "taken" => {
  if (tagNameTaken(data.tags, tag.name)) {
    return "taken";
  }
  data.tags.push({ name: tag.name, color: tag.color });
  return "saved";
};

/** Changes a tag's name and color. A new name is carried over to every note that has the tag. */
export const updateTag = (data: Collection, currentName: string, tag: Tag): "saved" | "taken" | "gone" => {
  if (!data.tags.some((known) => known.name === currentName)) {
    return "gone";
  }
  if (tagNameTaken(data.tags, tag.name, currentName)) {
    return "taken";
  }
  data.tags = data.tags.map((known) =>
    known.name === currentName ? { ...known, name: tag.name, color: tag.color } : known,
  );
  if (tag.name !== currentName) {
    for (const note of data.notes) {
      if (note.tags.includes(currentName)) {
        note.tags = [...new Set(note.tags.map((name) => (name === currentName ? tag.name : name)))];
      }
    }
  }
  return "saved";
};

/** Removes tags from the tag list and from every note. */
export const deleteTags = (data: Collection, names: string[]): void => {
  data.tags = data.tags.filter((tag) => !names.includes(tag.name));
  for (const note of data.notes) {
    if (note.tags.some((name) => names.includes(name))) {
      note.tags = note.tags.filter((name) => !names.includes(name));
    }
  }
};

/** Adds the tags that are not in the tag list yet, so they show up in the tag pickers. */
export const registerTags = (data: Collection, names: string[], color: () => string): void => {
  const known = new Set(data.tags.map((tag) => tag.name));
  for (const name of names) {
    if (!known.has(name)) {
      known.add(name);
      data.tags.push({ name, color: color() });
    }
  }
};

export interface MarkdownFile {
  /** The file's name without its extension. */
  name: string;
  content: string;
  createdAt?: Date;
}

export const importMarkdownFiles = (
  data: Collection,
  files: MarkdownFile[],
  options: { now: Date; newId: () => string; tagColor: () => string },
): Note[] => {
  const takenTitles = titles(data);
  // The published version told notes apart by their creation time; keeping the times
  // distinct costs nothing and keeps the data in the shape that version expects
  const takenTimes = new Set(data.notes.map((note) => new Date(note.createdAt).getTime()));
  const imported = files.map((file) => {
    const parsed = parseMarkdownNote(file.content);
    const title = makeUniqueTitle(file.name.trim() || getH1Title(parsed.body) || "Untitled note", takenTitles);
    takenTitles.add(title);

    const known = [parsed.createdAt, file.createdAt].find((date) => date !== undefined && !isNaN(date.getTime()));
    let createdAt = known ?? options.now;
    while (takenTimes.has(createdAt.getTime())) {
      createdAt = new Date(createdAt.getTime() + 1);
    }
    takenTimes.add(createdAt.getTime());

    const note: Note = {
      id: options.newId(),
      title,
      icon: parsed.icon ?? DEFAULT_ICON,
      body: parsed.body,
      tags: parsed.tags ?? [],
      is_draft: false,
      createdAt: createdAt.toISOString(),
      updatedAt: options.now.toISOString(),
    };
    return note;
  });
  data.notes.push(...imported);
  registerTags(
    data,
    imported.flatMap((note) => note.tags),
    options.tagColor,
  );
  return imported;
};
