/**
 * Open tabs as mentions in the AI Chat composer ("@" menu). The mention search
 * (src/tools/mention-tabs.ts) offers pointers, the resource provider (src/read-resource.ts) turns
 * one into Markdown. Pure: no imports, so it can be run on its own.
 */

export type MentionTab = {
  id: string;
  profile: string;
  url: string;
  title: string;
  customTitle?: string | null;
  active?: boolean;
  /** "loaded", "idle", "asleep", … */
  page?: string;
  lastActiveAt?: number;
};

const PREFIX = "ardia://tab/";

export function tabUri(id: string): string {
  return `${PREFIX}${encodeURIComponent(id)}`;
}

export function parseTabUri(uri: string): string | undefined {
  if (!uri.startsWith(PREFIX)) return undefined;
  let id: string;
  try {
    id = decodeURIComponent(uri.slice(PREFIX.length));
  } catch {
    return undefined;
  }
  return /^[A-Za-z0-9._-]{1,80}$/.test(id) ? id : undefined;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** A sleeping tab has to be woken before its page can be read. */
export function isAwake(tab: Pick<MentionTab, "page">): boolean {
  return tab.page === undefined || tab.page === "loaded" || tab.page === "idle";
}

/**
 * Tabs whose title or URL contains every word of the query. The tab in front comes first, then
 * tabs that are awake, then the most recently used.
 */
export function searchTabs(tabs: MentionTab[], query: string, limit = 20): MentionTab[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const rank = (t: MentionTab) => (t.active ? 0 : isAwake(t) ? 1 : 2);
  return tabs
    .filter((t) => {
      const text = `${t.customTitle ?? ""} ${t.title ?? ""} ${t.url ?? ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => rank(a) - rank(b) || (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0))
    .slice(0, limit);
}

export function tabTitle(tab: MentionTab): string {
  return tab.customTitle?.trim() || tab.title?.trim() || hostOf(tab.url) || "Untitled tab";
}

export function tabDescription(tab: MentionTab, profileName?: string): string {
  return [hostOf(tab.url), profileName, isAwake(tab) ? undefined : "asleep"].filter(Boolean).join(" · ");
}

/** A tab as Markdown: what it is, then the text of its page, or why there is none. */
export function tabMarkdown(
  tab: MentionTab,
  options: { profileName?: string; text?: string; unreadable?: string },
): string {
  const head = [
    `# ${tabTitle(tab)}`,
    [`- **URL:** ${tab.url}`, options.profileName ? `- **Profile:** ${options.profileName}` : ""]
      .filter(Boolean)
      .join("\n"),
  ];
  if (options.unreadable) return [...head, `*${options.unreadable}*`].join("\n\n");

  const text = options.text?.trim();
  if (!text) return [...head, "*The page has no readable text.*"].join("\n\n");
  return [...head, "## Page text", text].join("\n\n");
}
