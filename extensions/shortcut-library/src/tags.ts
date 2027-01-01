function normalizeTag(value: string): string {
  return value.trim().toLowerCase();
}

export function findTag(tags: string[], value: string): string | undefined {
  const normalized = normalizeTag(value);
  if (!normalized) return undefined;
  return tags.find((tag) => normalizeTag(tag) === normalized);
}

export function toggleTag(tags: string[], value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return tags;
  const match = findTag(tags, trimmed);
  if (match) return tags.filter((tag) => tag !== match);
  return [...tags, trimmed];
}

export function addTag(tags: string[], value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed || findTag(tags, trimmed)) return tags;
  return [...tags, trimmed];
}

export function filterTags(tags: string[], query: string): string[] {
  const normalized = normalizeTag(query);
  const seen = new Set<string>();
  const unique = tags
    .filter((tag) => {
      const key = normalizeTag(tag);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.localeCompare(b));
  if (!normalized) return unique;
  return unique.filter((tag) => normalizeTag(tag).includes(normalized));
}
