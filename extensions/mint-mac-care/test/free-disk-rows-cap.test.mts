// The selected bucket's pane, at today's size and far past it (review 12-03 C-F12, X-F4). Every page of the selected
// bucket was drawn into one markdown, and the page cache (64 pages) was smaller than a big bucket, so every half-second
// beat of a run drew every page again: 4.1 MB and 416 ms of 500 at 9,770 rows, 35.7 MB at 100,000. Each test calls
// what the command draws (`rowsMarkdown`, `marksOf`, `paneHead`), the way `mint-scan.tsx` draws a render: Safe to
// clean's first page, then the selected Yours.
import assert from "node:assert/strict";
import test from "node:test";
import { sectionsOf, type Section } from "../src/free-disk-list.ts";
import * as panes from "../src/free-disk-panes.ts";
import { bucketsOf, type DiskScan } from "../src/mint-panes.ts";

const { ROWS_PER_PAGE, marksOf, paneHead, rowsMarkdown } = panes;
/** 300 rows: 10 pages (round 15, VM walk 6 F1; 100 pages, 3,000 rows, before it). */
const PAGES_MOST = 10;

type Item = DiskScan["sections"][number]["items"][number];
function sectionsAt(rows: number): Section[] {
  const item = (id: string, index: number, group: string, over: Partial<Item> = {}) =>
    ({
      id,
      label: `Screen Recording 2026-11-${String((index % 28) + 1).padStart(2, "0")} at 10.${index}.mov`,
      path: `/Users/y/Library/Application Support/Example App/Some/Deep/Folder/${id}/item-${index}.bin`,
      sizeBytes: 5_000_000_000 - index * 4_000,
      defaultSelected: false,
      tier: "needs-review",
      group,
      chip: "Videos",
      ...over,
    }) as Item;
  const scan: DiskScan = {
    sessionID: "X",
    sections: [
      {
        id: "s",
        title: "S",
        items: [
          ...Array.from({ length: 45 }, (_, i) => item(`S${i}`, i, "rebuildable", { tier: "recommended" })),
          ...Array.from({ length: rows }, (_, i) => item(`Y${i}`, i, "clutter")),
        ],
      },
    ],
  };
  return sectionsOf(
    bucketsOf(scan, undefined, true, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: bucket.key !== "optimizable",
      receipt: false,
    })),
    "all",
    new Map(),
  );
}

/** A page cache that counts the pages it did not hold: each one is drawn again. */
class CountingCache extends Map<string, string> {
  drawn = 0;
  get(key: string): string | undefined {
    const value = super.get(key);
    if (value === undefined) this.drawn++;
    return value;
  }
}

/** One render of the pane: Safe to clean's first page, then every page of the selected Yours, with the run's banner. */
function render(sections: Section[], cache: Map<string, string>, share: number): string {
  const safe = sections.find((section) => section.key === "safeToClean")!;
  const yours = sections.find((section) => section.key === "yours")!;
  const banner = { text: `Deleting · ${Math.floor(share * 100)}%`, share, tone: "run" as const };
  rowsMarkdown(safe, marksOf(safe, new Set()), "dark", cache, { head: paneHead(safe, banner), pages: 1 }, "Safe");
  return rowsMarkdown(yours, marksOf(yours, new Set()), "dark", cache, { head: paneHead(yours, banner) }, "Yours");
}

const imagesIn = (markdown: string) => (markdown.match(/!\[/g) ?? []).length;

for (const rows of [987, 9_770, 100_000]) {
  test(`a bucket of ${rows.toLocaleString("en-US")} rows: a beat with unchanged rows draws at most 2 pages, and the markdown is bounded`, () => {
    const sections = sectionsAt(rows);
    const cache = new CountingCache();
    const first = render(sections, cache, 0.1);
    cache.drawn = 0;
    // The next beat: the same rows, the bar a little further.
    const again = render(sections, cache, 0.12);
    assert.ok(cache.drawn <= 2, `drew ${cache.drawn} pages again`);
    // A beat that changes nothing the pane shows draws nothing and gives the same pane (round 15, VM walk 6 F1).
    cache.drawn = 0;
    assert.equal(render(sections, cache, 0.12), again);
    assert.equal(cache.drawn, 0, `drew ${cache.drawn} pages for an unchanged pane`);
    const pages = Math.min(Math.ceil(rows / ROWS_PER_PAGE), PAGES_MOST);
    assert.equal(imagesIn(again), pages);
    assert.equal(imagesIn(first), pages);
    // Bounded by the cap, not by the bucket: under 40 KB a page here (about 12 KB each without icons).
    assert.ok(again.length < PAGES_MOST * 40_000, `${again.length} bytes`);
  });
}

test("past the cap, one last line says how many more there are and where to see them all; under it, none", () => {
  const drawn = (rows: number) => render(sectionsAt(rows), new Map(), 0.5);
  assert.equal(panes.ROWS_DRAWN_MOST, PAGES_MOST * ROWS_PER_PAGE);
  const small = drawn(290);
  assert.doesNotMatch(small, /more items/);
  const big = drawn(9_770);
  assert.match(big, /\n\n9,470 more items\. Press ⌘T to see them all\.$/);
  const huge = drawn(100_000);
  assert.match(huge, /\n\n99,700 more items\. Press ⌘T to see them all\.$/);
  // At ten times 9,770 rows the pane is the same size, give or take the rows' own words.
  assert.ok(Math.abs(huge.length - big.length) < big.length * 0.02, `${huge.length} vs ${big.length}`);
  // A bucket not selected draws its first page only, and no line.
  const yours = sectionsAt(100_000).find((section) => section.key === "yours")!;
  const firstPage = rowsMarkdown(yours, marksOf(yours, new Set()), "dark", new Map(), { pages: 1 }, "Yours");
  assert.equal(imagesIn(firstPage), 1);
  assert.doesNotMatch(firstPage, /more items/);
});
