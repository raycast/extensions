export interface WikiShopInfo {
  marketCost?: number;
  creditCost?: number;
  standingCost?: number;
  bundleName?: string;
  bundleCost?: number;
}

interface WikiParseResponse {
  parse?: {
    title?: string;
    wikitext?: { "*": string };
  };
  error?: { code?: string; info?: string };
}

interface WikiPageImagesResponse {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: Record<
      string,
      {
        title?: string;
        thumbnail?: { source?: string };
        missing?: string | boolean;
      }
    >;
  };
}

const WIKI_API = "https://wiki.warframe.com/api.php";
const WIKI_PAGEIMAGE_BATCH = 40;

function wikiPageTitle(itemName: string): string {
  return itemName.trim().replace(/ /g, "_");
}

function normalizeWikiLookupKey(value: string): string {
  return value.trim().replace(/_/g, " ").replace(/\s+/g, " ").toLowerCase();
}

function chunkTitles<T>(values: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < values.length; i += size) {
    chunks.push(values.slice(i, i + size));
  }
  return chunks;
}

function firstNumber(match: RegExpMatchArray | null): number | undefined {
  if (!match?.[1]) {
    return undefined;
  }
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Parse in-game shop costs from Warframe Wiki wikitext.
 * Cosmetics often omit marketCost in warframestat.us but document prices on the wiki.
 */
export function parseWikiShopInfo(wikitext: string): WikiShopInfo {
  const info: WikiShopInfo = {};

  const marketFromLink = wikitext.match(/\[\[\s*Market\s*\]\][^\n{]*\{\{\s*pc\s*\|\s*(\d+)\s*\}\}/i);
  const marketFromAcq = wikitext.match(
    /==\s*Acquisition\s*==[\s\S]*?(?:Market|In-Game Market)[\s\S]*?\{\{\s*pc\s*\|\s*(\d+)\s*\}\}/i,
  );
  const marketBare = wikitext.match(
    /(?:Available in the\s+)?(?:In-Game\s+)?Market[^\n{]*\{\{\s*pc\s*\|\s*(\d+)\s*\}\}/i,
  );

  info.marketCost = firstNumber(marketFromLink) ?? firstNumber(marketFromAcq) ?? firstNumber(marketBare);

  const creditMatch = wikitext.match(/\{\{\s*cc\s*\|\s*(\d+)\s*\}\}/i);
  info.creditCost = firstNumber(creditMatch);

  const standingMatch = wikitext.match(/\{\{\s*sc\s*\|\s*(\d+)\s*\}\}/i);
  info.standingCost = firstNumber(standingMatch);

  const bundleMatch = wikitext.match(
    /\[\[\s*([^\]|]+?Collection[^\]|]*)\s*(?:\|[^\]]*)?\]\][^\n{]*\{\{\s*pc\s*\|\s*(\d+)\s*\}\}/i,
  );
  if (bundleMatch) {
    info.bundleName = bundleMatch[1].trim();
    const bundleCost = Number(bundleMatch[2]);
    info.bundleCost = Number.isFinite(bundleCost) ? bundleCost : undefined;
  }

  return info;
}

export async function fetchWikiShopInfo(itemName: string): Promise<WikiShopInfo | null> {
  const title = wikiPageTitle(itemName);
  const url = `${WIKI_API}?action=parse&page=${encodeURIComponent(title)}` + `&prop=wikitext&format=json&redirects=1`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json()) as WikiParseResponse;
  if (payload.error || !payload.parse?.wikitext?.["*"]) {
    return null;
  }

  const info = parseWikiShopInfo(payload.parse.wikitext["*"]);
  if (
    typeof info.marketCost !== "number" &&
    typeof info.creditCost !== "number" &&
    typeof info.standingCost !== "number" &&
    typeof info.bundleCost !== "number"
  ) {
    return null;
  }

  return info;
}

/**
 * Batch-fetch page thumbnails from the Warframe Wiki (MediaWiki pageimages).
 * Returns a lookup keyed by normalized title / slug variants for flexible matching.
 */
export async function fetchWikiPageThumbnails(titles: string[], thumbSize = 240): Promise<Record<string, string>> {
  const unique = [...new Set(titles.map((title) => title.trim()).filter((title) => title.length > 0))];
  if (unique.length === 0) {
    return {};
  }

  const byTitle = new Map<string, string>();
  const size = Math.max(32, Math.min(thumbSize, 500));

  for (const batch of chunkTitles(unique, WIKI_PAGEIMAGE_BATCH)) {
    const url =
      `${WIKI_API}?action=query&prop=pageimages&format=json&redirects=1` +
      `&pilicense=any&pithumbsize=${size}&titles=${batch.map(encodeURIComponent).join("|")}`;

    const response = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      continue;
    }

    const payload = (await response.json()) as WikiPageImagesResponse;
    const pages = payload.query?.pages;
    if (!pages) {
      continue;
    }

    const titleToUrl = new Map<string, string>();
    for (const page of Object.values(pages)) {
      const source = page.thumbnail?.source?.trim();
      if (!source || !page.title) {
        continue;
      }
      titleToUrl.set(page.title, source);
      byTitle.set(normalizeWikiLookupKey(page.title), source);
    }

    for (const redirect of payload.query?.redirects ?? []) {
      const targetUrl = titleToUrl.get(redirect.to);
      if (!targetUrl) {
        continue;
      }
      titleToUrl.set(redirect.from, targetUrl);
      byTitle.set(normalizeWikiLookupKey(redirect.from), targetUrl);
    }

    for (const normalized of payload.query?.normalized ?? []) {
      const targetUrl = titleToUrl.get(normalized.to) ?? byTitle.get(normalizeWikiLookupKey(normalized.to));
      if (!targetUrl) {
        continue;
      }
      byTitle.set(normalizeWikiLookupKey(normalized.from), targetUrl);
    }

    // Keep requested wikiSlug forms (underscored) resolvable too.
    for (const requested of batch) {
      const urlForRequested =
        byTitle.get(normalizeWikiLookupKey(requested)) ??
        titleToUrl.get(requested) ??
        titleToUrl.get(requested.replace(/_/g, " "));
      if (urlForRequested) {
        byTitle.set(normalizeWikiLookupKey(requested), urlForRequested);
      }
    }
  }

  return Object.fromEntries(byTitle);
}

/** Resolve a wiki thumbnail URL from a fetchWikiPageThumbnails lookup. */
export function wikiThumbnailFor(
  images: Record<string, string> | undefined,
  ...keys: Array<string | undefined | null>
): string | undefined {
  if (!images) {
    return undefined;
  }
  for (const key of keys) {
    if (!key) {
      continue;
    }
    const hit = images[normalizeWikiLookupKey(key)];
    if (hit) {
      return hit;
    }
  }
  return undefined;
}
