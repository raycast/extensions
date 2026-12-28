/** Names and domains in what a person typed, selected or copied. */

/** The endings shown first: the ones most new names are registered in. */
export const POPULAR_ENDINGS = ["com", "ai", "io", "co", "app", "dev", "net", "org", "xyz", "me", "shop", "store"];

export const MOST_NAMES = 50;

const DOMAIN = /(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}/gi;

/** Common file extensions that look like a domain ending in pasted notes or filenames. */
const FILE_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "svg",
  "webp",
  "ico",
  "bmp",
  "tiff",
  "pdf",
  "txt",
  "md",
  "mdx",
  "json",
  "csv",
  "tsv",
  "xml",
  "yml",
  "yaml",
  "toml",
  "ini",
  "env",
  "log",
  "lock",
  "map",
  "js",
  "mjs",
  "cjs",
  "ts",
  "mts",
  "cts",
  "jsx",
  "tsx",
  "css",
  "scss",
  "sass",
  "less",
  "html",
  "htm",
  "py",
  "rb",
  "go",
  "rs",
  "java",
  "kt",
  "swift",
  "php",
  "sh",
  "bash",
  "zsh",
  "sql",
  "zip",
  "tar",
  "gz",
  "tgz",
  "rar",
  "7z",
  "mp3",
  "mp4",
  "wav",
  "mov",
  "avi",
  "mkv",
  "webm",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "dmg",
  "pkg",
  "exe",
  "msi",
  "deb",
  "rpm",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
]);

function isLikelyDomain(candidate: string): boolean {
  const clean = candidate.toLowerCase().replace(/^www\./, "");
  const parts = clean.split(".");
  if (parts.length < 2) return false;
  const tld = parts[parts.length - 1];
  return !FILE_EXTENSIONS.has(tld);
}

/** "The Quiet Fig" -> "thequietfig": the letters and digits a domain can carry. */
export function toLabel(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

/** "https://www.acme.com/about" and "acme.com" -> "acme.com". Null when the text is not one domain. */
export function toDomain(text: string): string | null {
  const host = text
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#:]/)[0];
  return host.match(DOMAIN)?.[0] === host && isLikelyDomain(host) ? host : null;
}

const BULLET = /^\s*(?:[-*\u2022\u2013]|\d+[.)])\s+/;
const URL_IN_TEXT = /[a-z][a-z0-9+.-]*:\/\/\S+/gi;

function extractDomains(text: string): string[] {
  return (text.match(DOMAIN) ?? []).map((d) => d.toLowerCase().replace(/^www\./, "")).filter(isLikelyDomain);
}

interface TextEntry {
  text: string;
  domainsOnly: boolean;
}

/**
 * The entries of a list: its bulleted or numbered lines when it has them (plus explicit domains from non-bulleted
 * lines), else its lines, and on a single line what stands between commas. A line that ends in a colon introduces the
 * list.
 */
function entriesOf(text: string): TextEntry[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() && !/:[*_\s]*$/.test(line));
  const bulleted = lines.filter((line) => BULLET.test(line));
  if (bulleted.length > 1) {
    return lines
      .filter((line) => BULLET.test(line) || extractDomains(line).length > 0)
      .map((line) => ({ text: line, domainsOnly: !BULLET.test(line) }));
  }
  const raw = lines.length > 1 ? lines : lines.flatMap((line) => line.split(/[,;]/));
  return raw.map((line) => ({ text: line, domainsOnly: false }));
}

/** One line of a list without its bullet, number, bold marks and the explanation behind the name. */
function nameOnLine(line: string): string {
  return line
    .replace(BULLET, "")
    .replace(/[*_`"\u201c\u201d]/g, "")
    .split(/\s+[-\u2013\u2014|]\s+|[:(\t]/)[0]
    .trim();
}

function isFilename(value: string): boolean {
  const match = value
    .trim()
    .toLowerCase()
    .match(/\.([a-z0-9]{2,5})$/);
  return Boolean(match && FILE_EXTENSIONS.has(match[1]));
}

/**
 * The domains to check for a text, handled entry by entry so a domain on one line never drops name-only entries on
 * other lines, and non-bulleted explicit domains are kept without turning surrounding prose into fake domains. URLs
 * and file names such as .png or .json never become bare-word domains. A line of more than four words is a sentence
 * and no name.
 */
export function domainsIn(text: string, ending: string): string[] {
  const domains: string[] = [];
  for (const { text: entry, domainsOnly } of entriesOf(text)) {
    const entryDomains = extractDomains(entry);
    if (domainsOnly) {
      domains.push(...entryDomains);
      continue;
    }

    const withoutUrls = entry.replace(URL_IN_TEXT, "").trim();
    const rawName = withoutUrls ? nameOnLine(withoutUrls) : "";
    const isShortName =
      rawName.length > 1 &&
      rawName.split(/\s+/).length <= 4 &&
      extractDomains(rawName).length === 0 &&
      !toDomain(rawName) &&
      !isFilename(rawName);
    const label = isShortName ? toLabel(rawName) : "";

    if (entryDomains.length > 0) {
      const domainLabels = new Set(entryDomains.map((d) => d.split(".")[0]));
      if (label.length > 1 && !domainLabels.has(label)) {
        domains.push(`${label}.${ending}`);
      }
      domains.push(...entryDomains);
    } else if (label.length > 1) {
      domains.push(`${label}.${ending}`);
    }
  }
  return [...new Set(domains)].slice(0, MOST_NAMES);
}
