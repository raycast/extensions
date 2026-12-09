// Kombine task search rules (hub docs/behavior-rules.md, "Task search — matching").

export interface Searchable {
  title: string;
  description?: string | null;
  tags?: string[] | null;
}

const LEFTOVERS: Record<string, string> = { ł: "l", đ: "d", ø: "o" };

/** Case- and accent-insensitive fold: NFD, drop combining marks, then map letters NFD leaves whole. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[łđø]/g, (c) => LEFTOVERS[c]);
}

/** Every whitespace-separated word must match some field, any order. `#word` matches tag names only. */
export function matchesQuery(task: Searchable, query: string): boolean {
  const tags = (task.tags ?? []).map(fold);
  const fields = [fold(task.title), fold(task.description ?? ""), ...tags];
  return query
    .split(/\s+/)
    .filter(Boolean)
    .every((word) =>
      word.startsWith("#")
        ? tags.some((t) => t.includes(fold(word.slice(1))))
        : fields.some((f) => f.includes(fold(word))),
    );
}
