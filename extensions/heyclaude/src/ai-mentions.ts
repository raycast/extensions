import {
  absoluteDataUrl,
  categoryLabel,
  resolveFeedUrl,
  type RaycastEntry,
} from "./feed";
import {
  fetchRegistrySearch,
  loadEntryDetail,
  type FetchLike,
  type RaycastTextCache,
} from "./runtime";

export const ENTRY_MENTION_URI_PREFIX = "heyclaude://entry/";
export const MENTION_SEARCH_LIMIT = 20;
export const MENTION_CONTENT_MAX_CHARS = 60_000;

const MENTION_DESCRIPTION_MAX_CHARS = 160;
const URI_SEGMENT_PATTERN = /^[a-z0-9][a-z0-9-]{0,119}$/;

export type EntryMentionItem = {
  title: string;
  uri: string;
  description?: string;
  icon?: string;
};

export type EntryMentionRef = {
  category: string;
  slug: string;
};

export function entryMentionUri(entry: EntryMentionRef) {
  return `${ENTRY_MENTION_URI_PREFIX}${entry.category}/${entry.slug}`;
}

export function parseEntryMentionUri(uri: string): EntryMentionRef | null {
  if (!uri.startsWith(ENTRY_MENTION_URI_PREFIX)) return null;
  const segments = uri.slice(ENTRY_MENTION_URI_PREFIX.length).split("/");
  if (segments.length !== 2) return null;
  const [category, slug] = segments;
  if (!URI_SEGMENT_PATTERN.test(category) || !URI_SEGMENT_PATTERN.test(slug)) {
    return null;
  }
  return { category, slug };
}

function truncate(value: string, maxChars: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars - 1).trimEnd()}…`;
}

export function entryMentionItem(
  entry: RaycastEntry,
  iconForCategory?: (category: string) => string | undefined,
): EntryMentionItem {
  const item: EntryMentionItem = {
    title: entry.title,
    uri: entryMentionUri(entry),
    description: truncate(
      `${categoryLabel(entry.category)} · ${entry.description}`,
      MENTION_DESCRIPTION_MAX_CHARS,
    ),
  };
  const icon = iconForCategory?.(entry.category);
  if (icon) item.icon = icon;
  return item;
}

/**
 * Items for the AI Chat composer's `@` menu. An empty query returns the
 * registry's default ranking, so the menu has something to show before typing.
 */
export async function searchEntryMentions(options: {
  query: string;
  fetchFn?: FetchLike;
  iconForCategory?: (category: string) => string | undefined;
}): Promise<EntryMentionItem[]> {
  const result = await fetchRegistrySearch({
    query: options.query ?? "",
    limit: MENTION_SEARCH_LIMIT,
    fetchFn: options.fetchFn,
  });
  return result.entries.map((entry) =>
    entryMentionItem(entry, options.iconForCategory),
  );
}

function mentionEntryStub(ref: EntryMentionRef, feedUrl: string): RaycastEntry {
  const webUrl = absoluteDataUrl(`/entry/${ref.category}/${ref.slug}`, feedUrl);
  return {
    category: ref.category,
    slug: ref.slug,
    title: ref.slug,
    description: "",
    tags: [],
    installable: false,
    hasInstallCommand: false,
    hasConfigSnippet: false,
    installCommand: "",
    configSnippet: "",
    copyText: "",
    detailMarkdown: "",
    detailUrl: `/data/raycast/${ref.category}/${ref.slug}.json`,
    webUrl,
    canonicalUrl: webUrl,
    repoUrl: "",
    documentationUrl: "",
    downloadTrust: null,
    verificationStatus: "",
  };
}

/**
 * Reads a mentioned entry as Markdown: the entry's detail summary (trust,
 * safety and privacy notes, install) followed by its full usable asset.
 */
export async function readEntryMention(options: {
  uri: string;
  cache: RaycastTextCache;
  feedUrl?: string;
  fetchFn?: FetchLike;
}): Promise<string> {
  const ref = parseEntryMentionUri(options.uri);
  if (!ref) throw new Error(`Not a HeyClaude entry: ${options.uri}`);

  const feedUrl = resolveFeedUrl(options.feedUrl);
  const entry = mentionEntryStub(ref, feedUrl);
  const detail = await loadEntryDetail({
    entry,
    cache: options.cache,
    feedUrl,
    fetchFn: options.fetchFn,
  });

  const sections = [
    detail.detailMarkdown.trim() || `# ${ref.slug}`,
    `Source: ${entry.webUrl}`,
  ];
  const asset = detail.copyText?.trim();
  if (asset) sections.push(`## Full asset\n\n${asset}`);

  const content = sections.join("\n\n");
  if (content.length <= MENTION_CONTENT_MAX_CHARS) return content;
  return `${content.slice(0, MENTION_CONTENT_MAX_CHARS).trimEnd()}\n\n[Truncated. The full entry is at ${entry.webUrl}]`;
}
