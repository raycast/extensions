import { mkdir, open, rm } from "node:fs/promises";
import { join, parse } from "node:path";

/** What a file name can't hold on macOS or Windows: the folder separators above all. */
const RESERVED_CHARACTERS = new Set('/\\:*?"<>|');

/**
 * The name a downloaded file gets. It comes from the vault, which other people can write to when it's shared: a name
 * like "../../file" must not take the file out of its folder.
 */
export function safeFileName(name: string): string {
  const safe = Array.from(name, (character) =>
    RESERVED_CHARACTERS.has(character) || character < " " || character === "\u007f" ? "_" : character,
  )
    .join("")
    .trim();
  return safe === "" || safe === "." || safe === ".." ? "Attachment" : safe;
}

/** A new, empty file in `folder`: called `name`, or "name 2", "name 3" and so on while a file has that name. */
async function createFile(folder: string, name: string): Promise<string> {
  const { name: base, ext } = parse(name);
  for (let count = 1; ; count++) {
    const path = join(folder, count === 1 ? name : `${base} ${count}${ext}`);
    try {
      // "wx" fails when the name is taken, so two downloads at once never get the same file.
      await (await open(path, "wx")).close();
      return path;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

/**
 * Saves a download in `folder` and returns its path. `write` fills a file created for it, so that no file that's there
 * already is ever written over, and a download that fails leaves nothing behind.
 */
export async function saveDownload(
  folder: string,
  name: string,
  write: (path: string) => Promise<void>,
): Promise<string> {
  await mkdir(folder, { recursive: true });
  const path = await createFile(folder, safeFileName(name));
  try {
    await write(path);
  } catch (error) {
    await rm(path, { force: true }).catch(() => undefined);
    throw error;
  }
  return path;
}
