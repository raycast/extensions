/**
 * Pulls a shortenable http(s) URL out of free text (an argument, the selected
 * text or the clipboard). Pure, so it is unit tested outside Raycast.
 *
 * Rules:
 * - The whole trimmed text as an http(s) URL wins.
 * - A bare host such as "example.com/page" (no spaces, a dot in the host) is
 *   read as https, but only when allowBareHost is set (the typed argument).
 *   Selected text and the clipboard need an explicit http(s):// URL, so a file
 *   name such as "notes.md" or "report.pdf" is not taken for a web address.
 * - Otherwise the first http(s) URL inside the text is used, minus trailing
 *   punctuation that usually ends a sentence. A closing bracket stays when the
 *   URL also opens it, as in https://en.wikipedia.org/wiki/Foo_(bar).
 * - Anything else (other schemes, plain words) returns null.
 */
export function extractUrl(input: string | null | undefined, options: { allowBareHost?: boolean } = {}): string | null {
  if (!input) return null;
  const text = input.trim();
  if (!text) return null;

  const whole = asHttpUrl(text);
  if (whole) return whole;

  if (options.allowBareHost && !/\s/.test(text) && !/^[a-z][a-z0-9+.-]*:/i.test(text)) {
    const bare = asHttpUrl(`https://${text}`);
    if (bare && looksLikeHost(new URL(bare).hostname)) return bare;
  }

  const match = text.match(/https?:\/\/[^\s<>"'`]+/i);
  if (match) {
    return asHttpUrl(trimSentenceEnd(match[0]));
  }
  return null;
}

const OPENING: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

function trimSentenceEnd(url: string): string {
  let end = url;
  while (/[),.;:!?\]}>]$/.test(end)) {
    const last = end[end.length - 1];
    const opening = OPENING[last];
    if (opening && end.split(opening).length >= end.split(last).length) break;
    end = end.slice(0, -1);
  }
  return end;
}

function asHttpUrl(candidate: string): string | null {
  if (/\s/.test(candidate)) return null;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!looksLikeHost(parsed.hostname)) return null;
  return candidate;
}

function looksLikeHost(hostname: string): boolean {
  if (!hostname.includes(".")) return false;
  const tld = hostname.split(".").pop() ?? "";
  return tld.length >= 2 && /^[a-z0-9-]+$/i.test(tld);
}

/** "https://flyn.co/abc" -> "flyn.co/abc", for compact list rows. */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

/** A custom back-half is optional; when given it must match the API rule. */
export function validateSlug(slug: string | null | undefined): string | null {
  const value = (slug ?? "").trim();
  if (!value) return null;
  if (value.length > 100) return "A custom back-half must be 100 characters or fewer.";
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
    return "A custom back-half can only contain letters, numbers, hyphens and underscores.";
  }
  return null;
}
