import { Clipboard, environment, LocalStorage } from "@raycast/api";
import { constants } from "node:fs";
import { chmod, copyFile, cp, lstat, mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { browsers } from "./adapters/browser";
import { localCodexId } from "./adapters/codex";
import { captureCodexFile, conversationFile } from "./adapters/codex-file";
import { fileLink } from "./adapters/file";
import { captureMailFile } from "./adapters/mail-file";
import { captureCalendarFile } from "./adapters/organizer";
import { captureWebFile } from "./adapters/web-file";
import { formatLinks } from "./format";
import { Link, LinkingError } from "./link";

export const formats = {
  html: "SingleFile Webpage (.html)",
  webloc: "Website Shortcut (.webloc)",
  eml: "Email Message (.eml)",
  ics: "Calendar Event (.ics)",
  md: "Codex Conversation (.md)",
  mdAssets: "Markdown with Assets",
};
export type FileFormat = keyof typeof formats;
export type CopySource = {
  title: string;
  writers: Partial<Record<FileFormat, (path: string) => Promise<void>>>;
};

export async function chatSource(link: Link): Promise<CopySource> {
  const id = localCodexId(link.url);
  if (!id) throw new LinkingError("Choose a local Codex chat.");
  const chat = await captureCodexFile(id, link.title);
  return {
    title: chat.title,
    writers: {
      html: (path) => chat.write(path, "html"),
      md: chat.write,
      mdAssets: (path) => chat.write(path, "mdAssets"),
    },
  };
}

export async function captureSource(bundleId: string, downloads?: string): Promise<CopySource> {
  if (browsers.has(bundleId)) {
    const page = await captureWebFile(bundleId, downloads);
    return {
      title: page.title,
      writers: { html: (path) => page.write(path, "html"), webloc: (path) => page.write(path, "webloc") },
    };
  }
  if (bundleId === "com.apple.mail") {
    const mail = await captureMailFile();
    return { title: mail.title, writers: { eml: mail.write } };
  }
  if (bundleId === "com.apple.iCal") {
    const event = await captureCalendarFile();
    return { title: event.title, writers: { ics: (path) => writeFile(path, event.ics, { flag: "wx", mode: 0o600 }) } };
  }
  throw new LinkingError("Open a webpage, select one Mail message or Calendar event, or choose a local Codex chat.");
}

const recentKey = "recentCopyFolders";
const previousKey = "lastClipboardCopy";

export async function recentFolders(): Promise<string[]> {
  try {
    const items = JSON.parse((await LocalStorage.getItem<string>(recentKey)) || "[]");
    if (!Array.isArray(items)) return [];
    const folders = items.filter((path): path is string => typeof path === "string" && isAbsolute(path)).slice(0, 8);
    const exists = await Promise.all(
      folders.map((path) =>
        stat(path).then(
          (s) => s.isDirectory(),
          () => false,
        ),
      ),
    );
    return folders.filter((_, i) => exists[i]);
  } catch {
    return [];
  }
}

function extension(format: FileFormat) {
  return format === "mdAssets" ? "" : "." + format;
}

export function fileStem(title: string, format: FileFormat) {
  let name = title
    .normalize("NFC")
    .replace(/[\\/:\p{Cc}]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  const suffix = extension(format);
  if (suffix && name.toLowerCase().endsWith(suffix)) name = name.slice(0, -suffix.length);
  name = name.replace(/^[. ]+|[. ]+$/g, "");
  // Leave room for the extension and a collision suffix, including on filesystems using decomposed Unicode.
  let stem = "";
  for (const char of name) {
    if (Buffer.byteLength((stem + char).normalize("NFD")) > 220) break;
    stem += char;
  }
  return stem.trim();
}

async function secureFolder(path: string, root = true) {
  if (!(await lstat(path)).isDirectory()) throw new LinkingError("The Markdown folder is missing.");
  await chmod(path, 0o700);
  const entries = await readdir(path, { withFileTypes: true });
  if (root && !entries.some((entry) => entry.name === conversationFile && entry.isFile())) {
    throw new LinkingError(`The Markdown folder is missing ${conversationFile}.`);
  }
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (entry.isDirectory()) await secureFolder(child, false);
    else if (entry.isFile()) await chmod(child, 0o600);
    else throw new LinkingError("The Markdown folder contains an unsupported file or shortcut.");
  }
}

async function saveUnique(source: string, folder: string, stem: string, format: FileFormat) {
  for (let i = 1; ; i++) {
    const name = stem + (i === 1 ? "" : ` (${i})`) + extension(format);
    const target = join(folder, name);
    try {
      if (format === "mdAssets") await mkdir(target, { mode: 0o700 });
      else await copyFile(source, target, constants.COPYFILE_EXCL);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    if (format === "mdAssets") {
      // Only a directory reserved by this call can be removed after a failed transfer.
      try {
        for (const name of await readdir(source)) {
          await cp(join(source, name), join(target, name), { recursive: true, force: false, errorOnExist: true });
        }
      } catch (error) {
        await rm(target, { recursive: true, force: true }).catch(() => undefined);
        throw error;
      }
    }
    return target;
  }
}

async function keepClipboardCopy(root: string, dir: string) {
  const previous = await LocalStorage.getItem<string>(previousKey);
  const current = basename(dir);
  await LocalStorage.setItem(previousKey, current);
  if (previous && previous !== current && /^copy-[a-zA-Z0-9]{6}$/.test(previous)) {
    await rm(join(root, previous), { recursive: true, force: true });
  }
}

export async function exportCopy(
  source: CopySource,
  title: string,
  format: FileFormat,
  destination: { folder: string; settings: Preferences.SaveACopy } | "clipboard",
) {
  const write = source.writers[format];
  if (!write) throw new LinkingError("Choose a format available for this item.");
  const stem = fileStem(title, format);
  if (!stem) throw new LinkingError(format === "mdAssets" ? "Enter a folder name." : "Enter a file name.");
  if (
    destination !== "clipboard" &&
    (!isAbsolute(destination.folder) || !(await stat(destination.folder).catch(() => undefined))?.isDirectory())
  ) {
    throw new LinkingError("Choose an available folder first.");
  }

  const root = join(environment.supportPath, "copies");
  await mkdir(root, { recursive: true, mode: 0o700 });
  const dir = await mkdtemp(join(root, "copy-"));
  const staged = join(dir, stem + extension(format));
  let keep = false;
  try {
    await write(staged);
    if (format === "mdAssets") await secureFolder(staged);
    else await chmod(staged, 0o600);
    if (destination === "clipboard") {
      await Clipboard.copy({ file: staged }).catch(() => {
        throw new LinkingError(`Could not copy the ${format === "mdAssets" ? "folder" : "file"} to the clipboard.`);
      });
      keep = true;
      await keepClipboardCopy(root, dir).catch(() => undefined);
      return { path: staged };
    }
    const { folder, settings } = destination;
    const path = await saveUnique(staged, folder, stem, format);
    const recent = await recentFolders();
    const folders = [folder, ...recent.filter((item) => item !== folder)].slice(0, 8);
    await LocalStorage.setItem(recentKey, JSON.stringify(folders)).catch(() => undefined);
    if (settings.copySavedMarkdown) {
      try {
        const link = fileLink(
          format === "mdAssets" ? join(path, conversationFile) : path,
          "Clipmark",
          settings.relativeBase,
        );
        await Clipboard.copy(formatLinks([link], "markdown", settings));
      } catch {
        return {
          path,
          warning: `The ${format === "mdAssets" ? "folder" : "file"} was saved, but its Markdown link could not be copied.`,
        };
      }
    }
    return { path };
  } finally {
    if (!keep) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
