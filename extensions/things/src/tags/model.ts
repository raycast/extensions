export type Tag = { id: string; name: string; parentId: string | null; count: number; order: number };
export type TagRow = Tag & { ancestors: string[]; childCount: number };
export type Filter = 'all' | 'used' | 'unused' | 'root' | 'leaf';
// "path" is internal (the Edit form's parent list); the list offers name, things and usage.
export type Sort = 'name' | 'path' | 'things' | 'usage';

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const splitTagNames = (tagNames: string) =>
  tagNames
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

// One tag list per item. An item seen in several collections (e.g. a to-do in a list and the Logbook) appears once.
export function itemTagLists(collections: { ids: string[]; tagNames: string[] }[]): string[][] {
  const byItem = new Map<string, string>();
  for (const c of collections) c.ids.forEach((id, i) => byItem.set(id, c.tagNames[i] ?? ''));
  return [...byItem.values()].map((tagNames) => [...new Set(splitTagNames(tagNames))]);
}

// Direct uses per tag name.
export function countUsage(items: string[][]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const names of items) for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return counts;
}

// Items carrying at least one of `names`, each counted once.
export const countItemsWithAny = (items: string[][], names: Set<string>) =>
  items.filter((tags) => tags.some((n) => names.has(n))).length;

// Per tag with children: items carrying any descendant tag, each once. An item can also carry the tag
// itself, so it may count both here and in the direct count.
export function countViaDescendants(tags: Tag[], items: string[][]): Map<string, number> {
  const counts = new Map<string, number>();
  const names = new Map(tags.map((t) => [t.id, t.name]));
  for (const t of tags) {
    const below = descendantIds(tags, t.id);
    if (below.size) counts.set(t.id, countItemsWithAny(items, new Set([...below].map((id) => names.get(id)!))));
  }
  return counts;
}

export function withAncestors(tags: Tag[]): TagRow[] {
  const byId = new Map(tags.map((t) => [t.id, t]));
  const childCounts = new Map<string, number>();
  for (const t of tags) if (t.parentId) childCounts.set(t.parentId, (childCounts.get(t.parentId) ?? 0) + 1);
  return tags.map((t) => {
    const ancestors: string[] = [];
    const seen = new Set([t.id]); // ponytail: guards against a cycle in bad data instead of looping forever
    for (let p = t.parentId ? byId.get(t.parentId) : undefined; p && !seen.has(p.id);) {
      seen.add(p.id);
      ancestors.unshift(p.name);
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
    return { ...t, ancestors, childCount: childCounts.get(t.id) ?? 0 };
  });
}

export function descendantIds(tags: Tag[], id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const t of tags) {
      if (t.parentId !== cur || t.id === id || out.has(t.id)) continue;
      out.add(t.id);
      stack.push(t.id);
    }
  }
  return out;
}

export const pathOf = (row: TagRow) => [...row.ancestors, row.name];

// A tag is used if it or any descendant tag is on an item. `via` comes from countViaDescendants.
// "root" means the top of the list being shown: top-level tags, or in a Show Child Tags list
// (`rootId`) that tag's direct children.
export function filterRows(
  rows: TagRow[],
  filter: Filter,
  via: Map<string, number>,
  rootId: string | null = null,
): TagRow[] {
  const used = (r: TagRow) => r.count > 0 || (via.get(r.id) ?? 0) > 0;
  if (filter === 'used') return rows.filter(used);
  if (filter === 'unused') return rows.filter((r) => !used(r));
  if (filter === 'root') return rows.filter((r) => r.parentId === rootId);
  if (filter === 'leaf') return rows.filter((r) => r.childCount === 0);
  return rows;
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

function comparePaths(a: string[], b: string[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const c = collator.compare(a[i], b[i]);
    if (c) return c;
  }
  return a.length - b.length; // parent before its children
}

export function sortRows(rows: TagRow[], sort: Sort, via = new Map<string, number>()): TagRow[] {
  const byPath = (a: TagRow, b: TagRow) => comparePaths(pathOf(a), pathOf(b));
  const byName = (a: TagRow, b: TagRow) => collator.compare(a.name, b.name) || byPath(a, b);
  const sorted = [...rows];
  if (sort === 'things') return sorted.sort((a, b) => a.order - b.order);
  if (sort === 'usage')
    return sorted.sort((a, b) => b.count + (via.get(b.id) ?? 0) - (a.count + (via.get(a.id) ?? 0)) || byName(a, b));
  if (sort === 'path') return sorted.sort(byPath);
  return sorted.sort(byName); // also catches a stale cached "path" from before Name existed
}
