import slugify from "slugify";
import { hashText } from "./ids";

const EXTENSION = ".md";
// The longest name the usual file systems store (APFS, NTFS, exFAT, ext4)
const MAX_NAME_BYTES = 255;

// Characters Windows does not allow in a file name (plus control characters); "/" is not allowed anywhere
const UNSAFE_CHARS = new Set('<>:"/\\|?*');
const isUnsafeChar = (char: string): boolean => UNSAFE_CHARS.has(char) || char.charCodeAt(0) < 32;
const hasUnsafeChar = (text: string): boolean => [...text].some(isUnsafeChar);
const stripUnsafeChars = (text: string): string => [...text].filter((char) => !isUnsafeChar(char)).join("");
const hasPathSeparator = (text: string): boolean =>
  [...text].some((char) => char === "/" || char === "\\" || char.charCodeAt(0) === 0);
const WINDOWS_DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

const byteLength = (text: string): number => Buffer.byteLength(text, "utf8");
const MAX_BASE_BYTES = MAX_NAME_BYTES - byteLength(EXTENSION);

/** The file name the published version gives a note: its slugified title. */
export const slugFileName = (title: string): string => `${slugify(title)}${EXTENSION}`;

const hasLetterOrDigit = (text: string): boolean => /[\p{L}\p{N}]/u.test(text);

// Whether the published name can be used as it is. Everything that works today passes.
const isUsableSlug = (slug: string, title: string, platform: NodeJS.Platform): boolean => {
  if (slug === "" || byteLength(slug) > MAX_BASE_BYTES || hasPathSeparator(slug)) {
    return false;
  }
  // slugify dropped every letter of the title (`:-""` for `日本: "語"`), so the name says nothing
  if (!hasLetterOrDigit(slug) && hasLetterOrDigit(title)) {
    return false;
  }
  if (platform === "win32" && (hasUnsafeChar(slug) || WINDOWS_DEVICE_NAME.test(slug))) {
    return false;
  }
  return true;
};

const truncateToBytes = (text: string, maxBytes: number): string => {
  if (byteLength(text) <= maxBytes) {
    return text;
  }
  let result = "";
  for (const char of text) {
    if (byteLength(result + char) > maxBytes) {
      break;
    }
    result += char;
  }
  return result;
};

// Used only when the slug cannot be a file name here: it has nothing of the title left (Chinese,
// Japanese, Korean, Hebrew, Thai, emoji…), is too long, or has characters or a name Windows rejects
const fallbackBase = (title: string, slug: string): string => {
  let base = hasLetterOrDigit(slug)
    ? // Closest to the published name: the slug with only the offending characters taken out
      stripUnsafeChars(slug)
        .replace(/-{2,}/g, "-")
        .replace(/^-+|-+$/g, "")
    : // slugify dropped what matters, so keep the title's own characters
      stripUnsafeChars(title.normalize("NFC"))
        .trim()
        .replace(/\s+/g, "-")
        .replace(/^[.-]+|[.-]+$/g, "");
  if (base === "") {
    base = "note";
  }
  if (WINDOWS_DEVICE_NAME.test(base)) {
    base = `${base}_`;
  }
  if (byteLength(base) > MAX_BASE_BYTES) {
    base = `${truncateToBytes(base, MAX_BASE_BYTES - 9)}-${hashText(title).slice(0, 8)}`;
  }
  return base;
};

/** A note's file name without extension or number: the slug wherever that works. */
export const fileBaseName = (title: string, platform: NodeJS.Platform): string => {
  const slug = slugify(title);
  return isUsableSlug(slug, title, platform) ? slug : fallbackBase(title, slug);
};

// `Title-2.md`; a very long title is cut so that the name still fits
const numberedName = (base: string, number: number): string => {
  const suffix = `-${number}${EXTENSION}`;
  return `${truncateToBytes(base, MAX_NAME_BYTES - byteLength(suffix))}${suffix}`;
};

/** The name for a copy of a note that is set aside, e.g. `Title (Raycast version 2026-12-07 10.00.00).md`. */
export const labelledFileName = (title: string, label: string, platform: NodeJS.Platform): string => {
  const suffix = ` (${label})${EXTENSION}`;
  return `${truncateToBytes(fileBaseName(title, platform), MAX_NAME_BYTES - byteLength(suffix))}${suffix}`;
};

/** How file names are compared: most folders ignore case and the way accented characters are encoded. */
export const fileNameKey = (name: string, caseSensitive = false): string => {
  const normalized = name.normalize("NFC");
  return caseSensitive ? normalized : normalized.toLowerCase();
};

/** A folder that holds two names differing only in case evidently tells them apart. */
export const isCaseSensitiveListing = (names: string[]): boolean => {
  const seen = new Set<string>();
  for (const name of names) {
    const key = fileNameKey(name);
    if (seen.has(key)) {
      return true;
    }
    seen.add(key);
  }
  return false;
};

export interface NameRequest {
  id: string;
  title: string;
  createdAt: string;
  /** The file this note was last written to or read from, if known. */
  recordedFile?: string;
  /** The note was created just now, so no file in the folder can be its own yet. */
  isNew?: boolean;
}

export interface ExistingFile {
  name: string;
  /** The title in the file's frontmatter, when the file was read and has one. */
  title?: string;
  /** The file belongs to something else for certain, so no note may be given its name. */
  reserved?: boolean;
}

/**
 * Decides which file each note is written to.
 *
 * - A note keeps the file it already has while that name still fits its title.
 * - Otherwise it gets its plain name (`Title.md`), which is what the published version uses.
 * - When two notes would share a name, the one the file already belongs to keeps it (or the
 *   older note, if neither has it yet) and the other gets `Title-2.md`, `Title-3.md`…
 * - A name is never handed out if a file that belongs to something else already has it.
 */
export const allocateFileNames = (
  notes: NameRequest[],
  existing: ExistingFile[],
  platform: NodeJS.Platform,
  caseSensitive = isCaseSensitiveListing(existing.map((file) => file.name)),
  /** Names already given to other notes. */
  reservedNames: Iterable<string> = [],
): Map<string, string> => {
  const key = (name: string) => fileNameKey(name, caseSensitive);
  const existingByKey = new Map(existing.map((file) => [key(file.name), file]));
  const bases = new Map(notes.map((note) => [note.id, fileBaseName(note.title, platform)]));
  const assigned = new Map<string, string>();
  const taken = new Set<string>([...reservedNames].map(key));

  const assign = (note: NameRequest, name: string) => {
    // Spell the name the way the folder does, if the file is already there
    assigned.set(note.id, existingByKey.get(key(name))?.name ?? name);
    taken.add(key(name));
  };

  // The note's plain name or one of its numbered names
  const fitsTitle = (file: string, base: string): boolean => {
    const fileKey = key(file);
    if (fileKey === key(`${base}${EXTENSION}`)) {
      return true;
    }
    const number = /-([1-9]\d{0,8})\.md$/.exec(fileKey)?.[1];
    return number !== undefined && fileKey === key(numberedName(base, Number(number)));
  };

  for (const note of notes) {
    if (
      note.recordedFile &&
      fitsTitle(note.recordedFile, bases.get(note.id) ?? "") &&
      !taken.has(key(note.recordedFile))
    ) {
      assign(note, note.recordedFile);
    }
  }

  const hasFileElsewhere = (note: NameRequest) =>
    note.recordedFile !== undefined && existingByKey.has(key(note.recordedFile));
  const namesNote = (file: ExistingFile | undefined, note: NameRequest) =>
    file !== undefined && file.title !== undefined && file.title === note.title;
  // Whether `note` may be given a name that `file` (if any) currently has
  const isFree = (file: ExistingFile | undefined, note: NameRequest, plain: boolean): boolean => {
    if (!file) {
      return true;
    }
    if (file.reserved || hasFileElsewhere(note)) {
      return false;
    }
    // The published version always wrote a note to its plain name, so a file there is the
    // note's own unless the note is known to live elsewhere or did not exist until now
    return namesNote(file, note) || (plain && !note.recordedFile && !note.isNew);
  };

  // The name another note's record holds is not handed out, even while no file is there: that
  // record would take whatever is written under the name for its own note's file
  const holders = new Map(
    notes.flatMap((note): [string, string][] => (note.recordedFile ? [[key(note.recordedFile), note.id]] : [])),
  );
  const isHeld = (name: string, note: NameRequest): boolean => (holders.get(key(name)) ?? note.id) !== note.id;

  const time = (note: NameRequest) => new Date(note.createdAt).getTime() || 0;
  const plainName = (note: NameRequest) => `${bases.get(note.id)}${EXTENSION}`;
  const waiting = notes
    .filter((note) => !assigned.has(note.id))
    .map((note, index) => ({ note, index, named: namesNote(existingByKey.get(key(plainName(note))), note) }))
    // A note whose title is in the file goes first, then the oldest
    .sort((a, b) => Number(b.named) - Number(a.named) || time(a.note) - time(b.note) || a.index - b.index)
    .map(({ note }) => note);

  const numbered: NameRequest[] = [];
  for (const note of waiting) {
    const name = plainName(note);
    if (!taken.has(key(name)) && !isHeld(name, note) && isFree(existingByKey.get(key(name)), note, true)) {
      assign(note, name);
    } else {
      numbered.push(note);
    }
  }
  for (const note of numbered) {
    for (let i = 2; ; i++) {
      const name = numberedName(bases.get(note.id) ?? "", i);
      if (!taken.has(key(name)) && !isHeld(name, note) && isFree(existingByKey.get(key(name)), note, false)) {
        assign(note, name);
        break;
      }
    }
  }
  return assigned;
};
