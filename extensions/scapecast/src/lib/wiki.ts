import { Cache } from "@raycast/api";
import { cachedJson, HOUR } from "./http";

const WIKI_API = "https://oldschool.runescape.wiki/api.php";
const MAX_ARTICLE_LENGTH = 12_000;

const wikiCache = new Cache({ namespace: "wiki-search", capacity: 2 * 1024 * 1024 });

export type WikiPage = {
  title: string;
  url: string;
  snippet: string;
  intro: string;
  image?: { url: string; height: number };
};

type WikiArticle = { title: string; url: string; text: string; truncated: boolean };

type ApiPage = {
  title: string;
  index: number;
  fullurl: string;
  missing?: boolean;
  snippet?: string;
  extract?: string;
  thumbnail?: { source: string; height: number };
};

type ApiResponse = { error?: { info: string }; query?: { pages?: ApiPage[] } };

function checkResponse(raw: unknown): ApiResponse {
  const response = raw as ApiResponse;
  if (response.error) throw new Error(response.error.info);
  return response;
}

export function searchWiki(query: string): Promise<WikiPage[]> {
  const q = query.trim();
  if (!q) return Promise.resolve([]);

  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: q,
    gsrlimit: "20",
    gsrnamespace: "0",
    gsrprop: "snippet",
    prop: "pageimages|extracts|info",
    piprop: "thumbnail",
    pithumbsize: "320",
    pilimit: "20",
    exintro: "1",
    explaintext: "1",
    exchars: "500",
    exlimit: "20",
    inprop: "url",
  });

  return cachedJson(`search2:${q.toLowerCase()}`, `${WIKI_API}?${params}`, {
    ttl: 24 * HOUR,
    cache: wikiCache,
    transform: (raw) =>
      // The API returns the pages unordered, with their search ranking in `index`.
      [...(checkResponse(raw).query?.pages ?? [])]
        .sort((a, b) => a.index - b.index)
        .map((page) => ({
          title: page.title,
          url: page.fullurl,
          snippet: snippetToMarkdown(page.snippet ?? ""),
          intro: (page.extract ?? "").trim(),
          image: page.thumbnail && { url: page.thumbnail.source, height: page.thumbnail.height },
        })),
  });
}

export async function getWikiArticle(title: string): Promise<WikiArticle | undefined> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    redirects: "1",
    prop: "extracts|info",
    explaintext: "1",
    inprop: "url",
    titles: title.trim(),
  });

  const article = await cachedJson(`article:${title.trim().toLowerCase()}`, `${WIKI_API}?${params}`, {
    ttl: 24 * HOUR,
    cache: wikiCache,
    transform: (raw) => {
      const page = checkResponse(raw).query?.pages?.[0];
      if (!page?.extract || page.missing) return null;
      return {
        title: page.title,
        url: page.fullurl,
        text: page.extract.slice(0, MAX_ARTICLE_LENGTH),
        truncated: page.extract.length > MAX_ARTICLE_LENGTH,
      };
    },
  });
  return article ?? undefined;
}

export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]#|<>])/g, "\\$1");
}

// The API marks matches with <span class="searchmatch">; those become bold.
function snippetToMarkdown(html: string): string {
  return html
    .split(/(<span class="searchmatch">.*?<\/span>)/)
    .map((part) => {
      const match = part.match(/^<span class="searchmatch">(.*?)<\/span>$/);
      const text = escapeMarkdown(decodeEntities((match ? match[1] : part).replace(/<[^>]+>/g, "")));
      return match ? `**${text}**` : text;
    })
    .join("")
    .replace(/\*\*\s*\*\*/g, " ")
    .trim();
}

function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
