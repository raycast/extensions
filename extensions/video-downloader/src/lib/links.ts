import { LinkifyIt } from "linkify-it";
import { normalizeVideoUrl } from "../utils.js";

const linkify = new LinkifyIt({ fuzzyLink: true, fuzzyEmail: false });

// http(s) links in pasted text, in first-seen order, deduplicated after normalizing.
// Without bareDomains, a link must be written with its http(s)://, as a file name
// such as README.md also reads as a domain.
export function extractLinks(text: string, { bareDomains = true } = {}): string[] {
  const links = new Set<string>();
  for (const match of linkify.match(text) ?? []) {
    if (match.schema !== "" && match.schema !== "http:" && match.schema !== "https:") continue;
    if (match.schema === "" && !bareDomains) continue;
    // linkify prefixes a schemeless match with http://
    const url = match.schema === "" ? match.url.replace(/^http:\/\//, "https://") : match.url;
    links.add(normalizeVideoUrl(url));
  }
  return [...links];
}
