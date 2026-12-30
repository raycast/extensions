import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Clip } from "./clip.js";
import type { DownloadKind } from "./download-session.js";
import { escapeMarkdown } from "./format.js";
import { readJson, writeJsonAtomic } from "./jobs/files.js";

// The library: what is said in the downloaded videos and written in the saved pages, kept beside them so that it can
// be searched. Each item is three small files: what it is (`.json`), its text in parts with their times (`.parts`),
// and the same text folded for searching (`.txt`), one line a part after a line with the title. A search reads only the
// folded ones, and the other two of what it found. No Raycast here: the worker writes them, the commands read them.

/** One stretch of the text: the second it starts at (null for what has no time, a page's paragraph) and its words. */
export type Part = [start: number | null, text: string];

export type LibraryItem = {
  schema: 1;
  id: string;
  filePath: string;
  title: string;
  kind: DownloadKind;
  url?: string;
  uploader?: string;
  thumbnail?: string;
  /** How long the file is. */
  duration?: number;
  /** The stretch of the video at `url` that the file is, when it isn't all of it. The item's times are the file's. */
  clip?: Clip;
  /** Pieces of the video at `url` aren't in the file (its sponsors): a time in one is another in the other. */
  cut?: true;
  /** Its sponsors were to be taken out: whether it had any, its length tells. */
  sponsorsCut?: true;
  language?: string;
  /** When it was downloaded. */
  at: number;
  /** Where its text is from: the site's captions, speech recognition here, the file itself, or there is none. */
  text: "captions" | "speech" | "file" | "none";
  /** Why there is none. */
  note?: string;
};

export const libraryRoot = (supportPath: string) => path.join(supportPath, "library");
const itemsDir = (root: string) => path.join(root, "items");
const fileOf = (root: string, id: string, ext: "json" | "parts" | "txt") => path.join(itemsDir(root), `${id}.${ext}`);

/** One item per file, however its path is written. */
export function libraryId(filePath: string): string {
  const full = path.resolve(filePath);
  const key = process.platform === "win32" ? full.toLowerCase() : full;
  return createHash("sha256").update(key).digest("hex").slice(0, 24);
}

const OTHER_LETTERS: Record<string, string> = { ß: "ss", ł: "l", đ: "d", ø: "o", æ: "ae", œ: "oe", ı: "i" };

/** Text as it is compared: small letters without accents, on one line. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[ßłđøæœı]/g, (letter) => OTHER_LETTERS[letter])
    .replace(/\s+/g, " ")
    .trim();
}

export function saveItem(root: string, item: LibraryItem, parts: Part[]): void {
  fs.mkdirSync(itemsDir(root), { recursive: true, mode: 0o700 });
  const head = fold([item.title, item.uploader].filter(Boolean).join(" · "));
  const lines = [head, ...parts.map(([, text]) => fold(text))];
  writeJsonAtomic(fileOf(root, item.id, "parts"), { schema: 1, parts });
  fs.writeFileSync(fileOf(root, item.id, "txt"), lines.join("\n"), { mode: 0o600 });
  // Last: an item without it isn't listed, so one that was cut short is as good as not there.
  writeJsonAtomic(fileOf(root, item.id, "json"), item);
}

export function readItem(root: string, id: string): LibraryItem | undefined {
  return readJson<LibraryItem>(fileOf(root, id, "json"));
}

export function readParts(root: string, id: string): Part[] {
  return readJson<{ schema: 1; parts: Part[] }>(fileOf(root, id, "parts"))?.parts ?? [];
}

export function removeItem(root: string, id: string): void {
  for (const ext of ["json", "txt", "parts"] as const) fs.rmSync(fileOf(root, id, ext), { force: true });
}

function idsIn(root: string, ext: "json" | "txt"): string[] {
  try {
    return fs
      .readdirSync(itemsDir(root))
      .filter((name) => /^[0-9a-f]{24}\./.test(name) && name.endsWith(`.${ext}`))
      .map((name) => name.slice(0, 24));
  } catch {
    return [];
  }
}

export const itemCount = (root: string) => idsIn(root, "json").length;

/** Every item, the latest download first. */
export function listItems(root: string, limit = Infinity): LibraryItem[] {
  return idsIn(root, "json")
    .map((id) => readItem(root, id))
    .filter((item) => item !== undefined)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

/** A word or phrase to look for, folded. `exact`: just that, else whatever begins with it, or with `also`. */
export type Term = { text: string; exact: boolean; also?: string };

/** Words a question is made of, in Czech, Slovak and English: they say nothing of what is looked for. */
const FILLER = new Set(
  (
    "a i o u v s z k na do od po za ze ve ke se si to ten ta ty je jsou byl byla bylo jak jako co kdo kde kdy kam proc ktery ktera ktere " +
    "kolik cem cim ci nebo ale tak tam tady uz jen pro pri pred nad pod mezi asi mi me mu ho ji jim jeho nejaky nejaka nejake " +
    "mluvi mluvil mluvila mluvili mluvilo mluvi se rika rikal rikala rikali rekl rekla rekli povidali povidal bavi bavili resi resili " +
    "video videu videa videich dil dilu dile najdi ukaz hledej kde sa ako ktory ktora ktore preco " +
    "the an of in on at to for with and or is are was were be do does did what when where which who why how that this these those " +
    "they them he she it we you i my about say says said talk talks talked talking mention mentions mentioned speak spoke tell told " +
    "find show me video videos episode"
  ).split(" "),
);

/** Endings a word may lose, the longest first; what is left has at least four letters. */
const ENDINGS = (
  "ovych ového eho emu ech ich ych ami emi imi ymi ove ovi ach ata aty ete " + "ou em um am mi ho us es s y i e a u o"
)
  .split(" ")
  .map(fold);

/** The beginning a word shares with its other forms: "kreatinu" and "kreatinem" are both "kreatin". */
function stem(word: string): string {
  if (/\d/.test(word) || word.length < 5) return word;
  // An English plural of a word in -e loses its "s" alone.
  if (/[^aeiou]les$/.test(word)) return word.slice(0, -1);
  const ending = ENDINGS.find((e) => word.endsWith(e) && word.length - e.length >= 4);
  return ending ? word.slice(0, -ending.length) : word;
}

/** The other form of a Czech word whose "e" comes and goes: "spanek" and "spanku", "nemec" and "nemci". */
function otherForm(beginning: string): string | undefined {
  const whole = /^(.+[^aeiouy])e([kc])$/.exec(beginning);
  if (whole) return whole[1] + whole[2];
  const short = /^(..+[^aeiouykc])([kc])$/.exec(beginning);
  return short ? `${short[1]}e${short[2]}` : undefined;
}

/** What a search asks for: phrases in quotation marks whole, and the words that carry the meaning. */
export function queryTerms(query: string): Term[] {
  const terms: Term[] = [];
  const add = (term: Term) => {
    if (term.text && !terms.some((t) => t.text === term.text)) terms.push(term);
  };
  const rest = query.replace(/["„“”«»]([^"„“”«»]+)["„“”«»]/g, (_, phrase: string) => {
    add({ text: fold(phrase), exact: true });
    return " ";
  });
  const words = fold(rest)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const telling = words.filter((word) => !FILLER.has(word));
  for (const word of telling.length > 0 || terms.length > 0 ? telling : words) {
    // A short word is itself: "pes" isn't "pesticid".
    const text = stem(word);
    const also = word.length < 5 ? undefined : otherForm(text);
    add({ text, exact: word.length < 4, ...(also ? { also } : {}) });
  }
  return terms;
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
/** Scripts written without spaces: a word there has no edges to look for. */
const NO_SPACES = /[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]/;
const MOST_FOUND = 400;

/** Where a term is in folded text. A line's end counts as a space: captions break a phrase anywhere. */
function positionsOf(text: string, term: Term): number[] {
  const found: number[] = [];
  const loose = NO_SPACES.test(term.text);
  const fits = (at: number, length: number) =>
    loose ||
    ((at === 0 || !WORD_CHAR.test(text[at - 1])) && (!term.exact || !WORD_CHAR.test(text[at + length] ?? " ")));
  if (term.text.includes(" ")) {
    const pattern = new RegExp(term.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "[ \\n]"), "g");
    for (const match of text.matchAll(pattern)) {
      if (fits(match.index, match[0].length)) found.push(match.index);
      if (found.length >= MOST_FOUND) break;
    }
    return found;
  }
  for (const word of term.also ? [term.text, term.also] : [term.text]) {
    for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) {
      if (fits(at, word.length)) found.push(at);
      if (found.length >= MOST_FOUND) break;
    }
  }
  return found;
}

/** A place in an item: its part, when it is, and a piece of the text there. */
export type Moment = { part: number; start: number | null; text: string };
/** `found`: how many times the words are in it. */
export type Hit = { item: LibraryItem; moments: Moment[]; found: number; score: number };

/** Words this close together, in letters, were said together: about half a minute of speech. */
const TOGETHER = 400;
const MOMENTS = 3;

type Found = { id: string; title: boolean[]; places: { at: number; term: number }[]; head: number };

/** The best places of one text: where the most telling words are together, none within reach of a better one. */
function bestPlaces(places: Found["places"], weight: number[]): { at: number; score: number }[] {
  const windows: { at: number; score: number }[] = [];
  const count = new Array<number>(weight.length).fill(0);
  let [end, score] = [0, 0];
  for (let from = 0; from < places.length; from++) {
    for (; end < places.length && places[end].at - places[from].at <= TOGETHER; end++) {
      if (count[places[end].term]++ === 0) score += weight[places[end].term];
    }
    windows.push({ at: places[from].at, score });
    if (--count[places[from].term] === 0) score -= weight[places[from].term];
  }
  // Of a place that is as good, the later start is the nearer one to all of its words only within the same window.
  windows.sort((a, b) => b.score - a.score || a.at - b.at);
  const best: typeof windows = [];
  for (const window of windows) {
    if (best.length >= MOMENTS) break;
    if (best.every((b) => Math.abs(b.at - window.at) > TOGETHER)) best.push(window);
  }
  // Only as good as the best one: a place with fewer of the words adds nothing beside one that has them all.
  return best.filter((b) => b.score >= best[0].score * 0.99).sort((a, b) => a.at - b.at);
}

const READ_AT_ONCE = 24;

/** The items that say or are named what `query` asks for, the best first. */
export async function searchLibrary(
  root: string,
  query: string,
  o: { limit?: number; signal?: AbortSignal } = {},
): Promise<{ hits: Hit[]; searched: number }> {
  const terms = queryTerms(query);
  const ids = idsIn(root, "txt");
  if (terms.length === 0 || ids.length === 0) return { hits: [], searched: ids.length };

  const found: Found[] = [];
  const next = ids.values();
  const read = async () => {
    for (const id of next) {
      o.signal?.throwIfAborted();
      const text = await fs.promises.readFile(fileOf(root, id, "txt"), "utf8").catch(() => "");
      const head = text.indexOf("\n") < 0 ? text.length : text.indexOf("\n");
      const title = new Array<boolean>(terms.length).fill(false);
      const places: Found["places"] = [];
      terms.forEach((term, index) => {
        for (const at of positionsOf(text, term)) {
          if (at < head) title[index] = true;
          else places.push({ at, term: index });
        }
      });
      if (places.length === 0 && !title.includes(true)) continue;
      found.push({ id, title, places: places.sort((a, b) => a.at - b.at), head });
    }
  };
  await Promise.all(Array.from({ length: READ_AT_ONCE }, read));
  o.signal?.throwIfAborted();

  // A word that is in every video tells little, one that is in a single one tells a lot.
  const weight = terms.map((_, index) => {
    const having = found.filter((f) => f.title[index] || f.places.some((p) => p.term === index)).length;
    return Math.log(1 + ids.length / Math.max(1, having));
  });
  const sum = (has: (index: number) => boolean) => weight.reduce((all, w, index) => all + (has(index) ? w : 0), 0);
  const ranked = found.map((f) => {
    const best = bestPlaces(f.places, weight);
    const inText = new Set(f.places.map((p) => p.term));
    const has = sum((index) => inText.has(index) || f.title[index]);
    const together = best.length > 0 ? Math.max(...best.map((b) => b.score)) : 0;
    const score = 2 * together + has + 1.5 * sum((index) => f.title[index]) + 0.1 * Math.log(1 + f.places.length);
    return { ...f, best, has, score };
  });
  // Where something has all of the words, an item with only the least telling ones is no answer.
  const most = Math.max(0, ...ranked.map((r) => r.has));
  const wanted = ranked.filter((r) => r.has >= most / 3).sort((a, b) => b.score - a.score);

  const hits: Hit[] = [];
  for (const f of wanted) {
    if (hits.length >= (o.limit ?? 40)) break;
    o.signal?.throwIfAborted();
    const item = readItem(root, f.id);
    if (!item) continue;
    const moments: Moment[] = [];
    if (f.best.length > 0) {
      const parts = readParts(root, f.id);
      const text = await fs.promises.readFile(fileOf(root, f.id, "txt"), "utf8").catch(() => "");
      for (const { at } of f.best) {
        const part = countLines(text, at) - 1;
        if (!parts[part] || moments.some((m) => m.part === part)) continue;
        moments.push({ part, start: parts[part][0], text: excerpt(parts, part, terms) });
      }
    }
    hits.push({ item, moments, found: f.places.length, score: f.score });
  }
  return { hits, searched: ids.length };
}

function countLines(text: string, until: number): number {
  let lines = 0;
  for (let at = text.indexOf("\n"); at >= 0 && at < until; at = text.indexOf("\n", at + 1)) lines++;
  return lines;
}

/** Folded text with the place each of its letters has in the original. */
function foldMapped(text: string): { folded: string; from: number[] } {
  let folded = "";
  const from: number[] = [];
  let at = 0;
  for (const letter of text) {
    const piece = /\s/.test(letter) ? " " : fold(letter);
    for (let i = 0; i < piece.length; i++) from.push(at);
    folded += piece;
    at += letter.length;
  }
  from.push(text.length);
  return { folded, from };
}

/** The found words in `text`, from where to where. */
function marks(text: string, terms: Term[]): [from: number, to: number][] {
  const { folded, from } = foldMapped(text);
  const spans = terms
    .flatMap((term) =>
      positionsOf(folded, term).map((at): [number, number] => {
        let end = at + Math.min(term.text.length, term.also?.length ?? Infinity);
        // The whole word, with the ending the search left out.
        if (!NO_SPACES.test(term.text)) while (end < folded.length && WORD_CHAR.test(folded[end])) end++;
        return [from[at], from[end]];
      }),
    )
    .sort((a, b) => a[0] - b[0]);
  return spans.filter(([start], i) => i === 0 || start >= spans[i - 1][1]);
}

/** Text as Markdown with the found words in bold. */
export function highlight(text: string, terms: Term[]): string {
  let out = "";
  let at = 0;
  for (const [from, to] of marks(text, terms)) {
    out += `${escapeMarkdown(text.slice(at, from))}**${escapeMarkdown(text.slice(from, to))}**`;
    at = to;
  }
  return out + escapeMarkdown(text.slice(at));
}

const EXCERPT = 160;

/** A line of the text around the found words of a part. */
function excerpt(parts: Part[], part: number, terms: Term[]): string {
  const text = parts[part][1];
  const first = marks(text, terms)[0]?.[0] ?? 0;
  const from = first < 60 ? 0 : text.lastIndexOf(" ", first - 40) + 1;
  const next = text.length - from < 60 ? ` ${parts[part + 1]?.[1] ?? ""}` : "";
  const line = `${text.slice(from)}${next}`.trim();
  return `${from > 0 ? "…" : ""}${line.length > EXCERPT ? `${line.slice(0, EXCERPT).trimEnd()}…` : line}`;
}

/** What is said around a part: whole parts before and after it, up to about `size` letters. */
export function passage(parts: Part[], part: number, size = 1_200): string {
  let [from, to] = [part, part];
  let length = parts[part]?.[1].length ?? 0;
  for (;;) {
    const before = parts[from - 1]?.[1].length ?? Infinity;
    const after = parts[to + 1]?.[1].length ?? Infinity;
    // Twice as much of what follows as of what led to it.
    const forward = after !== Infinity && (before === Infinity || to - part <= 2 * (part - from));
    const more = forward ? after : before;
    if (more === Infinity || length + more > size) break;
    length += more;
    if (forward) to++;
    else from--;
  }
  const timed = parts[part]?.[0] !== null;
  return parts
    .slice(from, to + 1)
    .map(([, text]) => text)
    .join(timed ? " " : "\n\n");
}
