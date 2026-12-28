import { Cache, getPreferenceValues } from "@raycast/api";
import { createHash } from "node:crypto";
import { resolveBrowser } from "./browsers.js";
import { ytdlpConfigUsed } from "./config.js";
import {
  detectSource,
  isInstagram,
  isPhotoPost,
  isSpotify,
  isVideoPage,
  isXProfile,
  SPOTIFY_UNSUPPORTED,
} from "./detect.js";
import { LinkContext, LinkKind, LinkLoadError, hasBody } from "./link-context.js";
import { loadArchivedPage } from "./sources/archive.js";
import { loadPageLink } from "./sources/page.js";
import { loadPostLink } from "./sources/post.js";
import { loadVideoLink } from "./sources/video.js";
import { AI_LOGIN_HINT, LOGIN_HINT, errorSummary, isNoMediaError, needsLogin } from "./run.js";
import { isValidUrl, normalizeUrl } from "./url.js";
import { Visitor, type VisitorSpec } from "./visitor.js";

// The one way into a link for the chat and the AI tools: validate the URL,
// route it to the video, post or page reader, and keep the result for a few
// hours so reopening a recent chat is instant.

const cache = new Cache({ namespace: "link-context" });
const TTL_MS = 6 * 60 * 60 * 1000;

/**
 * Which reader a link goes to: the Download command's routing, with galleries
 * read as posts. An Instagram reel is a video to download, and a post to
 * read: its caption, with the login Cookies from Browser gives (a video is
 * read without one, and Instagram shows little to a guest). A TED talk or a
 * Loom recording is a page to Download, which finds the video by asking, and
 * a video to read: what is said in it is its text.
 */
export function linkKindOf(url: string): LinkKind {
  if (isInstagram(url)) return "post";
  if (isVideoPage(url)) return "video";
  switch (detectSource(url)) {
    case "video":
      return "video";
    case "gallery":
      return "post";
    default:
      return "page";
  }
}

/** An account isn't one post: reading it would pass off its latest one as the whole. */
const X_PROFILE_UNREAD =
  "This is a whole X profile, not one post. Open one of its posts to read it, or use Download to save the profile's images and videos.";

function postLogin() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  return resolveBrowser(prefs.cookiesFromBrowser ?? "", prefs.cookiesFromBrowserCustom);
}

function postScope(spec: string): string {
  return `post-v2:${spec ? createHash("sha256").update(spec).digest("hex") : "guest"}:`;
}

export function isEarlierPostChat(chat: { key: string; kind?: LinkKind }): boolean {
  return chat.kind === "post" && !chat.key.startsWith("post-v2:");
}

export function visibleChats<Chat extends { key: string; kind?: LinkKind }>(chats: Chat[]): Chat[] {
  const login = postLogin();
  const scope = postScope(login.spec);
  return chats.filter((chat) => chat.kind !== "post" || (!login.warning && chat.key.startsWith(scope)));
}

/**
 * The live page, or — with `fallback`, when it refuses (a bot wall, a dead
 * link) or has no readable text — the Internet Archive's copy. A login, a
 * paywall or a legal block never falls back (page.ts offers no archive fix
 * for them), and neither does a refused local address: it isn't a LinkLoadError.
 * With `visitor`, the page is read as that person.
 */
async function readPage(
  url: string,
  signal: AbortSignal | undefined,
  fallback: boolean,
  visitor: Visitor | undefined,
): Promise<LinkContext> {
  let live: LinkContext;
  try {
    live = await loadPageLink(url, { signal, visitor });
  } catch (error) {
    if (!fallback || !(error instanceof LinkLoadError) || error.fix !== "archive") throw error;
    return loadArchivedPage(url, { signal }).catch(() => {
      throw error;
    });
  }
  // A login or paywall page that answered HTTP 200 is the site's decision too.
  if (!fallback || hasBody(live) || live.noteReason === "access") return live;
  return loadArchivedPage(url, { signal }).catch(() => live);
}

/**
 * True when yt-dlp failed because the post has no video for it. A Facebook post of photos is "not found" there.
 */
export function isPostWithoutVideo(url: string, message: string): boolean {
  return (
    isPhotoPost(url) &&
    (/no video/i.test(message) ||
      isNoMediaError(message, true) ||
      /Unable to download webpage: HTTP Error 404/.test(message))
  );
}

/**
 * A video link's context. On X, TikTok or Facebook, a post without a video isn't one yt-dlp can
 * read: gallery-dl reads it as a post instead. Any other failure is cut down
 * to the tool's own error line, without the command line around it.
 */
async function readVideo(
  url: string,
  options: {
    signal?: AbortSignal;
    language: string;
    login?: ReturnType<typeof postLogin>;
    archiveFallback: boolean;
    visitor?: Visitor;
    /** The person's browser, for a video kept from guests (see `orWithLogin`). */
    loginIfRefused?: string;
  },
): Promise<LinkContext> {
  const { signal, language } = options;
  const page = url.replace(/#.*$/, "");
  try {
    const ctx = await loadVideoLink(url, {
      signal,
      language,
      loginIfRefused: options.loginIfRefused,
      guest: !options.visitor,
    });
    // Its page's own key, whichever reader answered: a chat started when the page was read goes on.
    return isVideoPage(url) ? { ...ctx, key: page } : ctx;
  } catch (error) {
    if (signal?.aborted || error instanceof LinkLoadError || !(error instanceof Error)) throw error;
    // Without yt-dlp, or where it can't read the talk, the page still says what it is about.
    if (isVideoPage(url)) return readPage(page, signal, options.archiveFallback, options.visitor);
    if (isPostWithoutVideo(url, error.message)) {
      if (options.login?.warning) throw new LinkLoadError(`Cookies from Browser: ${options.login.warning}`, "login");
      try {
        return await loadPostLink(url, {
          signal: options.signal,
          cookiesFromBrowser: options.login?.spec || undefined,
        });
      } catch {
        /* not readable as a post either — report the video error below */
      }
    }
    // The AI tools read a video without the browser's cookies, so a site that wants a login isn't answered with the
    // preference there (it changes nothing for them) but with what uses it.
    if (needsLogin(error.message)) {
      const loginHint = options.visitor ? LOGIN_HINT : AI_LOGIN_HINT;
      throw new LinkLoadError(errorSummary(error.message, 500, { loginHint }), "login", { cause: error });
    }
    const summary = errorSummary(error.message);
    if (summary === error.message) throw error;
    throw Object.assign(new Error(summary), { name: error.name, cause: error });
  }
}

/**
 * Everything the chat can know about `url`. Rejects anything that isn't an
 * http(s) link before a tool or a request sees it, so a value such as
 * `--batch-file=…` can never reach yt-dlp or gallery-dl as an option.
 */
export async function loadLinkContext(
  raw: string,
  options: {
    signal?: AbortSignal;
    language?: string;
    force?: boolean;
    /** Pages: read the Internet Archive's saved copy instead of the live page. */
    archived?: boolean;
    /** Pages: when the live page refuses or has no text, try the Internet Archive's copy (for the AI tools). */
    archiveFallback?: boolean;
    /**
     * Read a page or a video as this person, with their browser's login. Only for a link they opened themselves: a
     * link an AI tool is given may come from a text it read, and mustn't show it what only the person can see.
     */
    visitor?: VisitorSpec;
  } = {},
): Promise<LinkContext> {
  // The AI tools pass whatever the model sent: anything but text is refused the same way.
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed || !isValidUrl(trimmed)) throw new Error("Invalid URL — provide an http(s) link.");
  // The standard parsed form: what every reader gets, so no tool parses the raw text its own way.
  const parsed = new URL(normalizeUrl(trimmed));
  const kind = linkKindOf(parsed.href);
  // A page's `#fragment` never reaches the server: with it, the Internet
  // Archive is asked about an address it doesn't know, and every fragment
  // of one page gets its own cache entry.
  if (kind === "page") parsed.hash = "";
  const url = parsed.href;
  if (isSpotify(url)) throw new LinkLoadError(SPOTIFY_UNSUPPORTED);
  if (isXProfile(url)) throw new LinkLoadError(X_PROFILE_UNREAD);

  const archived = kind === "page" && !!options.archived;
  const language = kind === "video" ? options.language?.trim() || "auto" : archived ? "archive" : "-";
  const login = kind === "page" ? undefined : postLogin();
  if (kind === "post" && login?.warning) throw new LinkLoadError(`Cookies from Browser: ${login.warning}`, "login");
  const visitor = options.visitor && new Visitor(options.visitor);
  // What a person was shown is kept apart from what the AI tools may read.
  const asPerson =
    (kind === "page" && !archived && !!options.visitor?.browser) ||
    // yt-dlp's configuration file may hold a login; an AI tool's reading does without it.
    (kind === "video" && !!options.visitor && ytdlpConfigUsed());
  const person = asPerson ? "|person" : "";
  const key = `v2|${kind}|${language}|${url}${person}`;
  const cacheable = !login?.spec && !login?.warning;
  if (cacheable && !options.force) {
    const raw = cache.get(key);
    if (raw) {
      try {
        const cached = JSON.parse(raw) as LinkContext;
        if (Date.now() - cached.fetchedAt < TTL_MS) return cached;
      } catch {
        /* corrupt entry — read again */
      }
    }
  }

  const ctx =
    kind === "video"
      ? await readVideo(url, {
          signal: options.signal,
          language,
          login,
          archiveFallback: !!options.archiveFallback,
          visitor,
          loginIfRefused: options.visitor?.browser,
        })
      : kind === "post"
        ? await loadPostLink(url, { signal: options.signal, cookiesFromBrowser: login?.spec || undefined })
        : archived
          ? await loadArchivedPage(url, { signal: options.signal })
          : await readPage(url, options.signal, !!options.archiveFallback, visitor);

  // Without a body, read again next time: captions may have been rate-limited, or a login added since.
  const result = ctx.kind === "post" ? { ...ctx, key: postScope(login?.spec ?? "") + ctx.key } : ctx;
  // Nor is a page kept that stood in for a video: with yt-dlp installed since, its transcript can be read.
  const standIn = kind === "video" && ctx.kind === "page";
  // Nor a page read with a login: it is nobody else's, and the next person at this computer may have signed out.
  const personal = person !== "" && visitor?.usedLogin;
  if (cacheable && hasBody(result) && !standIn && !personal) {
    try {
      // An archived copy the tools fell back to is kept apart from the live page.
      cache.set(ctx.archive ? `v2|${kind}|archive|${url}` : key, JSON.stringify(result));
    } catch {
      /* cache full or unavailable — not worth failing over */
    }
  }
  return result;
}
