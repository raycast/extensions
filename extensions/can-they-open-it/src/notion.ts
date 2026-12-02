import type { CheckResult } from "./links.ts";

const appHosts = new Set(["notion.so", "www.notion.so", "app.notion.com", "notion.com", "www.notion.com"]);
const siteHost = /^[a-z\d-]+\.notion\.site$/i;
const pageIdPattern = /(?:^|[-/])([a-f\d]{32}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\/?$/i;
const sitePath = /^\/(?:[\w%.~-]+(?:\/[\w%.~-]+)*\/?)?$/;
const notionVersion = "2026-12-01";

function normalizedId(value: string): string {
  return value.replaceAll("-", "").toLowerCase();
}

export function notionTarget(url: URL): { pageId?: string } | undefined {
  if (url.protocol !== "https:" || url.port || url.username || url.password || !sitePath.test(url.pathname)) return;
  const id = url.pathname.match(pageIdPattern)?.[1];
  if (siteHost.test(url.hostname) && !/^\/(?:api|_assets|login|signup|logout)(?:\/|$)/i.test(url.pathname)) {
    return { pageId: id && normalizedId(id) };
  }
  if (appHosts.has(url.hostname) && id) return { pageId: normalizedId(id) };
}

export async function checkNotionPage(
  id: string,
  token: string,
  signal: AbortSignal,
): Promise<Omit<CheckResult, "link">> {
  const pageId = id.replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5");
  const response = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
    headers: { Authorization: `Bearer ${token}`, "Notion-Version": notionVersion, Accept: "application/json" },
    credentials: "omit",
    redirect: "error",
    signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    if (response.status === 401) {
      return {
        status: "unknown",
        detail: "Notion rejected the token. Check it in extension settings.",
        setup: "Notion",
      };
    }
    if (response.status === 403 || response.status === 404) {
      return {
        status: "unknown",
        detail: "The Notion connection can’t read this page. Give it access in Notion and try again.",
      };
    }
    return {
      status: "unknown",
      detail:
        response.status === 429
          ? "Notion asked us to slow down. Try again in a moment."
          : "Notion couldn’t check this link.",
    };
  }
  const page = (await response.json()) as {
    object?: unknown;
    id?: unknown;
    in_trash?: unknown;
    archived?: unknown;
    public_url?: unknown;
  } | null;
  if (
    page?.object !== "page" ||
    typeof page.id !== "string" ||
    normalizedId(page.id) !== id ||
    page.in_trash === true ||
    page.archived === true
  ) {
    return { status: "unknown", detail: "Notion couldn’t confirm this page is still available." };
  }
  const publishedUrl = typeof page.public_url === "string" ? URL.parse(page.public_url) : null;
  if (publishedUrl?.protocol === "https:" && !publishedUrl.username && !publishedUrl.password && !publishedUrl.port) {
    return {
      status: "open",
      source: "sharing",
      publicUrl: publishedUrl.href,
      detail: "Notion says this page is published. Use the public link when you share it.",
    };
  }
  return {
    status: "unknown",
    detail: "Notion didn’t show a public web address for this page. Open Share in Notion to see who can use the link.",
  };
}
