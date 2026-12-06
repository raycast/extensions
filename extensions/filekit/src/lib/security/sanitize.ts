import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { REENCODE_SCRIPT } from "../convert/image";
import { extensionOf } from "../filesystem/names";
import { runJxa } from "../native/jxa";
import { pdfInfo } from "../pdf/kit";
import { ASSEMBLE } from "../pdf/scripts";
import { walk } from "../scan/walk";
import { OSASCRIPT, runFile } from "../shell/run";

const CLEAN_IMAGES = new Set(["jpg", "jpeg", "png", "heic", "heif", "tif", "tiff"]);

export interface SanitizedItem {
  source: string;
  output: string;
  /** What was removed, for the report. */
  removed: string[];
  note?: string;
}

/**
 * Copies a file into `dir` without metadata that identifies you: images lose EXIF, GPS and camera data
 * (pixels and orientation kept), PDFs lose author, title, subject, keywords and creator, and every file
 * loses extended attributes (download source, quarantine flag, tags and Finder comments).
 */
export async function sanitizeFile(source: string, dir: string, quality = 0.92): Promise<SanitizedItem> {
  const name = basename(source);
  const output = join(dir, name);
  const ext = extensionOf(name);
  if (CLEAN_IMAGES.has(ext)) {
    await runFile(OSASCRIPT, ["-l", "JavaScript", "-e", REENCODE_SCRIPT, source, output, String(quality)], {
      timeoutMs: 120_000,
    });
    return { source, output, removed: ["photo metadata (EXIF, GPS, camera)", "extended attributes"] };
  }
  if (ext === "pdf") {
    const [info] = await pdfInfo([source]).catch(() => []);
    if (info && !info.error && !info.encrypted && info.pages) {
      await runJxa(ASSEMBLE, {
        sources: [{ path: source }],
        outputs: [
          {
            path: output,
            pages: Array.from({ length: info.pages }, (_, p) => ({ s: 0, p })),
            attributes: { title: "", author: "", subject: "", creator: "", keywords: [] },
          },
        ],
      });
      return {
        source,
        output,
        removed: ["document details (author, title, subject, keywords)", "extended attributes"],
      };
    }
    await streamCopy(source, output);
    return {
      source,
      output,
      removed: ["extended attributes"],
      note: info?.encrypted ? "Password-protected: details kept" : undefined,
    };
  }
  await streamCopy(source, output);
  return { source, output, removed: ["extended attributes"] };
}

/** A plain byte copy: unlike copyfile, it doesn't carry extended attributes across. */
async function streamCopy(source: string, output: string) {
  await pipeline(createReadStream(source), createWriteStream(output, { flags: "wx" }));
}

/** Sanitizes files and folders (recursively) into `dir`, keeping the folder structure. */
export async function sanitizeInto(
  paths: string[],
  dir: string,
  options: { signal?: AbortSignal; onProgress?: (done: number) => void; quality?: number } = {},
): Promise<SanitizedItem[]> {
  const out: SanitizedItem[] = [];
  for (const p of paths) {
    const info = await stat(p);
    if (!info.isDirectory()) {
      out.push(await sanitizeFile(p, dir, options.quality));
      options.onProgress?.(out.length);
      continue;
    }
    const root = join(dir, basename(p));
    await mkdir(root);
    for await (const e of walk(p, { includeHidden: false, signal: options.signal })) {
      const target = join(root, e.rel);
      if (e.isDir) await mkdir(target, { recursive: true });
      else if (!e.isLink) {
        await mkdir(dirname(target), { recursive: true });
        out.push(await sanitizeFile(e.path, dirname(target), options.quality));
        options.onProgress?.(out.length);
      }
    }
  }
  return out;
}
