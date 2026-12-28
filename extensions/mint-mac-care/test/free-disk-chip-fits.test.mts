import assert from "node:assert/strict";
import test from "node:test";
import { sectionsOf, type Section } from "../src/free-disk-list.ts";
import { leftRow } from "../src/free-disk-panes.ts";
import { bucketsOf, type DiskItem, type DiskScan } from "../src/mint-panes.ts";

// VM walk 12-03 V-C1: in Free Disk's left column, Safe to clean's chip read "20 of" instead of "20 of 20" (Store shot 1,
// sonoma and nasa), and "17 of 1…", "1,842 of …" in other snaps, selected or not. Raycast does not shorten a row's
// title: with the detail pane open the list column is 285 pt at the normal 750 pt window, and a row that is too wide
// pushes its last accessory past the column's edge.
//
// Geometry, read from the walk's accessibility text (`evidence/walk/S1-sonoma-b`, `W2-quit-*`, `W2-run-a`): the title
// starts at x 187; the first accessory 27 pt after the title; the chip 23 pt after the size; a row that fits ends its
// chip text at x 394, and the column cuts at about x 405. So a chip is whole when title + size + chip <= 157 pt, and
// its text still shows when that sum is <= 168 pt.
const WHOLE = 394 - 187 - 27 - 23;
const TEXT_SHOWS = WHOLE + 11;

// The bucket titles as Raycast drew them (13 pt), and the accessory font fitted to the same snaps (each estimate is
// within 2.5 pt of what Raycast drew, never under it by more than 1 pt).
const TITLE_WIDTH: Record<string, number> = { Optimizable: 75, "Safe to clean": 82, Yours: 36, Keep: 32 };
function textWidth(text: string): number {
  let width = 0;
  for (const word of text.split(/(\s+)/)) {
    if (word === "of") width += 14;
    else if (word === "stay") width += 26;
    else if (word === "GB" || word === "MB" || word === "KB" || word === "TB") width += 20;
    else if (word === "Look" || word === "Scan") width += 32;
    else {
      for (const char of word) {
        if (char === "1") width += 5.5;
        else if (/\d/.test(char)) width += 8;
        else if (char === "," || char === ".") width += 3.5;
        else if (/\s/.test(char)) width += 4;
        else if (char === "—") width += 14;
        else if (char === "−" || char === "%") width += 11;
        else if (char === "…") width += 12;
        else width += /[A-Z]/.test(char) ? 10 : 7.5;
      }
    }
  }
  return width;
}
const rowWidth = (title: string, size: string, chip: string | undefined) => {
  assert.ok(TITLE_WIDTH[title] !== undefined, `no measured width for the title "${title}"; measure it in Raycast`);
  return TITLE_WIDTH[title] + textWidth(size) + (chip ? textWidth(chip) : 0);
};

test("V-C1: the width estimate says what the VM showed: which chips were cut and which were whole", () => {
  // Cut: Store shot 1 and the walk.
  assert.ok(rowWidth("Safe to clean", "18.6 GB", "20 of 20") > TEXT_SHOWS);
  assert.ok(rowWidth("Safe to clean", "17.6 GB", "17 of 17") > TEXT_SHOWS);
  assert.ok(rowWidth("Optimizable", "3.9 GB", "1,842 of 1,842") > TEXT_SHOWS);
  // Whole.
  assert.ok(rowWidth("Yours", "7.4 GB", "0 of 175") <= WHOLE);
  assert.ok(rowWidth("Yours", "6.8 GB", "0 of 79") <= WHOLE);
  assert.ok(rowWidth("Keep", "2.1 GB", "2 stay") <= WHOLE);
  assert.ok(rowWidth("Optimizable", "—", "Scan") <= WHOLE);
  // The fitted widths against Raycast's own (pt).
  for (const [text, drawn] of [
    ["20 of 20", 54],
    ["0 of 175", 50],
    ["1,843 of 1,843", 89],
    ["0 of 1,841", 61],
    ["18.6 GB", 48],
    ["3.0 GB", 43],
    ["2 stay", 38],
  ] as const) {
    const estimate = textWidth(text);
    assert.ok(estimate >= drawn - 1 && estimate <= drawn + 2.5, `${text}: ${estimate} vs ${drawn}`);
  }
});

/** Free Disk's sections from a real Disk Scan (`bucketsOf`, `sectionsOf`), Safe to clean, Yours and Keep. */
function realSections(): Section[] {
  const item = (id: string, group: string, tier: string): DiskItem => ({
    id,
    label: id,
    path: `/tmp/mint-chip/${id}`,
    sizeBytes: 1_000_000_000,
    defaultSelected: tier === "recommended",
    tier,
    group,
    chip: "Caches",
  });
  const scan: DiskScan = {
    sessionID: "CHIP",
    sections: [
      {
        id: "s",
        title: "S",
        items: [
          item("S0", "rebuildable", "recommended"),
          item("Y0", "clutter", "needs-review"),
          item("K0", "retained", "needs-review"),
        ],
      },
    ] as DiskScan["sections"],
  };
  return sectionsOf(
    bucketsOf(scan, undefined, true, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: true,
      receipt: false,
    })),
    "all",
    new Map(),
  );
}

test("V-C1: every bucket's chip text shows for up to 999 of 999, in every state, at the normal window width", () => {
  const sections = realSections();
  const titled = (key: string) => {
    const found = sections.find((section) => section.key === key);
    assert.ok(found, key);
    return found!;
  };
  // Optimizable's title comes from the same buckets once its copies are listed; Free Disk's row uses Section.title.
  const optimizable: Section = { ...titled("safeToClean"), key: "optimizable", title: "Optimizable" };
  const buckets = [optimizable, titled("safeToClean"), titled("yours"), titled("keep")];
  const counts = [0, 1, 9, 17, 20, 99, 100, 175, 999];
  // Sizes as formatCompact writes them, up to 999.9 GB; 18.6 GB is Store shot 1's Safe to clean.
  const sizes = [0.0991e9, 9.9e9, 18.6e9, 99.9e9, 999.9e9];
  const cut: string[] = [];
  const clipped: string[] = [];
  for (const base of buckets) {
    for (const bytes of sizes) {
      for (const total of counts) {
        for (const ticked of [0, Math.min(total, 1), total]) {
          const rows = Array.from({ length: total }, () => base.rows[0]);
          const section: Section = { ...base, state: "rows", rows, bytes, ticked };
          const counted = [leftRow(section), leftRow(section, { running: { done: ticked, total, share: 0.5 } })];
          const receipt = leftRow({ ...section, state: "freed" }, { receipt: { bytes, text: "freed" } });
          for (const row of [...counted, receipt]) {
            const width = rowWidth(row.title, row.size, row.tag?.text);
            const line = `${row.title} · ${row.size} · ${row.tag?.text}: ${width}`;
            // The requirement: the chip's whole text shows.
            if (width > TEXT_SHOWS) cut.push(`${line} > ${TEXT_SHOWS}`);
            // And at Store shot 1's size or less, the count's chip is drawn whole, its edge too.
            if (bytes <= 18.6e9 && row !== receipt && width > WHOLE) clipped.push(`${line} > ${WHOLE}`);
          }
        }
      }
    }
  }
  assert.deepEqual([...new Set(cut)], [], `${cut.length} chips cut`);
  assert.deepEqual([...new Set(clipped)], [], `${clipped.length} chips drawn past the column`);
});

test("V-T1: Optimizable's row with the Disk page's figure (\"3.8 GB · Scan\") keeps its chip whole, as before", () => {
  // Since 12-03 the row shows the figure the Disk total counts while Free Disk lists no copies look of its own.
  const base: Section = { ...realSections()[0], key: "optimizable", title: "Optimizable", state: "offer", rows: [] };
  const cut: string[] = [];
  for (const bytes of [0.0991e9, 3.8e9, 9.9e9, 18.6e9, 99.9e9, 999.9e9]) {
    const row = leftRow(base, { counted: bytes });
    assert.equal(row.tag?.text, "Scan");
    const width = rowWidth(row.title, row.size, row.tag?.text);
    if (width > TEXT_SHOWS || (bytes <= 18.6e9 && width > WHOLE)) cut.push(`${row.size} · Scan: ${width}`);
  }
  assert.deepEqual(cut, []);
  assert.equal(leftRow(base, {}).size, "—");
});
