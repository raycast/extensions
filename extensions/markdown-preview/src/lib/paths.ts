import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Inline links and images: [text](url "title") and ![alt](url "title").
const INLINE_LINK = /(!?\[[^\]]*\]\(\s*<?)([^)\s>]+)(>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\))/g;
// Reference definitions: [id]: url "title"
const REFERENCE_DEFINITION = /^(\s{0,3}\[[^\]]+\]:\s*<?)([^\s>]+)/;
const FENCE = /^\s{0,3}(```|~~~)/;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;

function toFileUrl(url: string, folder: string): string {
  if (HAS_SCHEME.test(url) || url.startsWith("#") || url.startsWith("//")) return url;
  const [path, fragment] = url.split("#", 2);
  let decoded = path;
  try {
    decoded = decodeURI(path);
  } catch {
    // Keep a URL that is not valid percent-encoding as it is.
  }
  const absolute = isAbsolute(decoded) ? decoded : resolve(folder, decoded);
  const fileUrl = pathToFileURL(absolute).href;
  return fragment === undefined ? fileUrl : `${fileUrl}#${fragment}`;
}

/**
 * Points the relative links and images of a Markdown file at the file's own folder, so they keep working
 * in the preview and in exported HTML pages. Code blocks are left untouched.
 */
export function resolveRelativeUrls(markdown: string, folder: string): string {
  let insideFence = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (FENCE.test(line)) {
        insideFence = !insideFence;
        return line;
      }
      if (insideFence) return line;
      return line
        .replace(INLINE_LINK, (_match, start: string, url: string, end: string) => start + toFileUrl(url, folder) + end)
        .replace(REFERENCE_DEFINITION, (_match, start: string, url: string) => start + toFileUrl(url, folder));
    })
    .join("\n");
}
