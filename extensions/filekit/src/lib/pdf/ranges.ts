/**
 * Page lists as people type them: "1-3, 5, 8-" (8 to the end), "-4" (1 to 4), "last", "5-3" (backwards).
 * Pages are 1-based here and in the UI; the engine converts to 0-based indexes.
 */
export type PageListResult = { ok: true; pages: number[] } | { ok: false; reason: string };

function pageNumber(token: string, count: number): number | undefined {
  const t = token.trim().toLowerCase();
  if (t === "last" || t === "end") return count;
  if (!/^\d+$/.test(t)) return undefined;
  return Number(t);
}

export function parsePageList(spec: string, count: number): PageListResult {
  const parts = spec
    .split(/[,;\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { ok: false, reason: "Enter pages, such as 1-3, 5" };
  const pages: number[] = [];
  for (const part of parts) {
    const dash = part.indexOf("-");
    if (dash < 0) {
      const n = pageNumber(part, count);
      if (n === undefined) return { ok: false, reason: `“${part}” isn't a page number` };
      if (n < 1 || n > count) return { ok: false, reason: `Page ${n} doesn't exist (the document has ${count})` };
      pages.push(n);
      continue;
    }
    const from = dash === 0 ? 1 : pageNumber(part.slice(0, dash), count);
    const to = dash === part.length - 1 ? count : pageNumber(part.slice(dash + 1), count);
    if (from === undefined || to === undefined) return { ok: false, reason: `“${part}” isn't a page range` };
    for (const n of [from, to]) {
      if (n < 1 || n > count) return { ok: false, reason: `Page ${n} doesn't exist (the document has ${count})` };
    }
    const step = from <= to ? 1 : -1;
    for (let n = from; n !== to + step; n += step) pages.push(n);
  }
  return { ok: true, pages };
}

/** Unique pages in document order, for "extract", "delete" and "rotate". */
export function uniqueSorted(pages: number[]): number[] {
  return [...new Set(pages)].sort((a, b) => a - b);
}

/** Every page not in `remove`, in order. */
export function remainingPages(remove: number[], count: number): number[] {
  const drop = new Set(remove);
  return Array.from({ length: count }, (_, i) => i + 1).filter((n) => !drop.has(n));
}

/**
 * A new page order. Pages that aren't mentioned keep their order after the listed ones, so "3, 1"
 * on a 4-page document gives 3, 1, 2, 4. Every page must appear exactly once in the result.
 */
export function reorderPages(order: number[], count: number): PageListResult {
  const seen = new Set<number>();
  for (const n of order) {
    if (seen.has(n)) return { ok: false, reason: `Page ${n} is listed twice` };
    seen.add(n);
  }
  return { ok: true, pages: [...order, ...Array.from({ length: count }, (_, i) => i + 1).filter((n) => !seen.has(n))] };
}

/** Groups for splitting: every N pages, or one file per comma-separated range ("1-3, 4-6, 7-"). */
export function splitEvery(n: number, count: number): number[][] {
  const size = Math.max(1, Math.floor(n));
  const groups: number[][] = [];
  for (let start = 1; start <= count; start += size) {
    groups.push(Array.from({ length: Math.min(size, count - start + 1) }, (_, i) => start + i));
  }
  return groups;
}

export function splitByRanges(spec: string, count: number): { ok: true; groups: number[][] } | PageListFailure {
  const parts = spec
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return { ok: false, reason: "Enter ranges, such as 1-3, 4-6, 7-" };
  const groups: number[][] = [];
  for (const part of parts) {
    const r = parsePageList(part, count);
    if (!r.ok) return r;
    groups.push(r.pages);
  }
  return { ok: true, groups };
}

type PageListFailure = { ok: false; reason: string };

/** "1–3, 5, 8–10" for summaries and output names. */
export function formatPages(pages: number[]): string {
  const parts: string[] = [];
  let i = 0;
  while (i < pages.length) {
    let j = i;
    while (j + 1 < pages.length && pages[j + 1] === pages[j] + 1) j += 1;
    parts.push(j > i ? `${pages[i]}–${pages[j]}` : `${pages[i]}`);
    i = j + 1;
  }
  return parts.join(", ");
}

/** Output name for a set of pages: "Report (pages 1–3).pdf", "Report (page 5).pdf". */
export function pagesLabel(pages: number[]): string {
  return pages.length === 1 ? `page ${pages[0]}` : `pages ${formatPages(pages)}`;
}
