import type { Bookmark, Collection } from "../types";

export function webUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length > 4096) return;
  const value = raw.trim();
  if (!/^https?:\/\/[^/\\?#\s]/i.test(value) || /[\s\\<>"\p{Cc}]/u.test(value) || /%(?![\da-f]{2})/i.test(value))
    return;
  try {
    const url = new URL(value);
    if (!url.username && !url.password && url.href.length <= 4096) return url.href;
  } catch {
    /* Invalid hostname or port. */
  }
}

export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function parseBookmark(value: unknown): Bookmark | undefined {
  if (!record(value)) return;
  const url = webUrl(value.url);
  if (
    !url ||
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.createdAt !== "string" ||
    !Number.isFinite(Date.parse(value.createdAt))
  )
    return;
  const group = value.collection;
  return {
    id: value.id,
    url,
    createdAt: value.createdAt,
    title: typeof value.title === "string" && value.title.trim() ? value.title : new URL(url).hostname,
    description: typeof value.description === "string" ? value.description : "",
    tags: Array.isArray(value.tags)
      ? [...new Set(value.tags.filter((tag): tag is string => typeof tag === "string" && !!tag.trim()))]
      : [],
    collection:
      record(group) && typeof group.id === "string" && typeof group.name === "string"
        ? { id: group.id, name: group.name }
        : null,
  };
}

export function parseCollection(value: unknown): Collection | undefined {
  if (
    !record(value) ||
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.name !== "string" ||
    typeof value.count !== "number" ||
    !Number.isSafeInteger(value.count) ||
    value.count < 0
  )
    return;
  return { id: value.id, name: value.name, count: value.count };
}

export function markdownLink(title: string, url: string) {
  const label = title.replace(/\s+/g, " ").replace(/[\\[\]<>]/g, "\\$&");
  return "[" + label + "](<" + url + ">)";
}

// Escape CommonMark punctuation before displaying user text inside the detail pane.
export function detailText(value: string) {
  return value.replace(/[^\p{L}\p{N}\s]/gu, (char) => (/^[!-~]$/.test(char) ? "\\" + char : char)).replace(/\s+/g, " ");
}
