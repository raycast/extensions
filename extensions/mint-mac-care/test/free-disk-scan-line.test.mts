// Round 13, part 1 (Yukun, 2026-12-04 ~01:00 PST, "disk scan 它应该是个全部的对吧"; "Yes, both now"): Free Disk's Scan
// pane keeps every group's bar, Optimizable, Safe to clean, Yours and Keep, and its headline stays the Disk total
// (Optimizable + Safe to clean, 12-03 V-T1). Before, the four bars stood one under the other with nothing between, so
// they added up to more than the headline. Now a hairline parts the two the headline counts from Yours and Keep, and
// the approved line sits under those two. Each test calls what the command draws: `scanSummary`, then `scanPicture`.
import assert from "node:assert/strict";
import test from "node:test";
import { freeDiskStatus, sectionsOf } from "../src/free-disk-list.ts";
import { freeableBytes, scanPicture, scanSummary } from "../src/free-disk-panes.ts";
import { formatCompact } from "../src/mint-cli.ts";
import { bucketsOf, type DiskItem, type DiskScan, type OptimizeScan } from "../src/mint-panes.ts";
import { palette } from "../src/mint-visuals.ts";

const GB = 1e9;
const NOW = Date.parse("2026-12-04T09:00:00Z");
/** Yukun's approved words (12-04), word for word. */
const APART = "Yours and Keep go only when you choose them.";

const row = (id: string, path: string, bytes: number, group: string): DiskItem => ({
  id,
  label: path.split("/").pop() ?? id,
  path,
  sizeBytes: bytes,
  defaultSelected: group === "rebuildable",
  tier: group === "rebuildable" ? "recommended" : "needs-review",
  group,
  chip: group === "rebuildable" ? "Caches" : "Downloads",
});
const DISK: DiskScan = {
  sessionID: "DISK",
  sections: [
    {
      id: "s",
      title: "S",
      items: [
        row("S1", "/Users/person/Library/Caches/com.app.one", 3.2 * GB, "rebuildable"),
        row("S2", "/Users/person/Library/Developer/Xcode/DerivedData", 6.4 * GB, "rebuildable"),
        row("Y1", "/Users/person/Downloads/Windows11.iso", 7.4 * GB, "clutter"),
        row("K1", "/Users/person/Pictures/Photos Library.photoslibrary", 52.1 * GB, "personal"),
      ],
    },
  ],
};
const COPIES: OptimizeScan = {
  sessionID: "COPIES",
  includesCompressions: true,
  items: [
    { id: "C1", path: "/Users/person/Movies/clip copy.mov", keeper: "/Users/person/Movies/clip.mov", estimatedSavingBytes: 1.1 * GB },
    { id: "Z1", path: "/Users/person/Documents/old.pages", estimatedSavingBytes: 0.4 * GB, kind: "compression" },
  ],
};

/** Free Disk's sections for a Scan and a copies look, every group looked at, through the view's own functions. */
function sections() {
  return sectionsOf(
    bucketsOf(DISK, COPIES, true, undefined, true).map((bucket) => ({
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

function summary() {
  const listed = sections();
  const status = freeDiskStatus({
    now: NOW,
    reading: false,
    receipts: [],
    listed: true,
    freeable: freeableBytes(listed),
    listedAt: NOW - 5 * 60_000,
  });
  return scanSummary({ status, sections: listed, now: NOW, listedAt: NOW - 5 * 60_000, scanning: {}, receipts: {} });
}

/** Each drawn text with its baseline, in drawing order; each hairline's y. */
function drawn(svg: string) {
  const texts = [...svg.matchAll(/<text x="[^"]*" y="([^"]*)"[^>]*>([^<]*)<\/text>/g)].map((match) => ({
    y: Number(match[1]),
    text: match[2],
  }));
  const lines = [...svg.matchAll(/<path d="M0 ([\d.]+)H\d+" stroke="([^"]+)"/g)].map((match) => ({
    y: Number(match[1]),
    stroke: match[2],
  }));
  return { texts, lines };
}

test("the Scan pane keeps all four bars, the Disk total's two above the line and Yours and Keep below it", () => {
  const scan = summary();
  assert.deepEqual(
    scan.bars.map((bar) => bar.title),
    ["Optimizable", "Safe to clean", "Yours", "Keep"],
  );
  // Which bars the headline counts: Optimizable and Safe to clean, never Yours or Keep.
  assert.deepEqual(
    scan.bars.map((bar) => [bar.title, bar.counted]),
    [
      ["Optimizable", true],
      ["Safe to clean", true],
      ["Yours", false],
      ["Keep", false],
    ],
  );
  // The figure above the line is the sum of the bars above it, both looked at.
  const above = scan.bars.filter((bar) => bar.counted).reduce((sum, bar) => sum + bar.bytes, 0);
  assert.equal(above, 1.5 * GB + 9.6 * GB);
  assert.equal(scan.figure, formatCompact(above));
  assert.equal(scan.caption, "can come back");
  // And never the sum of every bar.
  const every = scan.bars.reduce((sum, bar) => sum + bar.bytes, 0);
  assert.notEqual(scan.figure, formatCompact(every));
  assert.equal(scan.apart, APART);
});

for (const appearance of ["dark", "light"] as const) {
  test(`the picture (${appearance}): a hairline between Safe to clean and Yours, the line under Keep, same palette`, () => {
    const svg = scanPicture(summary(), appearance, undefined, [{ title: "Items found", text: "6" }]).svg;
    const { texts, lines } = drawn(svg);
    const at = (text: string) => {
      const found = texts.find((one) => one.text === text);
      assert.ok(found, `"${text}" is drawn`);
      return found.y;
    };
    const safe = at("Safe to clean");
    const yours = at("Yours");
    const keep = at("Keep");
    const apart = at(APART);
    const facts = at("Items found");
    // A hairline between Safe to clean's bar (8 pt under its title) and Yours' title.
    const parting = lines.filter((line) => line.y > safe + 12 && line.y < yours - 8);
    assert.equal(parting.length, 1, `one hairline between Safe to clean and Yours: ${JSON.stringify(lines)}`);
    assert.equal(parting[0].stroke, palette(appearance).hairline);
    // Optimizable and Safe to clean above it, Yours and Keep below, the approved line right under Keep's bar.
    assert.ok(at("Optimizable") < safe && safe < parting[0].y && parting[0].y < yours && yours < keep);
    assert.ok(apart > keep + 12 && apart < facts, `the line sits under Keep's bar: ${apart} after ${keep}`);
    // The figure is still the headline: the Disk total.
    assert.ok(texts.some((one) => one.text === "11.1"), "11.1 GB is the headline");
  });
}

test("with no Keep or Yours rows the pane draws no line and no caption", () => {
  const only = sections().filter((section) => section.key === "optimizable" || section.key === "safeToClean");
  const status = freeDiskStatus({ now: NOW, reading: false, receipts: [], listed: true, freeable: freeableBytes(only) });
  const scan = scanSummary({ status, sections: only, now: NOW, scanning: {}, receipts: {} });
  assert.equal(scan.apart, undefined);
  const { texts, lines } = drawn(scanPicture(scan, "dark").svg);
  assert.equal(lines.length, 0);
  assert.ok(!texts.some((one) => one.text === APART));
});
