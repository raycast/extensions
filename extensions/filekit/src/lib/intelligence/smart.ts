import { stat } from "node:fs/promises";
import { basename } from "node:path";
import { IMAGE_EXTENSIONS } from "../apps/catalog";
import { extensionOf, splitName } from "../filesystem/names";
import { kindOf } from "../kinds";
import { imageMetadata } from "../media/kit";
import { exifDate } from "../media/rename-metadata";
import { pdfInfo, pdfText, recognizeImages } from "../pdf/kit";
import { readSmallText } from "../security/secrets";
import { runFile } from "../shell/run";
import { validateFileName } from "../validation/filename";
import { type Completer, extractJson } from "./providers";

const DOCS = new Set(["docx", "doc", "rtf", "odt", "pages", "html", "htm"]);

/** Up to `limit` characters of a file's text: text files, PDFs, Word/RTF (textutil) and, optionally, images (OCR). */
export async function extractText(path: string, limit = 4000, ocr = true): Promise<string> {
  const ext = extensionOf(basename(path));
  if (ext === "pdf") return (await pdfText(path).catch(() => [] as string[])).join("\n").slice(0, limit);
  if (DOCS.has(ext)) {
    const r = await runFile("/usr/bin/textutil", ["-convert", "txt", "-stdout", path], { timeoutMs: 30_000 }).catch(
      () => ({ stdout: "" }),
    );
    return r.stdout.slice(0, limit);
  }
  if (IMAGE_EXTENSIONS.has(ext)) {
    if (!ocr) return "";
    const [r] = await recognizeImages([path], { fast: true }).catch(() => []);
    return (r?.text ?? "").slice(0, limit);
  }
  return ((await readSmallText(path, 5 * 1024 * 1024).catch(() => undefined)) ?? "").slice(0, limit);
}

export interface NameSuggestion {
  path: string;
  name: string;
  /** Where the name came from, shown in the preview. */
  from: string;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A short, file-name-safe title: no path characters, at most 8 words and 60 characters. */
export function cleanTitle(text: string): string {
  return text
    .replace(/[#*_`>|[\](){}"“”]/g, " ")
    .replace(/[/:\\]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 8)
    .join(" ")
    .slice(0, 60)
    .replace(/[\s.-]+$/, "");
}

/** A meaningful line of text: a Markdown heading, a title-looking first line, or the first sentence. */
export function titleFromText(text: string): string | undefined {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const heading = lines.find((l) => /^#{1,3}\s+\S/.test(l));
  if (heading) return cleanTitle(heading.replace(/^#+\s*/, ""));
  const first = lines.find(
    (l) => /[A-Za-z]{3}/.test(l) && l.length >= 4 && !/^(<|\{|\[|import |package |\/\/|#!)/.test(l),
  );
  if (!first) return undefined;
  return cleanTitle(first.split(/(?<=[.!?])\s/)[0]);
}

/** A date in the text, as YYYY-MM-DD: "2024-03-05", "05.03.2024", "March 5, 2024". */
export function dateFromText(text: string): string | undefined {
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const eu = /\b(\d{1,2})[./](\d{1,2})[./](20\d{2})\b/.exec(text);
  if (eu && Number(eu[2]) <= 12) return `${eu[3]}-${eu[2].padStart(2, "0")}-${eu[1].padStart(2, "0")}`;
  const long = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(20\d{2})\b/i.exec(text);
  if (long)
    return `${long[3]}-${String(MONTHS.indexOf(long[1].toLowerCase()) + 1).padStart(2, "0")}-${long[2].padStart(2, "0")}`;
  return undefined;
}

async function ruleName(path: string): Promise<NameSuggestion | undefined> {
  const ext = extensionOf(basename(path));
  if (IMAGE_EXTENSIONS.has(ext)) {
    const [m] = await imageMetadata([path]).catch(() => []);
    const taken = exifDate(m?.taken);
    const text = await extractText(path, 400);
    const title = titleFromText(text);
    if (title || taken)
      return {
        path,
        name: [taken, title ?? splitName(basename(path)).base].filter(Boolean).join(" "),
        from: title ? "text in the image" : "date taken",
      };
    return undefined;
  }
  if (ext === "pdf") {
    const [info] = await pdfInfo([path]).catch(() => []);
    if (info?.title && !/^untitled|^microsoft word|^document\d*$/i.test(info.title))
      return { path, name: cleanTitle(info.title), from: "document title" };
  }
  const text = await extractText(path, 2000);
  const title = titleFromText(text);
  if (!title) return undefined;
  const date = dateFromText(text);
  return { path, name: date && !title.includes(date) ? `${date} ${title}` : title, from: "contents" };
}

const RENAME_SYSTEM = `You suggest clear, descriptive file names. Reply with JSON only: {"names": {"<id>": "new name without extension"}}.
Names: 2–8 words, no slashes or colons, keep useful dates as YYYY-MM-DD at the start, no file extension, same language as the content.`;

/**
 * Suggested names for files. With an AI, it reads file names plus (when allowed) the start of their
 * contents; without one, it uses titles, headings, dates and text in images. Unhelpful results are dropped.
 */
export async function suggestNames(
  paths: string[],
  completer?: Completer,
  options: { sendContents?: boolean; signal?: AbortSignal } = {},
): Promise<NameSuggestion[]> {
  const out: NameSuggestion[] = [];
  if (completer) {
    const contents = !completer.remote || options.sendContents;
    const items: string[] = [];
    for (const [i, p] of paths.slice(0, 30).entries()) {
      const text = contents ? await extractText(p, 1200) : "";
      items.push(`[${i}] ${basename(p)}${text ? `\n${text.replace(/\s+/g, " ").slice(0, 1200)}` : ""}`);
    }
    const answer = extractJson(await completer.complete(RENAME_SYSTEM, items.join("\n\n"), options.signal)) as {
      names?: Record<string, unknown>;
    };
    for (const [key, value] of Object.entries(answer.names ?? {})) {
      const p = paths[Number(key)];
      if (p && typeof value === "string") out.push({ path: p, name: cleanTitle(value), from: completer.label });
    }
  } else {
    for (const p of paths) {
      const s = await ruleName(p).catch(() => undefined);
      if (s) out.push(s);
    }
  }
  return out
    .map((s) => ({ ...s, name: `${s.name}${splitName(basename(s.path)).ext}` }))
    .filter((s) => validateFileName(s.name).ok && s.name !== basename(s.path));
}

// MARK: Classification

export interface Category {
  path: string;
  folder: string;
  reason: string;
}

const CATEGORY_RULES: [RegExp, string][] = [
  [/invoice|rechnung|factura|facture|bill\b|receipt|quittung|order[-_ ]?confirmation/i, "Finance/Invoices"],
  [/bank|statement|kontoauszug|tax|steuer|payslip|salary|w-?2|1099/i, "Finance"],
  [/contract|agreement|vertrag|nda\b|lease|terms/i, "Documents/Contracts"],
  [/resume|cv\b|lebenslauf|cover[-_ ]letter/i, "Documents/CV"],
  [/ticket|boarding|itinerary|booking|reservation|hotel|flight/i, "Travel"],
  [/screen ?shot|bildschirmfoto|capture d.écran|cleanshot/i, "Screenshots"],
  [/scan|scanned/i, "Scans"],
  [/manual|handbook|guide|anleitung/i, "Manuals"],
];

const KIND_FOLDERS: Record<string, string> = {
  Images: "Images",
  Video: "Videos",
  Audio: "Audio",
  PDFs: "Documents/PDFs",
  Documents: "Documents",
  Spreadsheets: "Documents/Spreadsheets",
  Presentations: "Documents/Presentations",
  Archives: "Archives",
  Installers: "Installers",
  Code: "Code",
  Fonts: "Fonts",
};

export function classifyByRules(path: string, text = ""): Category {
  const name = basename(path);
  for (const [re, folder] of CATEGORY_RULES) {
    if (re.test(name)) return { path, folder, reason: `name looks like ${folder.split("/").pop()?.toLowerCase()}` };
  }
  for (const [re, folder] of CATEGORY_RULES.slice(0, 5)) {
    if (re.test(text.slice(0, 1500))) return { path, folder, reason: "contents" };
  }
  const kind = kindOf(name);
  return { path, folder: KIND_FOLDERS[kind] ?? "Other", reason: `kind: ${kind}` };
}

const CLASSIFY_SYSTEM = `You sort files into a few clear folders. Reply with JSON only: {"folders": {"<id>": "Folder/Subfolder"}}.
Use at most 8 distinct folders, short English names, at most two levels, no leading slash.`;

/** Suggests a destination folder (relative) for each file. */
export async function suggestFolders(
  paths: string[],
  completer?: Completer,
  options: { sendContents?: boolean; signal?: AbortSignal } = {},
): Promise<Category[]> {
  const files: string[] = [];
  for (const p of paths) if (!(await stat(p)).isDirectory()) files.push(p);
  if (!completer) {
    const out: Category[] = [];
    for (const p of files.slice(0, 2000)) {
      const text = CATEGORY_RULES.some(([re]) => re.test(basename(p)))
        ? ""
        : await extractText(p, 1500, false).catch(() => "");
      out.push(classifyByRules(p, text));
    }
    return out;
  }
  const contents = !completer.remote || options.sendContents;
  const items: string[] = [];
  for (const [i, p] of files.slice(0, 80).entries()) {
    const text = contents ? (await extractText(p, 300, false)).replace(/\s+/g, " ") : "";
    items.push(`[${i}] ${basename(p)}${text ? ` — ${text}` : ""}`);
  }
  const answer = extractJson(await completer.complete(CLASSIFY_SYSTEM, items.join("\n"), options.signal)) as {
    folders?: Record<string, unknown>;
  };
  return files.slice(0, 80).map((p, i) => {
    const f = answer.folders?.[String(i)];
    const folder =
      typeof f === "string"
        ? f
            .replace(/[:\\]/g, "-")
            .split("/")
            .map((x) => x.trim())
            .filter((x) => x && x !== "." && x !== "..")
            .join("/")
            .slice(0, 80)
        : "";
    return folder ? { path: p, folder, reason: completer.label } : classifyByRules(p);
  });
}

// MARK: Summaries

const STOP = new Set(
  "the a an and or but of to in on for with at by from as is are was were be been it this that these those you your we our they their i he she his her not no can will would should could may might into about over than then so if also more most such any all each".split(
    " ",
  ),
);

/** Keywords by frequency, and the sentences that carry most of them (no AI). */
export function extractiveSummary(text: string, sentences = 3): { summary: string[]; keywords: string[] } {
  const words = text.toLowerCase().match(/[\p{L}][\p{L}\p{N}'-]{2,}/gu) ?? [];
  const freq = new Map<string, number>();
  for (const w of words) if (!STOP.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const keywords = [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([w]) => w);
  const all = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 30 && s.length < 400);
  const scored = all.map((s, i) => {
    const ws = s.toLowerCase().match(/[\p{L}][\p{L}\p{N}'-]{2,}/gu) ?? [];
    const score = ws.reduce((n, w) => n + (freq.get(w) ?? 0), 0) / Math.max(4, ws.length) + (i === 0 ? 1 : 0);
    return { s, i, score };
  });
  const best = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, sentences)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
  return { summary: best, keywords };
}

const SUMMARY_SYSTEM = `Summarize the document for someone deciding what it is and what to do with it. Reply with JSON only:
{"title": "short title", "summary": ["3 to 5 short bullet points"], "keyFacts": {"label": "value"}, "keywords": ["..."]}
Key facts: dates, amounts, names of parties, deadlines, if present. Same language as the document.`;

export interface Summary {
  title?: string;
  points: string[];
  facts: Record<string, string>;
  keywords: string[];
  from: string;
}

export async function summarize(
  path: string,
  completer?: Completer,
  options: { sendContents?: boolean; signal?: AbortSignal } = {},
): Promise<Summary> {
  const text = await extractText(path, completer ? 12_000 : 40_000);
  if (!text.trim()) return { points: [], facts: {}, keywords: [], from: "no readable text" };
  if (!completer || (completer.remote && !options.sendContents)) {
    const r = extractiveSummary(text);
    const date = dateFromText(text);
    const amount = /(?:[$€£]\s?\d[\d.,]*|\d[\d.,]*\s?(?:EUR|USD|GBP|€))/.exec(text)?.[0];
    return {
      title: titleFromText(text),
      points: r.summary,
      facts: { ...(date ? { Date: date } : {}), ...(amount ? { Amount: amount } : {}) },
      keywords: r.keywords,
      from: completer ? "built-in rules (sending contents to online AI is off)" : "built-in rules",
    };
  }
  const a = extractJson(await completer.complete(SUMMARY_SYSTEM, text, options.signal)) as Record<string, unknown>;
  const facts: Record<string, string> = {};
  if (a.keyFacts && typeof a.keyFacts === "object")
    for (const [k, v] of Object.entries(a.keyFacts))
      if (typeof v === "string" || typeof v === "number") facts[k.slice(0, 40)] = String(v).slice(0, 200);
  return {
    title: typeof a.title === "string" ? a.title.slice(0, 120) : undefined,
    points: Array.isArray(a.summary) ? a.summary.filter((s): s is string => typeof s === "string").slice(0, 8) : [],
    facts,
    keywords: Array.isArray(a.keywords)
      ? a.keywords.filter((s): s is string => typeof s === "string").slice(0, 10)
      : [],
    from: completer.label,
  };
}
