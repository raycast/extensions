import { isWindows } from "./binary.js";
import { safeDeviceName } from "./platform-paths.js";

export function sanitizeVideoTitle(name: string): string {
  const maxLen = 200;
  // Path separators (`/`, `\`) are never valid in a single filename component
  // on ANY platform, so strip them everywhere — not just on Windows. The output
  // of this function is used directly as a filename (e.g. the transcript write
  // `${title}.txt`), where a leftover `/` on macOS would turn "AC/DC" into a
  // bogus subpath (ENOENT) or let a remote-controlled title escape the folder.
  const invalidChars = isWindows ? ["<", ">", ":", '"', "/", "\\", "|", "?", "*"] : ["/", "\\", ":"];

  // Trim and remove invalid characters
  let safe = name.trim();
  for (const char of invalidChars) {
    safe = safe.replaceAll(char, "");
  }

  // Remove control characters
  safe = Array.from(safe)
    .filter((char) => char.charCodeAt(0) >= 32)
    .join("");

  // Remove leading dots, and spaces between them, so a title like "..foo" or
  // ". .." can't produce a hidden file or a `..` path-traversal segment once
  // it becomes the name of a file or a folder.
  safe = safe.replace(/^[.\s]+/, "");

  // Remove trailing dots and spaces on Windows
  if (isWindows) safe = safe.replace(/[. ]+$/, "");

  // Replace double or more spaces with single space
  safe = safe.replace(/\s+/g, " ");

  // Truncate to max length only when the title actually exceeds it, preferring
  // the last sentence boundary (.!?) inside the cap. The boundary cut must stay
  // inside this branch: applied unconditionally it chopped every short title at
  // its last punctuation mark ("Mr. Robot S01E01" became "Mr").
  if (safe.length > maxLen) {
    safe = safe.slice(0, maxLen);
    const cutoff = Math.max(safe.lastIndexOf("."), safe.lastIndexOf("!"), safe.lastIndexOf("?"));
    if (cutoff > 0) {
      safe = safe.slice(0, cutoff);
    }
  }

  return safeDeviceName(safe.trim() || "untitled");
}
