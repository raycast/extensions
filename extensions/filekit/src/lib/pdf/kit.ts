import { stat } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { replaceWithOutput } from "../dev/replace";
import { FileKitError } from "../errors";
import type { ConflictHandlers, CreateResult } from "../filesystem/create";
import { splitName } from "../filesystem/names";
import { produceManyViaTemp, produceViaTemp } from "../filesystem/transfer";
import { runJxa } from "../native/jxa";
import { runFile } from "../shell/run";
import { pagesLabel, remainingPages } from "./ranges";
import {
  ASSEMBLE,
  COMPRESS,
  FORM_FIELDS,
  IMAGES_TO_PDF,
  INFO,
  OCR_CLIPBOARD,
  OCR_IMAGES,
  OCR_PDF,
  REDACT,
  RENDER,
  STAMP,
  TEXT,
} from "./scripts";

export type Passwords = Record<string, string>;

export interface PdfAttributes {
  title: string;
  author: string;
  subject: string;
  creator: string;
  keywords: string[];
}

export interface PdfInfo extends Partial<PdfAttributes> {
  path: string;
  error?: string;
  encrypted?: boolean;
  locked?: boolean;
  pages?: number;
  producer?: string;
  textChars?: number;
  width?: number;
  height?: number;
  allowsCopying?: boolean;
}

export interface PdfContext {
  handlers: ConflictHandlers;
  passwords?: Passwords;
  signal?: AbortSignal;
  onProgress?: (fraction: number) => void;
}

export type Angle = 90 | 180 | 270;

interface OutPage {
  s: number;
  p: number;
  rotate?: number;
}

interface OutSpec {
  pages: OutPage[];
  keepSource?: boolean;
  attributesFrom?: number;
  attributes?: Partial<PdfAttributes>;
  protect?: { user: string; owner?: string };
}

const jxaOptions = (ctx: Pick<PdfContext, "signal" | "onProgress">) => ({
  signal: ctx.signal,
  onProgress: ctx.onProgress,
});

/** "Report.pdf" + " (rotated)" → "Report (rotated).pdf". */
export function derivedName(path: string, suffix: string, ext = "pdf"): string {
  return `${splitName(basename(path)).base}${suffix}${ext ? `.${ext}` : ""}`;
}

export function pdfInfo(paths: string[], passwords: Passwords = {}): Promise<PdfInfo[]> {
  if (paths.length === 0) return Promise.resolve([]);
  return runJxa<PdfInfo[]>(INFO, { paths, passwords }, { timeoutMs: 60_000 });
}

async function pageCount(path: string, ctx: PdfContext): Promise<number> {
  const [info] = await pdfInfo([path], ctx.passwords);
  if (info.error) throw new FileKitError("not-supported", `${basename(path)}: ${info.error}`);
  if (info.locked)
    throw new FileKitError(
      ctx.passwords?.[path] ? "wrong-password" : "password-required",
      `${basename(path)} is password protected`,
    );
  return info.pages ?? 0;
}

async function assemble(
  sources: string[],
  outputs: (OutSpec & { dir: string; name: string })[],
  ctx: PdfContext,
): Promise<CreateResult[]> {
  return produceManyViaTemp(
    outputs,
    async (temps) => {
      await runJxa(
        ASSEMBLE,
        {
          sources: sources.map((path) => ({ path, password: ctx.passwords?.[path] })),
          outputs: outputs.map((o, i) => ({ ...o, dir: undefined, name: undefined, path: temps[i] })),
        },
        jxaOptions(ctx),
      );
    },
    ctx.handlers,
  );
}

const range = (pages: number[], source = 0): OutPage[] => pages.map((n) => ({ s: source, p: n - 1 }));

/** Merges PDFs in the order given into "<first> (merged).pdf" next to the first one. */
export async function mergePdfs(paths: string[], ctx: PdfContext, name?: string): Promise<CreateResult> {
  if (paths.length < 2) throw new FileKitError("not-supported", "Select at least two PDFs to merge");
  const pages: OutPage[] = [];
  for (const [s, path] of paths.entries()) {
    const count = await pageCount(path, ctx);
    for (let p = 0; p < count; p += 1) pages.push({ s, p });
  }
  const [result] = await assemble(
    paths,
    [{ dir: dirname(paths[0]), name: name ?? derivedName(paths[0], " (merged)"), pages, attributesFrom: 0 }],
    ctx,
  );
  return result;
}

/** A new PDF with the given 1-based pages, in that order. */
export async function extractPages(path: string, pages: number[], ctx: PdfContext, suffix?: string) {
  if (pages.length === 0) throw new FileKitError("not-supported", "No pages selected");
  await pageCount(path, ctx);
  const [result] = await assemble(
    [path],
    [
      {
        dir: dirname(path),
        name: derivedName(path, suffix ?? ` (${pagesLabel(pages)})`),
        pages: range(pages),
        attributesFrom: 0,
      },
    ],
    ctx,
  );
  return result;
}

export async function deletePages(path: string, remove: number[], ctx: PdfContext) {
  const count = await pageCount(path, ctx);
  const keep = remainingPages(remove, count);
  if (keep.length === 0) throw new FileKitError("not-supported", "That would remove every page");
  return extractPages(path, keep, ctx, " (edited)");
}

export async function reorderPdf(path: string, order: number[], ctx: PdfContext) {
  return extractPages(path, order, ctx, " (reordered)");
}

/** Rotates the given 1-based pages clockwise; bookmarks and links are kept. */
export async function rotatePages(path: string, pages: number[], angle: Angle, ctx: PdfContext) {
  const count = await pageCount(path, ctx);
  const turn = new Set(pages);
  const all = Array.from({ length: count }, (_, i) => ({ s: 0, p: i, rotate: turn.has(i + 1) ? angle : 0 }));
  const [result] = await assemble(
    [path],
    [{ dir: dirname(path), name: derivedName(path, " (rotated)"), pages: all, keepSource: true }],
    ctx,
  );
  return result;
}

/** Splits into one file per group, inside a new "<name> (split)" folder. */
export async function splitPdf(path: string, groups: number[][], ctx: PdfContext): Promise<CreateResult> {
  if (groups.length === 0) throw new FileKitError("not-supported", "Nothing to split");
  await pageCount(path, ctx);
  return produceViaTemp(
    dirname(path),
    derivedName(path, " (split)", ""),
    async (folder) => {
      await runJxa(
        ASSEMBLE,
        {
          sources: [{ path, password: ctx.passwords?.[path] }],
          outputs: groups.map((g) => ({
            path: `${folder}/${derivedName(path, ` (${pagesLabel(g)})`)}`,
            pages: range(g),
            attributesFrom: 0,
          })),
        },
        jxaOptions(ctx),
      );
    },
    ctx.handlers,
    true,
  );
}

export type CompressLevel = "small" | "balanced" | "high";

const LEVELS: Record<CompressLevel, { dpi: number; quality: number; gs: string }> = {
  small: { dpi: 96, quality: 0.45, gs: "screen" },
  balanced: { dpi: 150, quality: 0.6, gs: "ebook" },
  high: { dpi: 220, quality: 0.75, gs: "printer" },
};

export interface CompressResult {
  result: CreateResult;
  before: number;
  after: number;
}

/**
 * Compresses with Ghostscript when it's installed (everything, including embedded images in text
 * pages). Without it, scanned and image-only pages are re-encoded and text pages are kept as they are.
 * A result that isn't smaller is discarded.
 */
export async function compressPdf(
  path: string,
  ctx: PdfContext,
  options: { level?: CompressLevel; ghostscript?: string } = {},
): Promise<CompressResult> {
  const before = (await stat(path)).size;
  const password = ctx.passwords?.[path];
  const level = LEVELS[options.level ?? "balanced"];
  let after = 0;
  const result = await produceViaTemp(
    dirname(path),
    derivedName(path, " (compressed)"),
    async (temp) => {
      if (options.ghostscript && !password) {
        await runFile(
          options.ghostscript,
          [
            "-q",
            "-dSAFER",
            "-dBATCH",
            "-dNOPAUSE",
            "-sDEVICE=pdfwrite",
            "-dCompatibilityLevel=1.5",
            `-dPDFSETTINGS=/${level.gs}`,
            `-sOutputFile=${temp}`,
            path,
          ],
          { timeoutMs: 10 * 60 * 1000, signal: ctx.signal },
        );
      } else {
        await runJxa(
          COMPRESS,
          { input: path, password, output: temp, dpi: level.dpi, quality: level.quality },
          jxaOptions(ctx),
        );
      }
      after = (await stat(temp)).size;
      if (after >= before) {
        throw new FileKitError(
          "not-supported",
          `${basename(path)} is already as small as this gets`,
          options.ghostscript
            ? undefined
            : "Install Ghostscript (brew install ghostscript) to compress text pages too.",
        );
      }
    },
    ctx.handlers,
  );
  return { result, before, after };
}

export type PageSize = "image" | "a4" | "letter";

/** One page per image, in the order given. */
export async function imagesToPdf(
  images: string[],
  ctx: PdfContext,
  options: { pageSize?: PageSize; margin?: number; name?: string } = {},
): Promise<CreateResult> {
  if (images.length === 0) throw new FileKitError("not-supported", "Select images to combine");
  return produceViaTemp(
    dirname(images[0]),
    options.name ?? derivedName(images[0], images.length > 1 ? " (images)" : ""),
    async (temp) => {
      await runJxa(
        IMAGES_TO_PDF,
        { images, output: temp, pageSize: options.pageSize ?? "image", margin: options.margin ?? 0 },
        jxaOptions(ctx),
      );
    },
    ctx.handlers,
  );
}

/** Renders pages to PNG or JPEG files in a new "<name> pages" folder. */
export async function pdfToImages(
  path: string,
  ctx: PdfContext,
  options: { dpi?: number; format?: "png" | "jpeg"; quality?: number; pages?: number[] } = {},
): Promise<CreateResult> {
  const count = await pageCount(path, ctx);
  const pages = (options.pages ?? Array.from({ length: count }, (_, i) => i + 1)).map((n) => n - 1);
  return produceViaTemp(
    dirname(path),
    derivedName(path, " pages", ""),
    async (folder) => {
      await runJxa(
        RENDER,
        {
          input: path,
          password: ctx.passwords?.[path],
          pages,
          dpi: options.dpi ?? 150,
          format: options.format ?? "png",
          quality: options.quality ?? 85,
          outDir: folder,
          baseName: splitName(basename(path)).base,
        },
        jxaOptions(ctx),
      );
    },
    ctx.handlers,
    true,
  );
}

/** The text layer of every page (empty strings for scanned pages; see recognizePdf). */
export function pdfText(path: string, ctx: Pick<PdfContext, "passwords" | "signal"> = {}): Promise<string[]> {
  return runJxa<string[]>(TEXT, { input: path, password: ctx.passwords?.[path] }, { signal: ctx.signal });
}

export interface OcrOptions {
  languages?: string[];
  fast?: boolean;
}

export interface OcrImageResult {
  path: string;
  text: string;
  lines: number;
}

export function recognizeImages(
  paths: string[],
  options: OcrOptions = {},
  ctx: Pick<PdfContext, "signal" | "onProgress"> = {},
): Promise<OcrImageResult[]> {
  return runJxa<OcrImageResult[]>(
    OCR_IMAGES,
    { paths, languages: options.languages ?? [], fast: options.fast ?? false },
    jxaOptions(ctx),
  );
}

/** OCR of the image on the clipboard; null when the clipboard holds no image. */
export function recognizeClipboardImage(options: OcrOptions = {}): Promise<string | null> {
  return runJxa<string | null>(OCR_CLIPBOARD, { languages: options.languages ?? [], fast: options.fast ?? false });
}

/** OCR of every page; pages that already have text keep it unless `force`. */
export function recognizePdf(
  path: string,
  options: OcrOptions & { force?: boolean; dpi?: number } = {},
  ctx: Pick<PdfContext, "passwords" | "signal" | "onProgress"> = {},
): Promise<string[]> {
  return runJxa<string[]>(
    OCR_PDF,
    {
      input: path,
      password: ctx.passwords?.[path],
      languages: options.languages ?? [],
      fast: options.fast ?? false,
      dpi: options.dpi ?? 200,
      skipTextPages: !options.force,
    },
    jxaOptions(ctx),
  );
}

/** A copy whose scanned pages carry an invisible, selectable and searchable text layer. */
export function searchablePdf(path: string, ctx: PdfContext, options: OcrOptions & { dpi?: number } = {}) {
  return produceViaTemp(
    dirname(path),
    derivedName(path, " (searchable)"),
    async (temp) => {
      await runJxa(
        OCR_PDF,
        {
          input: path,
          password: ctx.passwords?.[path],
          languages: options.languages ?? [],
          fast: options.fast ?? false,
          dpi: options.dpi ?? 200,
          skipTextPages: true,
          output: temp,
        },
        jxaOptions(ctx),
      );
    },
    ctx.handlers,
  );
}

/** A password-protected copy. The owner password (for changing permissions) defaults to the open password. */
export async function protectPdf(path: string, user: string, ctx: PdfContext, owner?: string) {
  if (!user) throw new FileKitError("not-supported", "Enter a password");
  const count = await pageCount(path, ctx);
  const [result] = await assemble(
    [path],
    [
      {
        dir: dirname(path),
        name: derivedName(path, " (protected)"),
        pages: range(Array.from({ length: count }, (_, i) => i + 1)),
        keepSource: true,
        protect: { user, owner },
      },
    ],
    ctx,
  );
  return result;
}

/** An unprotected copy, given the document's password. */
export async function unlockPdf(path: string, password: string, ctx: PdfContext) {
  const withPassword = { ...ctx, passwords: { ...ctx.passwords, [path]: password } };
  const count = await pageCount(path, withPassword);
  const [result] = await assemble(
    [path],
    [
      {
        dir: dirname(path),
        name: derivedName(path, " (unlocked)"),
        pages: range(Array.from({ length: count }, (_, i) => i + 1)),
        attributesFrom: 0,
      },
    ],
    withPassword,
  );
  return result;
}

export interface Watermark {
  text: string;
  size?: number;
  opacity?: number;
  angle?: number;
}

export type NumberPosition = "bottom-center" | "bottom-right" | "bottom-left" | "top-center" | "top-right" | "top-left";

export interface PageNumbers {
  format?: string;
  position?: NumberPosition;
  start?: number;
  size?: number;
}

/** A copy with a watermark and/or page numbers drawn on every page. */
export async function stampPdf(
  path: string,
  stamp: { watermark?: Watermark; numbers?: PageNumbers },
  ctx: PdfContext,
): Promise<CreateResult> {
  if (!stamp.watermark?.text && !stamp.numbers) throw new FileKitError("not-supported", "Nothing to add");
  await pageCount(path, ctx);
  const suffix = stamp.watermark?.text ? " (watermarked)" : " (numbered)";
  return produceViaTemp(
    dirname(path),
    derivedName(path, suffix),
    async (temp) => {
      await runJxa(
        STAMP,
        {
          input: path,
          password: ctx.passwords?.[path],
          output: temp,
          watermark: stamp.watermark?.text
            ? {
                text: stamp.watermark.text,
                size: stamp.watermark.size ?? 72,
                opacity: stamp.watermark.opacity ?? 0.15,
                angle: stamp.watermark.angle ?? 45,
              }
            : undefined,
          numbers: stamp.numbers
            ? {
                format: stamp.numbers.format ?? "{n}",
                position: stamp.numbers.position ?? "bottom-center",
                start: stamp.numbers.start ?? 1,
                size: stamp.numbers.size ?? 10,
              }
            : undefined,
        },
        jxaOptions(ctx),
      );
    },
    ctx.handlers,
  );
}

/**
 * Changes the document's title, author, subject and keywords in place. The original is kept in
 * `backupRoot` so Undo can restore it.
 */
export async function setPdfMetadata(
  path: string,
  attributes: Partial<PdfAttributes>,
  backupRoot: string,
  ctx: Pick<PdfContext, "passwords" | "signal"> = {},
): Promise<{ backupPath: string }> {
  const [info] = await pdfInfo([path], ctx.passwords);
  if (info.encrypted)
    throw new FileKitError("not-supported", "Remove the password first: saving would drop the protection");
  const count = info.pages ?? 0;
  return replaceWithOutput(
    path,
    async (temp) => {
      await runJxa(ASSEMBLE, {
        sources: [{ path }],
        outputs: [
          { path: temp, pages: range(Array.from({ length: count }, (_, i) => i + 1)), keepSource: true, attributes },
        ],
      });
    },
    backupRoot,
  );
}

export interface FormField {
  page: number;
  name: string;
  type: string;
  value: string;
  readOnly: boolean;
}

export function pdfFormFields(path: string, ctx: Pick<PdfContext, "passwords"> = {}): Promise<FormField[]> {
  return runJxa<FormField[]>(FORM_FIELDS, { input: path, password: ctx.passwords?.[path] });
}

/**
 * A redacted copy: every occurrence of the terms is blacked out and every page becomes an image, so
 * the hidden text can't be selected, searched or copied. Returns how many areas were covered.
 */
export async function redactPdf(
  path: string,
  terms: string[],
  ctx: PdfContext,
  dpi = 200,
): Promise<{ result: CreateResult; covered: number }> {
  const clean = [...new Set(terms.map((t) => t.trim()).filter((t) => t.length >= 2))];
  if (clean.length === 0) throw new FileKitError("not-supported", "Nothing to redact");
  let covered = 0;
  const result = await produceViaTemp(
    dirname(path),
    derivedName(path, " (redacted)"),
    async (temp) => {
      covered = await runJxa<number>(
        REDACT,
        { input: path, password: ctx.passwords?.[path], output: temp, terms: clean, dpi },
        jxaOptions(ctx),
      );
      if (covered === 0) throw new FileKitError("not-supported", "None of that text was found in the PDF");
    },
    ctx.handlers,
  );
  return { result, covered };
}
