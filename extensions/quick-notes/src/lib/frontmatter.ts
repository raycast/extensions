import { format } from "date-fns";

// Local time without a UTC offset, e.g. 2026-05-07 10:00:00; Jekyll and
// JS `new Date()` both treat offset-less dates as local/site time
const FRONTMATTER_DATE_FORMAT = "yyyy-MM-dd HH:mm:ss";

const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const KEY_LINE = /^([A-Za-z_][\w-]*):\s*(.*)$/;
const LIST_ITEM = /^\s*-\s*(.*)$/;

// Written with a char code so no invisible character has to live in this file
const BOM = String.fromCharCode(0xfeff);
export const stripBom = (text: string): string => (text.startsWith(BOM) ? text.slice(1) : text);

/** The parts of a note that end up in its Markdown file. */
export interface MarkdownNoteInput {
  title: string;
  body: string;
  tags: string[];
  icon?: string;
  createdAt: string | Date;
}

export interface ParsedMarkdownNote {
  title?: string;
  icon?: string;
  tags?: string[];
  createdAt?: Date;
  body: string;
  hasFrontmatter: boolean;
}

const quoteYamlValue = (value: string): string => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

const unquoteYamlValue = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\(.)/g, "$1");
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
};

const parseYamlList = (value: string): string[] => {
  const inner = value.trim().replace(/^\[/, "").replace(/\]$/, "");
  // A quoted item may follow a space (`"a", "b, c"`), and may itself contain commas
  const items = inner.match(/\s*"(?:[^"\\]|\\.)*"|\s*'(?:[^']|'')*'|[^,]+/g) ?? [];
  return items.map(unquoteYamlValue).filter((item) => item !== "");
};

// Collects `- item` lines following a key, e.g. Obsidian-style block tags
const parseYamlBlockList = (lines: string[], start: number): string[] => {
  const items: string[] = [];
  for (let i = start; i < lines.length; i++) {
    const item = lines[i].match(LIST_ITEM);
    if (!item) {
      break;
    }
    items.push(unquoteYamlValue(item[1]));
  }
  return items.filter((item) => item !== "");
};

const parseTags = (value: string, lines: string[], next: number): string[] =>
  value.trim() === "" ? parseYamlBlockList(lines, next) : parseYamlList(value);

const parseDate = (value: string): Date | undefined => {
  const date = new Date(value.trim());
  return isNaN(date.getTime()) ? undefined : date;
};

const titleLine = (note: MarkdownNoteInput) => `title: ${quoteYamlValue(note.title)}`;
const dateLine = (note: MarkdownNoteInput) => `date: ${format(new Date(note.createdAt), FRONTMATTER_DATE_FORMAT)}`;
const iconLine = (note: MarkdownNoteInput) => `icon: ${quoteYamlValue(note.icon ?? "")}`;
const tagsLine = (note: MarkdownNoteInput) => `tags: [${note.tags.map(quoteYamlValue).join(", ")}]`;

// The H1 title followed by the body, as it appears below the frontmatter
const renderBody = (note: MarkdownNoteInput): string => {
  const body = note.body.replace(/^\s*\n/, "");
  const firstLine = body.split("\n", 1)[0]?.trimEnd();
  const heading = firstLine === `# ${note.title}` ? "" : `# ${note.title}\n\n`;
  const trailingNewline = body.endsWith("\n") || body === "" ? "" : "\n";
  return `${heading}${body}${trailingNewline}`;
};

/** A note as a Markdown file: YAML frontmatter, then an H1 title. Works with GitHub Pages / Jekyll and Obsidian. */
export const serializeNoteToMarkdown = (note: MarkdownNoteInput): string => {
  const lines = ["---", titleLine(note), dateLine(note)];
  if (note.icon) {
    lines.push(iconLine(note));
  }
  if (note.tags.length > 0) {
    lines.push(tagsLine(note));
  }
  lines.push("---", "");
  return `${lines.join("\n")}\n${renderBody(note)}`;
};

/** Reads a Markdown file's YAML frontmatter and strips it, along with the generated H1 title, from the body. */
export const parseMarkdownNote = (fileContent: string): ParsedMarkdownNote => {
  // Some Windows editors put a byte order mark in front, which would hide the frontmatter
  const content = stripBom(fileContent);
  const result: ParsedMarkdownNote = { body: content, hasFrontmatter: false };

  const match = content.match(FRONTMATTER);
  if (match) {
    result.hasFrontmatter = true;
    result.body = content.slice(match[0].length);
    const fmLines = match[1].split(/\r?\n/);
    for (let i = 0; i < fmLines.length; i++) {
      const kv = fmLines[i].match(KEY_LINE);
      if (!kv) {
        continue;
      }
      const [, key, value] = kv;
      if (key === "title") {
        result.title = unquoteYamlValue(value);
      } else if (key === "icon") {
        result.icon = unquoteYamlValue(value);
      } else if (key === "tags") {
        result.tags = parseTags(value, fmLines, i + 1);
      } else if (key === "date") {
        const date = parseDate(value);
        if (date) {
          result.createdAt = date;
        }
      }
    }
  }

  result.body = result.body.replace(/^\s*\n/, "").trimEnd();
  if (result.title) {
    const lines = result.body.split("\n");
    if (lines[0]?.trimEnd() === `# ${result.title}`) {
      result.body = lines
        .slice(1)
        .join("\n")
        .replace(/^\s*\n/, "");
    }
  }
  return result;
};

const KNOWN_KEYS = ["title", "date", "icon", "tags"] as const;
type KnownKey = (typeof KNOWN_KEYS)[number];
const isKnownKey = (key: string): key is KnownKey => (KNOWN_KEYS as readonly string[]).includes(key);

interface Entry {
  key?: string;
  value: string;
  lines: string[];
}

// Groups frontmatter lines into entries: a `key:` line with the lines that continue it
// (indented lines and list items), or a single line that belongs to no key
const splitEntries = (lines: string[]): Entry[] => {
  const entries: Entry[] = [];
  let current: Entry | undefined;
  let blanks: string[] = [];
  const flushBlanks = () => {
    entries.push(...blanks.map((line) => ({ value: "", lines: [line] })));
    blanks = [];
  };
  for (const line of lines) {
    const kv = line.match(KEY_LINE);
    if (kv) {
      flushBlanks();
      current = { key: kv[1], value: kv[2], lines: [line] };
      entries.push(current);
    } else if (line.trim() === "") {
      blanks.push(line);
    } else if (current && (/^\s/.test(line) || LIST_ITEM.test(line))) {
      // Blank lines inside a multi-line value stay with it
      current.lines.push(...blanks, line);
      blanks = [];
    } else {
      flushBlanks();
      current = undefined;
      entries.push({ value: "", lines: [line] });
    }
  }
  flushBlanks();
  return entries;
};

const sameSecond = (a: Date, b: Date): boolean => Math.floor(a.getTime() / 1000) === Math.floor(b.getTime() / 1000);

const sameList = (a: string[], b: string[]): boolean => a.length === b.length && a.every((item, i) => item === b[i]);

// The lines for one known key: the file's own when they already say what the note says, otherwise
// the line `serializeNoteToMarkdown` writes, and none when the note has no value for the key
const knownLines = (key: KnownKey, note: MarkdownNoteInput, existing?: Entry): string[] => {
  const single = existing?.lines.length === 1;
  switch (key) {
    case "title":
      return existing && single && unquoteYamlValue(existing.value) === note.title ? existing.lines : [titleLine(note)];
    case "date": {
      const date = existing && single ? parseDate(existing.value) : undefined;
      return existing && date && sameSecond(date, new Date(note.createdAt)) ? existing.lines : [dateLine(note)];
    }
    case "icon":
      if (!note.icon) {
        return [];
      }
      return existing && single && unquoteYamlValue(existing.value) === note.icon ? existing.lines : [iconLine(note)];
    case "tags":
      if (existing && sameList(parseTags(existing.value, existing.lines, 1), note.tags)) {
        return existing.lines;
      }
      return note.tags.length > 0 ? [tagsLine(note)] : [];
  }
};

/**
 * Renders a note for a file that already exists. Frontmatter lines Quick Notes does not
 * manage (`aliases`, `layout`, comments…) stay where they are, and a managed line is left
 * untouched when it already matches the note. The title heading and body always come from
 * the note. For a file Quick Notes wrote, this gives exactly what `serializeNoteToMarkdown` gives.
 */
export const renderNoteFile = (note: MarkdownNoteInput, existingContent?: string): string => {
  const match = existingContent === undefined ? null : stripBom(existingContent).match(FRONTMATTER);
  if (!match) {
    return serializeNoteToMarkdown(note);
  }

  const entries = splitEntries(match[1].split(/\r?\n/));
  const existing = new Map<KnownKey, Entry>();
  for (const entry of entries) {
    // Like the parser, the last of a repeated key is the one that counts
    if (entry.key !== undefined && isKnownKey(entry.key)) {
      existing.set(entry.key, entry);
    }
  }

  // Every line stays in its place. A managed key is written where the file first has it...
  const blocks: { key?: KnownKey; lines: string[] }[] = [];
  const placed = new Set<KnownKey>();
  for (const entry of entries) {
    if (entry.key === undefined || !isKnownKey(entry.key)) {
      blocks.push({ lines: entry.lines });
    } else if (!placed.has(entry.key)) {
      placed.add(entry.key);
      blocks.push({ key: entry.key, lines: knownLines(entry.key, note, existing.get(entry.key)) });
    }
  }
  // ...and one the file does not have yet goes right after the managed keys that precede it
  KNOWN_KEYS.forEach((key, order) => {
    if (placed.has(key)) {
      return;
    }
    const earlier: readonly string[] = KNOWN_KEYS.slice(0, order);
    let after = -1;
    blocks.forEach((block, index) => {
      if (block.key !== undefined && earlier.includes(block.key)) {
        after = index;
      }
    });
    blocks.splice(after + 1, 0, { key, lines: knownLines(key, note) });
  });

  const lines = ["---", ...blocks.flatMap((block) => block.lines), "---", ""];
  return `${lines.join("\n")}\n${renderBody(note)}`;
};
