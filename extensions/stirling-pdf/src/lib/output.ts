import { constants, createWriteStream, statSync } from "node:fs";
import { copyFile, mkdtemp, open, rm, stat } from "node:fs/promises";
import type { IncomingHttpHeaders } from "node:http";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ConfigError } from "./backend";
import { RequestError } from "./errors";
import type { ToolRequest } from "./tools";

const SAFE_EXTENSION = /^\.[a-z0-9]{1,10}$/i;
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(\.|$)/i;

const EXTENSION_BY_TYPE: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/zip": ".zip",
  "application/x-zip-compressed": ".zip",
  "application/rtf": ".rtf",
  "application/vnd.oasis.opendocument.text": ".odt",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "text/markdown": ".md",
  "text/plain": ".txt",
};

/** File systems limit names to 255 bytes; this leaves room for the extension and a counter. */
const MAX_STEM_BYTES = 200;

/** Name of the result: the server's name, changed only when it is unusable or equal to the source name. */
export function resultName(headers: IncomingHttpHeaders, request: ToolRequest): string {
  const source = request.files[0] ? basename(request.files[0]) : "web-page.pdf";
  const sourceStem = stem(source);
  const served = servedFileName(headers["content-disposition"]);
  const type = headers["content-type"]?.split(";")[0].trim().toLowerCase() ?? "";
  const servedExtension = served && SAFE_EXTENSION.test(extname(served)) ? extname(served) : undefined;
  const extension = servedExtension || EXTENSION_BY_TYPE[type] || ".pdf";
  const servedStem = served ? stem(served) : sourceStem;
  const isSourceName = servedStem.normalize("NFC") === sourceStem.normalize("NFC");
  const name = isSourceName ? `${sourceStem}-${request.suffix}` : servedStem;
  return truncateBytes(name, MAX_STEM_BYTES) + extension;
}

/** The server controls this header, so only a safe base name is kept. */
function servedFileName(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const extended = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(header)?.[1];
  const plain = /filename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(header);
  const raw = (extended ?? plain?.[1] ?? plain?.[2])?.trim();
  if (!raw) return undefined;
  const name = decode(raw).split(/[/\\]/).pop() ?? "";
  // Windows refuses these characters, trailing dots and spaces, and device names, even with an extension.
  const clean = name
    .replace(/[\p{Cc}<>:"|?*]/gu, "")
    .replace(/^\.+/, "")
    .replace(/[. ]+$/, "")
    .trim();
  if (!clean) return undefined;
  return WINDOWS_RESERVED_NAME.test(clean) ? `_${clean}` : clean;
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function truncateBytes(value: string, limit: number): string {
  let result = value;
  while (Buffer.byteLength(result) > limit) result = [...result].slice(0, -1).join("");
  return result;
}

function stem(name: string): string {
  return basename(name, extname(name));
}

/** Saves the body in `outputFolder`, else next to the source file, else in Downloads. Never overwrites a file. */
export async function saveResult(
  body: Readable,
  name: string,
  request: ToolRequest,
  signal?: AbortSignal,
  fallbackFolder = join(homedir(), "Downloads"),
  outputFolder?: string,
): Promise<string> {
  const temporaryFolder = await mkdtemp(join(tmpdir(), "stirling-pdf-"));
  try {
    const temporaryFile = join(temporaryFolder, "result");
    await pipeline(body, createWriteStream(temporaryFile), { signal });
    const { size } = await stat(temporaryFile);
    if (size === 0) throw new RequestError("The server returned an empty file.", { fileSpecific: true });
    // Stirling can answer 200 with the unchanged upload when the input is not a PDF.
    if (extname(name).toLowerCase() === ".pdf" && !(await startsWith(temporaryFile, "%PDF-"))) {
      throw new RequestError("The server did not return a valid PDF. Check that the source file is a PDF.", {
        fileSpecific: true,
      });
    }

    if (outputFolder) {
      try {
        return await copyWithoutOverwrite(temporaryFile, outputFolder, name);
      } catch {
        // The operation may have been billed: keep the result when the chosen folder is unavailable.
        return await copyWithoutOverwrite(temporaryFile, fallbackFolder, name);
      }
    }
    if (!request.files[0]) return await copyWithoutOverwrite(temporaryFile, fallbackFolder, name);
    try {
      return await copyWithoutOverwrite(temporaryFile, dirname(request.files[0]), name);
    } catch {
      // The operation may have been billed: keep the result when the source folder is read-only or gone.
      return await copyWithoutOverwrite(temporaryFile, fallbackFolder, name);
    }
  } finally {
    await rm(temporaryFolder, { recursive: true, force: true });
  }
}

async function startsWith(path: string, prefix: string): Promise<boolean> {
  const file = await open(path, "r");
  try {
    const buffer = Buffer.alloc(prefix.length);
    const { bytesRead } = await file.read(buffer, 0, prefix.length, 0);
    return buffer.toString("latin1", 0, bytesRead) === prefix;
  } finally {
    await file.close();
  }
}

async function copyWithoutOverwrite(source: string, folder: string, name: string): Promise<string> {
  const extension = extname(name);
  for (let attempt = 1; ; attempt++) {
    const destination = join(folder, attempt === 1 ? name : `${stem(name)}-${attempt}${extension}`);
    try {
      await copyFile(source, destination, constants.COPYFILE_EXCL);
      return destination;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

export interface OutputPreferences {
  outputLocation?: string;
  outputFolder?: string;
}

/** The folder chosen for results, or undefined to save next to the source. */
export function resolveOutputFolder(preferences: OutputPreferences): string | undefined {
  if (preferences.outputLocation !== "folder") return undefined;
  const folder = preferences.outputFolder?.trim();
  if (!folder) throw new ConfigError("Choose the folder for results in the extension preferences.");
  let isFolder = false;
  try {
    isFolder = statSync(folder).isDirectory();
  } catch {
    isFolder = false;
  }
  if (!isFolder)
    throw new ConfigError("The folder for results no longer exists. Choose another one in the extension preferences.");
  return folder;
}
