// What the Quick Notes widgets show in Root Search: which notes, and what each one says.
// No Raycast in here; `components/notesWidget.tsx` only draws what this hands it.
import { format } from "date-fns";
import { marked } from "marked";
import striptags from "striptags";
import { DEFAULT_ICON } from "./edits";
import { DATE_FORMAT, sortNotes } from "./listing";
import { sliceWhole } from "./text";
import type { Note, Tag } from "./types";

/** Raycast shows up to this many items on a list card. */
export const WIDGET_NOTES = 12;

/** Which notes a widget shows; the first is what it shows until the setting is changed. */
export const SHOWS = ["pinned-then-recent", "pinned", "recent"] as const;
export type Show = (typeof SHOWS)[number];

/**
 * The two widgets: `Quick Notes` lists one note per line, the way Raycast's own Notes widget
 * does, and `Note Cards` shows fewer notes, each with its first lines.
 */
export type Layout = "list" | "cards";

// The first lines never need more of a note than this, so a long note is not parsed in full
const SCANNED = 4000;
const LINES = 8;
const LENGTH = 160;

// The parts of a parsed piece of Markdown that are read here
interface Part {
  type: string;
  text?: string;
  href?: string;
  tokens?: Part[];
  ordered?: boolean;
  start?: number | "";
  items?: (Part & { task?: boolean; checked?: boolean })[];
  header?: { tokens?: Part[] }[];
  rows?: { tokens?: Part[] }[][];
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

// The character references people type or paste. A name that is not known stays as it was
// written. A number that is no character reads as the replacement character, which is how
// Markdown shows it, and what newer versions of the parser hand over already.
const decode = (text: string): string =>
  text.replace(
    /&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi,
    (reference, decimal?: string, hex?: string, name?: string) => {
      if (name) {
        return NAMED[name.toLowerCase()] ?? reference;
      }
      const code = decimal ? Number.parseInt(decimal, 10) : Number.parseInt(hex as string, 16);
      const isCharacter = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return isCharacter ? String.fromCodePoint(code) : "\uFFFD";
    },
  );

// The text of a line's parts as it reads once rendered: no emphasis marks, a link's text
// instead of its address, a picture's description instead of the picture
const inline = (parts: Part[] = []): string =>
  parts
    .map((part) => {
      switch (part.type) {
        case "br":
          return "\n";
        case "escape":
        case "codespan":
        case "image":
          return part.text ?? "";
        case "html":
          return /^<br\s*\/?>$/i.test((part.text ?? "").trim()) ? "\n" : striptags(part.text ?? "");
        case "link":
          return inline(part.tokens) || (part.href ?? "");
        case "text":
          return part.tokens ? inline(part.tokens) : decode(part.text ?? "");
        default:
          // Bold, italic, struck through: whatever wraps more text
          return inline(part.tokens);
      }
    })
    .join("");

// Adds what the blocks say to `lines`, one entry per line of the note as a reader sees it
const read = (blocks: Part[] = [], lines: string[]): void => {
  const add = (text: string): void => {
    for (const line of text.split("\n")) {
      const clean = line.replace(/\s+/g, " ").trim();
      if (clean !== "") {
        lines.push(clean);
      }
    }
  };
  for (const block of blocks) {
    if (lines.length >= LINES) {
      return;
    }
    switch (block.type) {
      case "heading":
      case "paragraph":
      case "text":
        add(block.tokens ? inline(block.tokens) : decode(block.text ?? ""));
        break;
      case "code":
        add(block.text ?? "");
        break;
      case "html":
        add(striptags(block.text ?? ""));
        break;
      case "blockquote":
        read(block.tokens, lines);
        break;
      case "list":
        (block.items ?? []).forEach((item, index) => {
          const own: string[] = [];
          read(item.tokens, own);
          if (own.length > 0) {
            // A checkbox says whether the item is done; a number says which step it is.
            // A plain bullet says nothing the separator between lines does not say.
            const mark = item.task
              ? item.checked
                ? "☑ "
                : "☐ "
              : block.ordered
                ? `${Number(block.start || 1) + index}. `
                : "";
            lines.push(mark + own[0], ...own.slice(1));
          }
        });
        break;
      case "table":
        for (const row of [block.header ?? [], ...(block.rows ?? [])]) {
          add(
            row
              .map((cell) => inline(cell.tokens).trim())
              .filter((cell) => cell !== "")
              .join(" | "),
          );
        }
        break;
      default:
        // Blank lines, rules and link definitions say nothing
        break;
    }
  }
};

const sameText = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

const ENDS_A_PHRASE = /[.,;:!?…。、，；：！？]$/u;

// Lines become one line of text. A line that ends in punctuation already stands apart from
// the next; any other is set apart with a dot.
const joinLines = (lines: string[]): string =>
  lines.reduce((text, line) => (text === "" ? line : `${text}${ENDS_A_PHRASE.test(text) ? " " : " · "}${line}`), "");

const shorten = (text: string, length: number): string => {
  if (text.length <= length) {
    return text;
  }
  const head = sliceWhole(text, 0, length);
  // Back to the last whole word, unless the room ends just where a word does or the
  // last word is most of what there is
  const endsOnWord = /\s/.test(text.charAt(head.length));
  const lastSpace = head.lastIndexOf(" ");
  const kept = endsOnWord || lastSpace < length / 2 ? head : head.slice(0, lastSpace);
  return `${kept.replace(/[\s·.,;:!?…]+$/u, "")}…`;
};

/**
 * The first lines of a note as one line of plain text, for a card that has room for a
 * sentence or two: "Milk · Eggs · ☐ Call the bank". Markdown syntax is left out, and so is
 * a first line that only repeats the note's title. Empty for a note without text.
 */
export const firstLines = (body: string, title = "", length = LENGTH): string => {
  let source = body.replace(/\r\n?/g, "\n");
  if (source.length > SCANNED) {
    const lastLineEnd = source.lastIndexOf("\n", SCANNED);
    source = lastLineEnd > 0 ? source.slice(0, lastLineEnd) : sliceWhole(source, 0, SCANNED);
  }
  let lines: string[] = [];
  try {
    read(marked.lexer(source) as unknown as Part[], lines);
  } catch {
    // Text the Markdown parser cannot make sense of is shown as it was written
    lines = source
      .split("\n")
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter((line) => line !== "");
  }
  if (lines.length > 0 && title.trim() !== "" && sameText(lines[0], title)) {
    lines.shift();
  }
  return shorten(joinLines(lines.slice(0, LINES)), length);
};

// Working out the first lines means parsing the note's Markdown, so it is done once per
// version of a note
const remembered = new WeakMap<Note, string>();

const firstLinesOf = (note: Note): string => {
  let lines = remembered.get(note);
  if (lines === undefined) {
    lines = firstLines(note.body, note.title);
    remembered.set(note, lines);
  }
  return lines;
};

/**
 * The notes the widget shows, the most important first: narrow cards and the limit of
 * `WIDGET_NOTES` leave the last ones out. "Recent" is the order `View Notes` lists notes in
 * when it sorts by Updated At.
 */
export const widgetNotes = (notes: Note[], show: Show, limit = WIDGET_NOTES): Note[] => {
  const recent = sortNotes(notes, "updated");
  const pinned = recent.filter((note) => note.pinned);
  if (show === "pinned") {
    return pinned.slice(0, limit);
  }
  if (show === "recent") {
    return recent.slice(0, limit);
  }
  return [...pinned, ...recent.filter((note) => !note.pinned)].slice(0, limit);
};

export interface WidgetItem {
  id: string;
  /** The line that stands out: the note's title in a list, its first lines on a card, or its title if it has none. */
  title: string;
  /** The quieter text above it on a card: the note's title, when the first lines stand out. */
  subtitle?: string;
  icon: string;
  /** The color name of the note's first tag that is in the tag list, to tint the icon with. */
  color?: string;
  /** What hovering the icon tells: the note's tags and when it was last updated. */
  tooltip: string;
  marker?: "pinned" | "draft";
  /** The note's text in full, for copying. */
  body: string;
}

/** What opens from the card itself: `View Notes`, or `Create Note`. */
export type CardAction = "view" | "create";

export interface WidgetCard {
  items: WidgetItem[];
  /**
   * What the card says when it has no notes to show. Raycast makes the subtitle, below the
   * title, the line that stands out, so it says what to do, in few words for the narrowest card.
   */
  empty: { title: string; subtitle: string };
  /** The card's own actions, the one Enter runs first. */
  actions: CardAction[];
}

const tooltipOf = (note: Note): string => {
  const updated = new Date(note.updatedAt);
  const when = Number.isNaN(updated.getTime()) ? "" : `Last updated ${format(updated, DATE_FORMAT)}`;
  return [note.tags.join(", "), when].filter((part) => part !== "").join(" · ") || note.title;
};

const UNTITLED = "Untitled note";

/**
 * What a widget shows for these notes and tags. `show` is its Notes to Show preference as
 * Raycast hands it over; a value that is missing or unknown counts as the first choice.
 */
export const widgetCard = (
  store: { status: "ok" | "unreadable"; notes: Note[]; tags: Tag[] },
  { layout, show: setting }: { layout: Layout; show?: unknown },
): WidgetCard => {
  const show = SHOWS.includes(setting as Show) ? (setting as Show) : SHOWS[0];

  if (store.status === "unreadable") {
    // `View Notes` is where the notes can be brought back; nothing is offered that saves
    return {
      items: [],
      empty: { title: "Notes can't be read", subtitle: "Open View Notes to fix it" },
      actions: ["view"],
    };
  }

  const tagColors = new Map(store.tags.map((tag) => [tag.name, tag.color]));
  const items = widgetNotes(store.notes, show).map((note): WidgetItem => {
    const title = note.title.trim() === "" ? UNTITLED : note.title;
    const lines = layout === "cards" ? firstLinesOf(note) : "";
    const tag = note.tags.find((name) => tagColors.has(name));
    return {
      id: note.id,
      title: lines || title,
      subtitle: lines ? title : undefined,
      icon: note.icon || DEFAULT_ICON,
      color: tag === undefined ? undefined : tagColors.get(tag),
      tooltip: tooltipOf(note),
      // Where every note is a pinned one, saying so on each tells nothing
      marker: note.pinned && show !== "pinned" ? "pinned" : note.is_draft ? "draft" : undefined,
      body: note.body,
    };
  });

  const noNotes = store.notes.length === 0;
  return {
    items,
    empty:
      !noNotes && show === "pinned"
        ? { title: "No pinned notes", subtitle: "Pin one in View Notes" }
        : { title: "No notes yet", subtitle: "Create your first note" },
    actions: noNotes ? ["create", "view"] : ["view", "create"],
  };
};
