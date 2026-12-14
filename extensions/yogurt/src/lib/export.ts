import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { homedir } from "node:os";
import { YogurtError } from "./errors";

export async function saveMarkdown(
  title: string,
  markdown: string,
  directory = join(homedir(), "Downloads"),
): Promise<string> {
  // The title is cut by UTF-8 bytes, a whole character at a time, so the
  // name with its 40-byte suffix stays under the 255-byte filename limit.
  let name = "";
  for (const char of title.replace(/[^\p{L}\p{N} _-]/gu, "").trim()) {
    if (Buffer.byteLength(name + char) > 200) break;
    name += char;
  }
  const filename = (name || "Meeting") + `-${randomUUID()}.md`;
  const path = join(directory, filename);
  try {
    await writeFile(path, markdown, { flag: "wx", mode: 0o600 });
  } catch {
    throw new YogurtError(
      "The Markdown file could not be saved. You can check access to your Downloads folder.",
    );
  }
  return path;
}
