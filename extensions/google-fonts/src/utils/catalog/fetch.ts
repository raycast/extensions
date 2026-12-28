import type { Catalog, Family } from "../../types/catalog";
import { errorText } from "../format";
import { getLogger } from "../logger";
import { applyTags, normalizeDeveloperApi, normalizeMetadata, parseTagsCsv } from "./normalize";

const log = getLogger("Catalog");

const METADATA_URL = "https://fonts.google.com/metadata/fonts";
const TAGS_URL = "https://raw.githubusercontent.com/google/fonts/main/tags/all/families.csv";
const DEVELOPER_API_URL = "https://www.googleapis.com/webfonts/v1/webfonts";
const TIMEOUT_MS = 30_000;

async function getText(url: string, label: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new Error(`${label} is unreachable: ${errorText(error)}`);
  }
  if (!res.ok) throw new Error(`${label} returned HTTP ${res.status}`);
  return res.text();
}

async function fromDeveloperApi(apiKey: string): Promise<Family[]> {
  const url = new URL(DEVELOPER_API_URL);
  url.searchParams.set("key", apiKey);
  url.searchParams.set("sort", "popularity");
  url.searchParams.append("capability", "VF");
  url.searchParams.append("capability", "FAMILY_TAGS");
  // The key is in the URL, so it is scrubbed from anything that could reach a toast or the clipboard.
  const redact = (text: string) => text.split(apiKey).join("[API key]");
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new Error(redact(`Google Fonts Developer API is unreachable: ${errorText(error)}`));
  }
  const body: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const message =
      typeof body === "object" && body !== null && "error" in body
        ? String((body as { error?: { message?: unknown } }).error?.message ?? "")
        : "";
    throw new Error(redact(`Google Fonts Developer API returned HTTP ${res.status}${message ? `: ${message}` : ""}`));
  }
  return normalizeDeveloperApi(body);
}

/**
 * Fetch the live catalog. fonts.google.com's own metadata is primary: it is the only source with
 * designers and popularity. The official Developer API is the fallback, used only when an API key is set.
 *
 * Tags come from a second request. If only that one fails, the previous catalog's tags are kept rather
 * than wiping every tag filter.
 */
export async function fetchCatalog(options: { apiKey?: string; previous?: Catalog }): Promise<Catalog> {
  // A 200 with an HTML error page parses to zero rows; treat that as a failed request, not "no tags".
  const tagsRequest = getText(TAGS_URL, "The google/fonts tag list")
    .then(parseTagsCsv)
    .then((tags) => {
      if (tags.size === 0) log.warn("Tag list had no valid rows; keeping the previous tags");
      return tags.size > 0 ? tags : undefined;
    })
    .catch((error) => {
      log.warn("Tag list request failed; keeping the previous tags", error);
      return undefined;
    });

  const done = log.time("Catalog fetch");
  let families: Family[];
  try {
    families = normalizeMetadata(await getText(METADATA_URL, "fonts.google.com"));
  } catch (primaryError) {
    log.warn("fonts.google.com catalog failed", primaryError);
    if (!options.apiKey) throw primaryError;
    log.info("Falling back to the Developer API");
    try {
      return { source: "developer-api", fetchedAt: Date.now(), families: await fromDeveloperApi(options.apiKey) };
    } catch (fallbackError) {
      throw new Error(`${errorText(primaryError)}. Fallback failed too: ${errorText(fallbackError)}`);
    }
  }

  const tags = await tagsRequest;
  if (tags) {
    families = applyTags(families, tags);
  } else if (options.previous) {
    const previousTags = new Map(options.previous.families.map((f) => [f.family, f.tags]));
    families = applyTags(families, previousTags);
  }
  done({ families: families.length, tagged: families.filter((f) => Object.keys(f.tags).length > 0).length });
  return { source: "fonts.google.com", fetchedAt: Date.now(), families };
}
