/**
 * Validates and normalizes an HTTP(S) URL string.
 */
export function normalizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Extracts the first valid HTTP(S) URL from arbitrary text.
 */
export function extractUrlFromText(text: string): string | null {
  const trimmed = text.trim();
  // Direct-URL path only when whitespace-free: new URL() strips line breaks and would merge following prose into the URL.
  if (!/\s/.test(trimmed)) {
    // Strip sentence punctuation before parsing: "https://example.com." is itself a valid URL.
    const direct = normalizeHttpUrl(trimmed.replace(/[.,;:!?]+$/, ""));
    if (direct) {
      return direct;
    }
  }

  const match = text.match(/https?:\/\/[^\s<>()"']+/i);
  if (!match) {
    return null;
  }

  // Strip common trailing punctuation when URLs are copied from prose.
  const cleaned = match[0].replace(/[.,;:!?]+$/, "");
  return normalizeHttpUrl(cleaned);
}

/**
 * Builds the verified Lens for Mac custom URL scheme handoff URL.
 * Uses percent-encoding (%20) rather than '+' for spaces.
 */
export function buildLensUrl(targetUrl: string, title?: string): string {
  const params = [`url=${encodeURIComponent(targetUrl)}`];
  const cleanTitle = title?.trim();
  if (cleanTitle) {
    params.push(`title=${encodeURIComponent(cleanTitle)}`);
  }
  return `sendtolens://send?${params.join("&")}`;
}

/**
 * Builds a Markdown link with brackets escaped in the label.
 */
export function buildMarkdownLink(title: string, url: string): string {
  const label = title.replace(/[\\[\]]/g, "\\$&");
  return `[${label}](${url})`;
}
