import validator from "validator";

/** The longest link taken: well within what a tool can be handed on its command line. */
const MAX_URL_LENGTH = 16_384;

/**
 * Validate a user-supplied URL. Restricts to http/https so the pasted value
 * cannot route a `javascript:`, `file:`, `data:`, or `ftp:` URL into the
 * downstream tools — yt-dlp will silently retry generic extractors on weird
 * schemes, gallery-dl errors cryptically, and monolith may produce surprises.
 * A protocol-less URL like `youtube.com/watch?v=…` is accepted here; callers
 * run it through `normalizeUrl` before handing it to a tool.
 */
export function isValidUrl(url: string): boolean {
  // A backslash or control character makes Node's parser and Python's (yt-dlp,
  // gallery-dl) disagree about the host: `https://youtube.com\@127.0.0.1/` is
  // youtube.com to one and 127.0.0.1 to the other. No real link needs them.
  if ([...url].some((c) => c === "\\" || c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f)) return false;
  // Its own limit is 2,083 characters, which a signed download link can pass.
  if (url.length > MAX_URL_LENGTH) return false;
  return validator.isURL(url, { require_protocol: false, protocols: ["http", "https"], validate_length: false });
}

/**
 * Prefix `https://` when a (already-validated) URL has no scheme. yt-dlp and
 * gallery-dl tolerate bare hosts, but monolith treats a scheme-less argument
 * like `example.com/page` as a local file path, so the webpage save would fail
 * or write the wrong thing. Normalising once at submit time keeps every runner
 * fed a real URL.
 */
export function normalizeUrl(url: string): string {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`;
}

/** A video's page on vimeo.com: `/76979871`, `/76979871/abcdef0123` (unlisted), `/channels/staffpicks/76979871`. */
const VIMEO_VIDEO_PATH = /^\/(?:channels\/[^/]+\/)?(\d+)(?:\/([0-9a-f]+))?\/?$/i;

/**
 * The address yt-dlp is given for `url`. A vimeo.com video is read through
 * Vimeo's player unless a browser's logins are used: yt-dlp reads the page
 * itself only for a signed-in account ("The web client only works when
 * logged-in"), while the player serves the same public video without one.
 */
export function ytdlpTarget(url: string, cookiesFromBrowser?: string): string {
  try {
    const parsed = new URL(url);
    // yt-dlp knows TED's pages only with the `www.` they redirect to.
    if (parsed.hostname === "ted.com") {
      parsed.hostname = "www.ted.com";
      return parsed.href;
    }
    if (cookiesFromBrowser) return url;
    if (!/^(www\.)?vimeo\.com$/i.test(parsed.hostname)) return url;
    const match = VIMEO_VIDEO_PATH.exec(parsed.pathname);
    if (!match) return url;
    const hash = match[2] ?? parsed.searchParams.get("h");
    return `https://player.vimeo.com/video/${match[1]}${hash && /^[0-9a-f]+$/i.test(hash) ? `?h=${hash}` : ""}`;
  } catch {
    return url;
  }
}

/**
 * The first of `texts` that is a whole http(s) link, trimmed. For a link taken
 * without the user typing it (the clipboard, a browser tab): the scheme is
 * required there, so a copied `notes.md` or `example.com` isn't downloaded as one.
 */
export function pickLink(texts: (string | undefined | null)[]): string | undefined {
  for (const text of texts) {
    const candidate = text?.trim();
    if (candidate && /^https?:\/\//i.test(candidate) && isValidUrl(candidate)) return candidate;
  }
  return undefined;
}

/**
 * A link copied or selected somewhere, for a form that only fills it in: the scheme may be missing when an address
 * with a path follows (`youtube.com/watch?v=…`), but a file's name (`notes.md`) is no link.
 */
export function takenLink(text: string | undefined | null): string | undefined {
  const candidate = text?.trim() ?? "";
  return pickLink([candidate]) ?? (/^[^/\s]+\/\S/.test(candidate) && isValidUrl(candidate) ? candidate : undefined);
}
