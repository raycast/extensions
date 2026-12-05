import { BrowserExtension, Clipboard, environment } from "@raycast/api";
import { LinkMetadata } from "./api";

// Mirrors the limits of FetchMetadata in api/internal/link/service.go.
const TITLE_MAX = 255;
const TITLE_MIN = 3;
const DESCRIPTION_MAX = 512;

// Reads the same tags as the API's metadata fetcher, in the same order, from
// the page as the browser has it. This also works for pages the API can't
// fetch, such as ones behind a login.
export async function getTabMetadata(
  tab: BrowserExtension.Tab,
): Promise<LinkMetadata> {
  const [ogTitle, ogDescription, description] = await Promise.all([
    readMetaContent(tab.id, 'meta[property="og:title"]'),
    readMetaContent(tab.id, 'meta[property="og:description"]'),
    readMetaContent(tab.id, 'meta[name="description" i]'),
  ]);

  const title = clean(firstNonEmpty(ogTitle, tab.title ?? ""), TITLE_MAX);
  return {
    title: [...title].length < TITLE_MIN ? "" : title,
    description: clean(
      firstNonEmpty(ogDescription, description),
      DESCRIPTION_MAX,
    ),
  };
}

async function readMetaContent(tabId: number, cssSelector: string) {
  try {
    const html = await BrowserExtension.getContent({
      format: "html",
      cssSelector,
      tabId,
    });
    const match = html.match(/\scontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    return decodeEntities(match?.[1] ?? match?.[2] ?? "");
  } catch {
    return "";
  }
}

function decodeEntities(value: string) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function firstNonEmpty(...values: string[]) {
  return values.find((value) => value.trim() !== "") ?? "";
}

// Same as clean() in the API: control characters become spaces, whitespace
// collapses, and the text is cut to max characters (not UTF-16 code units).
function clean(value: string, max: number) {
  // eslint-disable-next-line no-control-regex
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ");
  const collapsed = text.split(/\s+/).filter(Boolean).join(" ");
  const chars = [...collapsed];
  return chars.length > max ? chars.slice(0, max).join("").trim() : collapsed;
}

export function isHttpUrl(value: string) {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export async function getActiveTab() {
  if (!environment.canAccess(BrowserExtension)) return undefined;
  try {
    const tabs = await BrowserExtension.getTabs();
    return tabs.find((tab) => tab.active);
  } catch {
    return undefined;
  }
}

export async function getClipboardUrl() {
  const text = (await Clipboard.readText())?.trim();
  return text && isHttpUrl(text) ? text : undefined;
}
