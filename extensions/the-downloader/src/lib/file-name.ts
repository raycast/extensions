// The Video: File Name preference, turned into the name part of yt-dlp's `-o` template. No Raycast here: the
// commands read the preference (`config.ts`) and the finished template travels in a job's order, so the worker never
// needs this. Our own tokens, not yt-dlp's `%(…)s` syntax: whatever the person types outside a token is literal text.

/** The preference's default, which names files exactly as they were named before the preference existed. */
export const DEFAULT_FILE_NAME_TEXT = "{title} ({id})";

export const FILE_NAME_TOKENS = ["title", "id", "uploader", "date", "site", "resolution"] as const;
export type FileNameToken = (typeof FILE_NAME_TOKENS)[number];

/**
 * One piece of a template: literal text, or a token. A token that may be missing (`OPTIONAL`) carries the separator
 * text around it that goes away with it (`before`, `after`), so a missing uploader leaves no dangling ` - `.
 */
export type FileNamePiece =
  { kind: "text"; text: string } | { kind: "token"; token: FileNameToken; before: string; after: string };

export type FileName = {
  /** The template in force, as it reads in the preference (tokens in lower case, the text as cleaned). */
  readonly text: string;
  readonly pieces: readonly FileNamePiece[];
  /** `{title} ({id})`: named byte for byte as before the preference existed. */
  readonly isDefault: boolean;
  /** An audio download: `{resolution}` has nothing to say there and is left out with its separators. */
  readonly audio?: boolean;
};

/** The preference read: a template, or why the typed text can't be one (the default is used then). */
export type FileNameRead = { ok: true; fileName: FileName } | { ok: false; typed: string; reason: string };

/** Tokens that a site may not give: missing, they leave nothing behind (no `NA`). */
const OPTIONAL = new Set<FileNameToken>(["uploader", "date", "site", "resolution"]);

/**
 * Characters no file name may hold on Windows, and control characters: removed from the typed text on every platform,
 * so a template means the same file on both. `/` and `\` are refused instead (see `readFileName`).
 */
// eslint-disable-next-line no-control-regex
const FORBIDDEN_RE = /[\u0000-\u001f\u007f<>:"|?*]/g;
/** Text that goes away with a missing token next to it: spaces and the usual separators, never a letter or a bracket. */
const SEPARATOR = "[ \\-–—_.,;·~+•]";
const TRAILING_SEPARATOR_RE = new RegExp(`${SEPARATOR}+$`);
const LEADING_SEPARATOR_RE = new RegExp(`^${SEPARATOR}+`);
const TRAILING_OPEN_BRACKET_RE = new RegExp(`${SEPARATOR}*\\[$`);
const LEADING_CLOSE_BRACKET_RE = new RegExp(`^\\]${SEPARATOR}*`);

const utf8 = (text: string) => Buffer.byteLength(text, "utf8");

/**
 * Bytes of the name each kind of download may fill before yt-dlp's own additions (`.f137.mp4.part-Frag12.part`, a
 * longer id than the reserve, a playlist number of five digits), which keeps the whole name under 255 bytes. The
 * default template keeps the title budgets it always had (`DEFAULT_TITLE`).
 */
const TOTAL = { plain: 200, suffix: 180, playlist: 185, live: 180 } as const;
type Variant = keyof typeof TOTAL;
const DEFAULT_TITLE: Record<Variant, number> = { plain: 180, suffix: 160, playlist: 170, live: 160 };
/** Room kept for fields that are not cut: an id (most are 11 to 24 bytes), a date, a resolution; a site is cut at 40. */
const RESERVE: Partial<Record<FileNameToken, number>> = { id: 24, date: 10, resolution: 6, site: 40 };
const MAX_UPLOADER = 60;
/** Below these a template's text crowds out what it is for: it is refused as too long. */
const MIN_TITLE = 40;
const MIN_UPLOADER = 16;

function textOf(pieces: readonly FileNamePiece[]): string {
  return pieces.map((p) => (p.kind === "text" ? p.text : `${p.before}{${p.token}}${p.after}`)).join("");
}

/** The pieces with separators around each optional token moved into it (see `FileNamePiece`). */
function absorbSeparators(raw: FileNamePiece[]): FileNamePiece[] {
  const pieces = raw.map((p) => ({ ...p }));
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (piece.kind !== "token" || !OPTIONAL.has(piece.token)) continue;
    const prev = pieces[i - 1];
    const next = pieces[i + 1];
    const somethingBefore = (k: number) => pieces.slice(0, k).some((p) => p.kind === "token" || p.text !== "");
    const somethingAfter = (k: number) => pieces.slice(k + 1).some((p) => p.kind === "token" || p.text !== "");
    // `[{date}]`: the brackets go with the date, and the separator before them where there is something before.
    if (prev?.kind === "text" && next?.kind === "text") {
      const open = TRAILING_OPEN_BRACKET_RE.exec(prev.text);
      const close = LEADING_CLOSE_BRACKET_RE.exec(next.text);
      if (open && close) {
        // The separator on the side where the name goes on: before the bracket, or (at the start) after it.
        const inside = somethingBefore(i - 1);
        const takeBefore = inside ? open[0] : "[";
        const takeAfter = inside || !somethingAfter(i + 1) ? "]" : close[0];
        prev.text = prev.text.slice(0, prev.text.length - takeBefore.length);
        next.text = next.text.slice(takeAfter.length);
        piece.before = takeBefore;
        piece.after = takeAfter;
        continue;
      }
    }
    // `{title} - {date}`: the separator before it, when there is something before that.
    if (prev?.kind === "text" && somethingBefore(i - 1)) {
      const sep = TRAILING_SEPARATOR_RE.exec(prev.text);
      if (sep) {
        prev.text = prev.text.slice(0, prev.text.length - sep[0].length);
        piece.before = sep[0];
        continue;
      }
    }
    // `{uploader} - {title}`: otherwise the separator after it, when something follows.
    if (next?.kind === "text" && somethingAfter(i + 1)) {
      const sep = LEADING_SEPARATOR_RE.exec(next.text);
      if (sep) {
        next.text = next.text.slice(sep[0].length);
        piece.after = sep[0];
      }
    }
  }
  return pieces.filter((p) => p.kind === "token" || p.text !== "");
}

type Budgets = { title: number; uploader: number; fixed: number };

/** How many bytes each cut field gets in `variant` (see `TOTAL`); undefined when the text leaves too little. */
function budgets(pieces: readonly FileNamePiece[], variant: Variant, appendId = false): Budgets | undefined {
  let fixed = appendId ? utf8(" ()") + (RESERVE.id ?? 0) : 0;
  let titles = 0;
  let uploaders = 0;
  for (const p of pieces) {
    if (p.kind === "text") {
      fixed += utf8(p.text);
      continue;
    }
    fixed += utf8(p.before) + utf8(p.after) + (RESERVE[p.token] ?? 0);
    if (p.token === "title") titles++;
    if (p.token === "uploader") uploaders++;
  }
  const room = TOTAL[variant] - fixed;
  // A title counts three times an uploader: it is what tells the files apart.
  const unit = titles * 3 + uploaders > 0 ? Math.floor(room / (titles * 3 + uploaders)) : 0;
  const uploader = Math.min(MAX_UPLOADER, unit);
  const title = titles > 0 ? Math.min(DEFAULT_TITLE[variant], Math.floor((room - uploader * uploaders) / titles)) : 0;
  if (room < 0 || (titles > 0 && title < MIN_TITLE) || (uploaders > 0 && uploader < MIN_UPLOADER)) return undefined;
  return { title, uploader, fixed };
}

const DEFAULT_PIECES: FileNamePiece[] = [
  { kind: "token", token: "title", before: "", after: "" },
  { kind: "text", text: " (" },
  { kind: "token", token: "id", before: "", after: "" },
  { kind: "text", text: ")" },
];

/** The default template. */
export const DEFAULT_FILE_NAME: FileName = { text: DEFAULT_FILE_NAME_TEXT, pieces: DEFAULT_PIECES, isDefault: true };

/**
 * Read the preference's text. Empty is the default. Tokens are matched without regard to case (`{Title}`); any other
 * `{…}` makes the template unusable, while a `{` or `}` standing alone is text. The text is cleaned: characters
 * Windows forbids in names and control characters are removed everywhere, and a leading dot (a hidden file) is
 * dropped. Unusable: nothing but spaces, a `/` or `\` (a name can't make folders), an unknown token, neither `{title}`
 * nor `{id}` (the only tokens every video has: a template of the others alone can render to nothing, a hidden `.mp4`
 * that every such video would share), or so much text that the title would have too little room.
 */
export function readFileName(raw: unknown): FileNameRead {
  const typed = typeof raw === "string" ? raw : "";
  const trimmed = typed.trim();
  if (typed === "") return { ok: true, fileName: DEFAULT_FILE_NAME };
  const refuse = (reason: string): FileNameRead => ({ ok: false, typed, reason });
  if (trimmed === "") return refuse("it is only spaces");
  if (/[\\/]/.test(trimmed)) return refuse("a file name can't hold / or \\");
  const pieces: FileNamePiece[] = [];
  const tokenRe = /\{([^{}]*)\}/g;
  let at = 0;
  for (let m = tokenRe.exec(trimmed); m; m = tokenRe.exec(trimmed)) {
    const name = m[1].toLowerCase() as FileNameToken;
    if (!FILE_NAME_TOKENS.includes(name)) return refuse(`{${m[1]}} isn't a token`);
    pieces.push({ kind: "text", text: trimmed.slice(at, m.index) });
    pieces.push({ kind: "token", token: name, before: "", after: "" });
    at = m.index + m[0].length;
  }
  pieces.push({ kind: "text", text: trimmed.slice(at) });
  if (!pieces.some((p) => p.kind === "token" && (p.token === "title" || p.token === "id"))) {
    return refuse("it has neither {title} nor {id}, so a video could get an empty name");
  }
  for (const p of pieces) if (p.kind === "text") p.text = p.text.replace(FORBIDDEN_RE, "");
  // No hidden file, no name that starts with a space.
  if (pieces[0].kind === "text") pieces[0].text = pieces[0].text.replace(/^[.\s]+/, "");
  const last = pieces[pieces.length - 1];
  if (last.kind === "text") last.text = last.text.replace(/\s+$/, "");
  const cleaned = pieces.filter((p) => p.kind === "token" || p.text !== "");
  const text = textOf(cleaned);
  const isDefault = text === DEFAULT_FILE_NAME_TEXT;
  if (isDefault) return { ok: true, fileName: DEFAULT_FILE_NAME };
  const absorbed = absorbSeparators(cleaned);
  // The tightest kinds of download decide: a template is usable for all of them or for none.
  const fits =
    (["plain", "suffix", "live"] as const).every((v) => budgets(absorbed, v)) &&
    budgets(absorbed, "playlist", !endsWithBracketedId(text));
  if (!fits) return refuse("its text is too long to leave room for the title");
  return { ok: true, fileName: { text, pieces: absorbed, isDefault: false } };
}

/** The template the preference's text gives, or the default when it can't be used. */
export function fileNameOrDefault(raw: unknown): FileName {
  const read = readFileName(raw);
  return read.ok ? read.fileName : DEFAULT_FILE_NAME;
}

/**
 * True when `fileName` is a template of the person's, not the default: a download named by it fetches the cover it
 * embeds in a folder of its own (`VideoDownloadArgs.customName`).
 */
export function customName(fileName: FileName | undefined): boolean {
  return Boolean(fileName && !fileName.isDefault);
}

/** The same template for an audio download (no `{resolution}`), or for a video. */
export function forMedia(fileName: FileName | undefined, audio: boolean): FileName {
  const base = fileName ?? DEFAULT_FILE_NAME;
  return Boolean(base.audio) === audio ? base : { ...base, audio };
}

/**
 * True when the template's text ends with `({id})`: a playlist's name then already ends the way the playlist archive
 * reads ids (`… (id).ext`), and ` (id)` isn't added a second time.
 */
function endsWithBracketedId(text: string): boolean {
  return text.endsWith("({id})");
}

/** A `str.format` replacement text for yt-dlp's `&`: braces doubled (separators never hold one, but safe). */
const formatText = (text: string) => text.replace(/[{}]/g, (c) => c + c);

/**
 * A field that may be missing: nothing at all then, separators included, and with them when it is there. A field
 * that is cut (`budget`) is three expressions: the separator before, the value cut, the separator after. yt-dlp cuts
 * after a `&` replacement, so a value and its separators in one expression would lose the separator after a long
 * value (`UUUU…UMy Video` for `{uploader} - {title}`).
 */
function optionalField(field: string, value: string, p: { before: string; after: string }, budget?: number): string {
  const around = (text: string) => (text ? `%(${field}&${formatText(text)}|)s` : "");
  if (budget !== undefined) return `${around(p.before)}%(${field}|).${budget}B${around(p.after)}`;
  const plain = !p.before && !p.after && value === "{}";
  const body = plain ? "|" : `&${formatText(p.before)}${value}${formatText(p.after)}|`;
  return `%(${field}${body})s`;
}

function render(fileName: FileName, variant: Variant, b: Budgets): string {
  return fileName.pieces
    .map((p) => {
      if (p.kind === "text") return p.text.replace(/%/g, "%%");
      switch (p.token) {
        case "title":
          // A live stream's `title` carries the date and minute yt-dlp adds to it while it is live (see `liveTemplateIn`).
          return `%(${variant === "live" ? "fulltitle,title" : "title"}).${b.title}B`;
        case "id":
          return "%(id)s";
        case "uploader":
          return optionalField("uploader,channel", "{}", p, b.uploader);
        case "date":
          return optionalField("upload_date>%Y-%m-%d", "{}", p);
        case "site":
          return optionalField("webpage_url_domain", "{}", p, RESERVE.site);
        case "resolution":
          // The height of what is downloaded; an audio file has none worth naming, whatever the page says.
          return fileName.audio ? "" : optionalField("height", "{}p", p);
      }
    })
    .join("");
}

function customBudgets(fileName: FileName, variant: Variant, appendId = false): Budgets {
  // `readFileName` refused any template some kind of download has no room for; the fallback is never reached.
  return budgets(fileName.pieces, variant, appendId) ?? { title: DEFAULT_TITLE[variant], uploader: 0, fixed: 0 };
}

/** The file name of a single video or audio download, with its extension field. */
export function plainName(fileName: FileName = DEFAULT_FILE_NAME): string {
  if (fileName.isDefault) return "%(title).180B (%(id)s).%(ext)s";
  return `${render(fileName, "plain", customBudgets(fileName, "plain"))}.%(ext)s`;
}

/** A clip or a dubbed soundtrack: the name with `suffix` (its times, its language) before the extension. */
export function suffixedName(fileName: FileName = DEFAULT_FILE_NAME, suffix: string): string {
  const tail = `${suffix.replace(/%/g, "%%")}.%(ext)s`;
  if (fileName.isDefault) return `%(title).160B (%(id)s)${tail}`;
  return `${render(fileName, "suffix", customBudgets(fileName, "suffix"))}${tail}`;
}

/**
 * A playlist's video: its number first, so the folder lists them in playlist order, and always ` (id)` right before
 * the extension, the one shape the download archive reads ids from (`pruneArchive`): added unless the template
 * already ends with `({id})`, even when it has `{id}` elsewhere. A template's own `{id}` next to `_` or `-` can't be
 * told apart from the rest of the name.
 */
export function playlistName(fileName: FileName = DEFAULT_FILE_NAME): string {
  if (fileName.isDefault) return "%(playlist_index)03d - %(title).170B (%(id)s).%(ext)s";
  const appendId = !endsWithBracketedId(fileName.text);
  const name = render(fileName, "playlist", customBudgets(fileName, "playlist", appendId));
  return `%(playlist_index)03d - ${name}${appendId ? " (%(id)s)" : ""}.%(ext)s`;
}

/** A live recording: the name and the time it started (`stamp`), last, which a recording's finish relies on. */
export function liveName(fileName: FileName = DEFAULT_FILE_NAME, stamp: string): string {
  if (fileName.isDefault) return `%(fulltitle,title).160B (%(id)s) ${stamp}.%(ext)s`;
  return `${render(fileName, "live", customBudgets(fileName, "live"))} ${stamp}.%(ext)s`;
}

/** What Check Tools says of the preference: the template in force, and the typed text when it couldn't be used. */
export function fileNameLine(read: FileNameRead): { value: string; unusable?: { typed: string; reason: string } } {
  if (read.ok) return { value: read.fileName.text };
  return { value: DEFAULT_FILE_NAME_TEXT, unusable: { typed: read.typed, reason: read.reason } };
}
