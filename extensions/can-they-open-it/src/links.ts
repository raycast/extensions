import { Parser } from "htmlparser2";
import { setTimeout as wait } from "node:timers/promises";
import { checkFigmaFile } from "./figma.ts";
import { checkNotionPage, notionTarget } from "./notion.ts";

export const MAX_LINKS = 20;

export type SharedLink = {
  url: string;
  provider: "Google" | "Notion" | "Figma" | "Other";
  label: string;
};

export type CheckResult = {
  link: SharedLink;
  status: "open" | "access" | "unknown";
  detail: string;
  source?: "sharing";
  reason?: "sign-in";
  publicUrl?: string;
  setup?: "Figma" | "Notion";
};

export type ProviderCredentials = { figmaToken?: string; notionToken?: string };

type Resource = {
  provider: Exclude<SharedLink["provider"], "Other">;
  kind: string;
  id: string;
};

const googleEditors = {
  document: "Google Docs",
  spreadsheets: "Google Sheets",
  presentation: "Google Slides",
} as const;
const maxClipboardHtmlLength = 128_000;
const maxResponseBytes = 1024 * 1024;
const googleRequestSlots = new Map<string, number>();

function resourceFor(url: URL): Resource | undefined {
  if (url.protocol !== "https:" || url.username || url.password || url.port) return;

  const { hostname, pathname } = url;
  if (hostname === "docs.google.com") {
    const document = pathname.match(
      /^\/(document|spreadsheets|presentation)(?:\/u\/\d+)?\/d\/(e\/)?([\w-]{10,})(?:\/(?:edit|view|preview|mobilebasic|present|htmlpresent|pub|pubhtml|embed))?\/?$/,
    );
    if (document) {
      const kind = googleEditors[document[1] as keyof typeof googleEditors];
      return { provider: "Google", kind, id: (document[2] ?? "") + document[3] };
    }
  }
  if (hostname === "drive.google.com") {
    const file = pathname.match(/^\/file\/d\/([\w-]{10,})(?:\/(?:view|preview|edit))?\/?$/);
    if (file) return { provider: "Google", kind: "Drive file", id: file[1] };
    const folder = pathname.match(/^\/drive(?:\/u\/\d+)?\/folders\/([\w-]{10,})\/?$/);
    if (folder) return { provider: "Google", kind: "Drive folder", id: folder[1] };
    const id = url.searchParams.get("id");
    if (pathname === "/open" && id && /^[\w-]{10,}$/.test(id)) {
      return { provider: "Google", kind: "Legacy Drive link", id };
    }
  }
  const notion = notionTarget(url);
  if (notion) return { provider: "Notion", kind: "Notion page", id: notion.pageId ?? url.pathname };
  if (hostname === "figma.com" || hostname === "www.figma.com") {
    const file = pathname.match(
      /^\/(community\/file|file|design|proto|board|slides|make)\/([a-z0-9]{6,})(?:\/[\w.%~-]+)?\/?$/i,
    );
    if (file) {
      const kind =
        {
          "community/file": "Figma Community",
          proto: "Figma prototype",
          make: "Figma Make",
          board: "FigJam board",
        }[file[1].toLowerCase()] ?? "Figma file";
      return { provider: "Figma", kind, id: file[2] };
    }
  }
}

function trimLink(token: string): string {
  let end = token.length;
  for (; end > 0; end--) {
    const last = token[end - 1];
    if (/[.!?,;:…]/.test(last)) continue;
    const opener = last === ")" ? "(" : last === "]" ? "[" : last === "}" ? "{" : undefined;
    if (!opener) break;
    const chars = Array.from(token.slice(0, end));
    const opens = chars.filter((char) => char === opener).length;
    const closes = chars.filter((char) => char === last).length;
    if (closes <= opens) break;
  }
  return token.slice(0, end);
}

function parseWebUrl(value: string): URL | null {
  if (value.length > 4096 || !/^https?:\/\//i.test(value)) return null;
  // URL.parse strips some ASCII controls, so reject them before parsing clipboard data.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u0020\u007f]/.test(value)) return null;
  const url = URL.parse(value);
  return url && !url.username && !url.password && url.href.length <= 4096 ? url : null;
}

export function appendRichClipboardLinks(text: string, html: string | undefined): string {
  if (!html || html.length > maxClipboardHtmlLength) return text;
  const present = new Set(extractLinks(text).map(({ url }) => url));
  const extra: string[] = [];
  let anchor: { url: string; label: string } | undefined;
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name !== "a" || !attributes.href || present.size > MAX_LINKS) return;
      const url = parseWebUrl(attributes.href);
      if (!url || present.has(url.href)) return;
      present.add(url.href);
      anchor = { url: url.href, label: "" };
    },
    ontext(value) {
      if (anchor) anchor.label += value.slice(0, 72 - anchor.label.length);
    },
    onclosetag(name) {
      if (name !== "a" || !anchor) return;
      const label = anchor.label.replace(/[[\]\r\n]/g, " ").trim();
      const url = `<${anchor.url}>`;
      extra.push(label ? `[${label}](${url})` : url);
      anchor = undefined;
    },
  });
  parser.end(html);
  return [text, ...extra].filter(Boolean).join("\n");
}

export function insertedRange(before: string, after: string): { start: number; end: number } {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = after.length;
  for (let previousEnd = before.length; end > start && previousEnd > start; previousEnd--, end--) {
    if (before[previousEnd - 1] !== after[end - 1]) break;
  }
  return { start, end };
}

export function clipboardText(clipboard: { text?: string; html?: string }): string {
  let plain = clipboard.text ?? "";
  if (plain || !clipboard.html || clipboard.html.length > maxClipboardHtmlLength) return plain;

  const parser = new Parser({
    ontext: (value) => {
      plain += value;
    },
    onclosetag: (name) => {
      if (name === "p" || name === "div" || name === "br" || name === "li") plain += "\n";
    },
  });
  parser.end(clipboard.html);
  return plain.trimEnd();
}

export function restoreRichPaste(
  text: string,
  range: { start: number; end: number },
  clipboard: { text?: string; html?: string },
): string {
  const { html } = clipboard;
  if (!html || html.length > maxClipboardHtmlLength) return text;
  const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
  const plain = clipboardText(clipboard);
  const pasted = normalize(plain);
  if (!pasted) return text;
  const insertion = text.slice(range.start, range.end);
  const position = text.lastIndexOf(plain.trim(), range.start);
  // The native field drops rich formatting. Recover hrefs only from the matching clipboard item.
  if (pasted !== normalize(insertion) && (position < 0 || position + plain.trim().length < range.end)) return text;
  return appendRichClipboardLinks(text, html);
}

export function extractLinks(text: string): SharedLink[] {
  const links = new Map<string, SharedLink>();
  const draft = text.slice(0, 100_000);
  const tokens = draft.matchAll(/\bhttps?:\/\/[^\s<>"'`“”‘’]+/gi);
  for (const match of tokens) {
    if (match[0].length > 4096) continue;
    const autolink = draft[match.index - 1] === "<" && draft[match.index + match[0].length] === ">";
    const url = parseWebUrl(autolink ? match[0] : trimLink(match[0]));
    if (!url) continue;
    const resource = resourceFor(url);
    const markdownLabel = draft
      .slice(Math.max(0, match.index - 85), match.index)
      .match(/\[([^\]\n]{1,72})\]\(\s*<?$/)?.[1];
    if (!links.has(url.href) || markdownLabel) {
      links.set(url.href, {
        url: url.href,
        provider: resource?.provider ?? "Other",
        label: markdownLabel?.trim() || resource?.kind || url.hostname,
      });
    }
    if (links.size > MAX_LINKS) break;
  }
  return [...links.values()];
}

async function readHtml(response: Response): Promise<string> {
  if (!response.body || !response.headers.get("content-type")?.includes("text/html")) {
    await response.body?.cancel();
    return "";
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let html = "";
  let bytes = 0;
  try {
    while (bytes < maxResponseBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      const part = value.subarray(0, maxResponseBytes - bytes);
      html += decoder.decode(part, { stream: true });
      bytes += part.length;
    }
    return html + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function getMeta(head: string, property: string): string | undefined {
  for (const tag of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = new Map(
      Array.from(tag[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g), (match) => [
        match[1].toLowerCase(),
        match[2] ?? match[3],
      ]),
    );
    if (attrs.get("property") === property) return attrs.get("content");
  }
}

function decodeAttribute(value: string): string {
  return value.replace(/&(?:amp|#(\d{1,7})|#x([a-f\d]{1,6}));/gi, (entity, decimal, hexadecimal) => {
    if (!decimal && !hexadecimal) return "&";
    const code = decimal ? Number(decimal) : Number.parseInt(hexadecimal, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

async function waitForGoogleRequest(hostname: string, signal: AbortSignal): Promise<void> {
  for (;;) {
    signal.throwIfAborted();
    const now = Date.now();
    const availableAt = googleRequestSlots.get(hostname) ?? now;
    if (availableAt <= now) {
      googleRequestSlots.set(hostname, now + 1000);
      return;
    }
    await wait(availableAt - now, undefined, { signal });
  }
}

function googleRequestUrl(link: URL): URL | null {
  const url = new URL(link.pathname, link.origin);
  const keys = link.searchParams.getAll("resourcekey");
  // A Google resource key can be required for a signed-out visitor.
  if (keys.length > 1 || (keys.length === 1 && !/^[\w-]{1,512}$/.test(keys[0]))) return null;
  if (keys.length === 1) url.searchParams.set("resourcekey", keys[0]);
  return url;
}

function googleSignIn(url: URL): boolean {
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  const { hostname, pathname } = url;
  return (
    hostname === "accounts.google.com" &&
    /^\/(?:v\d\/signin|signin|ServiceLogin|AccountChooser)(?:\/|$)/i.test(pathname)
  );
}

function signInResult(link: SharedLink): CheckResult {
  return { link, status: "access", reason: "sign-in", detail: "This link opens a Google sign-in page." };
}

function classifyGoogleResponse(link: SharedLink, resource: Resource, response: Response, html: string): CheckResult {
  const head = html.split(/<\/head\s*>/i, 1)[0];
  const title = head.match(/<title\b[^>]*>\s*([^<]+)<\/title>/i)?.[1].trim() ?? "";
  const metaTitle = getMeta(head, "og:title")?.trim();
  const metaUrl = URL.parse(decodeAttribute(getMeta(head, "og:url") ?? ""));
  const metaResource = metaUrl && resourceFor(metaUrl);
  const matchesPage =
    metaResource?.provider === "Google" && metaResource.id === resource.id && metaResource.kind === resource.kind;

  if (/^Sign in(?:\s*[-–]\s*Google Accounts)?$/i.test(title)) return signInResult(link);

  const explicitGate =
    /^(?:You need (?:access|permission)|Access Denied)$/i.test(title) ||
    (response.status === 403 &&
      /<(?:h1|h2|div|span|p)\b[^>]*>\s*(?:You need (?:access|permission)|Request access)\s*</i.test(html));
  if (explicitGate) return { link, status: "access", detail: "Viewers need permission to open this link." };

  if (response.ok) {
    const googleDocument =
      resource.kind !== "Drive folder" &&
      matchesPage &&
      Boolean(metaTitle) &&
      /(?:Google Docs|Google Sheets|Google Slides|Google Drive)$/.test(title);
    const driveFolder =
      resource.kind === "Drive folder" &&
      /\S\s*[-–]\s*Google Drive$/.test(title) &&
      /role=["']main["']/i.test(html) &&
      /window\[['"]_DRIVE/i.test(head);
    if (googleDocument || driveFolder) {
      return { link, status: "open", detail: "This link opened without signing in." };
    }
  }
  if (response.status === 404 || response.status === 410) {
    return {
      link,
      status: "unknown",
      detail: "Google couldn’t find this page. The link may be private, moved, or deleted.",
    };
  }
  if (response.status === 429) {
    return {
      link,
      status: "unknown",
      detail: "Google is temporarily limiting checks. Try again in a moment.",
    };
  }
  return { link, status: "unknown", detail: "Couldn’t confirm whether this link opens without signing in." };
}

type LinkCheck =
  | { result: CheckResult }
  | { provider: "Google"; url: URL; resource: Resource }
  | { provider: "Figma"; id: string; token: string }
  | { provider: "Notion"; id: string; token: string };

export function planLinkCheck(link: SharedLink, credentials?: ProviderCredentials): LinkCheck {
  const skip = (detail: string, setup?: CheckResult["setup"]): LinkCheck => ({
    result: { link, status: "unknown", detail, setup },
  });
  const url = URL.parse(link.url);
  if (!url) return skip("This link could not be read.");
  const resource = resourceFor(url);
  if (!resource) return skip("This site isn’t supported. Open the original link to check it.");
  switch (resource.provider) {
    case "Google":
      if (resource.kind === "Legacy Drive link") {
        return skip("Open this older link in Drive and copy the current link from Share.");
      }
      if (!googleRequestUrl(url)) {
        return skip("The Google sharing key couldn’t be read. Copy a fresh link from Share.");
      }
      return { provider: "Google", url, resource };
    case "Notion": {
      const id = notionTarget(url)?.pageId;
      if (!id) return skip("Copy the link from the page’s Share menu in Notion, then try again.");
      const token = credentials?.notionToken?.trim();
      if (!token) return skip("Connect Notion to see if this page is published on the web.", "Notion");
      return { provider: "Notion", id, token };
    }
    case "Figma": {
      if (["Figma prototype", "Figma Community", "Figma Make"].includes(resource.kind)) {
        return skip("This kind of Figma link isn’t supported. Check the Share menu in Figma.");
      }
      const token = credentials?.figmaToken?.trim();
      if (!token) return skip("Connect Figma to see if this file link is public.", "Figma");
      return { provider: "Figma", id: resource.id, token };
    }
  }
}

export async function checkLink(
  link: SharedLink,
  signal?: AbortSignal,
  credentials?: ProviderCredentials,
): Promise<CheckResult> {
  const check = planLinkCheck(link, credentials);
  if ("result" in check) return check.result;
  const timeout = AbortSignal.timeout(12_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    switch (check.provider) {
      case "Notion":
        return { link, ...(await checkNotionPage(check.id, check.token, requestSignal)) };
      case "Figma":
        return { link, ...(await checkFigmaFile(check.id, check.token, requestSignal)) };
    }
    let { url } = check;
    const { resource } = check;
    for (let redirects = 0; redirects <= 4; redirects++) {
      const requestUrl = googleRequestUrl(url);
      if (!requestUrl) {
        return {
          link,
          status: "unknown",
          detail: "The Google sharing key couldn’t be read. Copy a fresh link from Share.",
        };
      }
      await waitForGoogleRequest(url.hostname, requestSignal);
      const response: Response = await fetch(requestUrl, {
        headers: { Accept: "text/html", "Accept-Language": "en-US,en;q=0.9" },
        credentials: "omit",
        redirect: "manual",
        signal: requestSignal,
      });
      if (response.status < 300 || response.status >= 400 || response.status === 304) {
        return classifyGoogleResponse(link, resourceFor(url) ?? resource, response, await readHtml(response));
      }

      const location: string | null = response.headers.get("location");
      await response.body?.cancel();
      const nextUrl: URL | null = location ? URL.parse(location, url) : null;
      if (!nextUrl) break;
      if (googleSignIn(nextUrl)) return signInResult(link);
      const next = resourceFor(nextUrl);
      if (!next || next.provider !== "Google" || next.kind !== resource.kind || next.id !== resource.id) break;
      url = nextUrl;
    }
    return { link, status: "unknown", detail: "This link led to another page we couldn’t check." };
  } catch {
    return {
      link,
      status: "unknown",
      detail: timeout.aborted
        ? "The provider didn’t respond in time."
        : signal?.aborted
          ? "The check was stopped."
          : "The provider couldn’t be reached.",
    };
  }
}
