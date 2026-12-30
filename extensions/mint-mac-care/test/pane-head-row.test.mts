// Round 15, VM walk 6 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/notes.txt` W1-4): after ↵ Scan Optimizable,
// Free Disk's pane head read "4.8 GB · 1,959 of 1,959 chosen" while its row read "4.9 GB · 1,964" and ↵ "Optimize 1,964
// Files". Before Mint's partition answers (`disk.optimize.present`), the extension leaves out copies inside a folder
// another bucket lists (here five, in ~/Downloads/Old Projects, which Yours lists); Mint's partition offered them. So
// the bucket reads 1,959 in the render before the partition and 1,964 in the one after.
//
// One figure: in every render the pane's head and the bucket's row are one section's (`paneHead`, `leftRow`), and the
// pane Free Disk sends (`rowsMarkdown`, whose pages and whole pane are reused while what they show is unchanged since
// round 15) always carries that render's head, never the one before.
import assert from "node:assert/strict";
import test from "node:test";
import * as list from "../src/free-disk-list.ts";
import * as panes from "../src/mint-panes.ts";
import * as draw from "../src/free-disk-panes.ts";

const HOME = "/Users/y";
const CLAIMED_FOLDER = `${HOME}/Downloads/Old Projects`;
/** The walk's look: 1,964 files, five of them inside a folder Yours lists. 1,959 come to 4.84 GB, all 1,964 to 4.91. */
const copies = {
  sessionID: "COPIES",
  items: Array.from({ length: 1964 }, (_, index) =>
    index < 5
      ? {
          id: `C${index}`,
          path: `${CLAIMED_FOLDER}/Final cut ${index} copy.mov`,
          kind: "copy",
          estimatedSavingBytes: 14_000_000,
          reason: "Identical copy of another file on this Mac",
        }
      : {
          id: `C${index}`,
          path: `${HOME}/.codex/sessions/2026/11/rollout-${index}.jsonl`,
          kind: "compression",
          estimatedSavingBytes: Math.round(4.84e9 / 1959),
          reason: "Not opened in 90 days",
        },
  ),
} as unknown as panes.OptimizeScan;
const disk = {
  sessionID: "SAVED",
  sections: [
    {
      title: "Yours",
      items: [
        {
          id: "Y1",
          label: "Old Projects",
          path: CLAIMED_FOLDER,
          sizeBytes: 3.1e9,
          defaultSelected: false,
          tier: "needs-review",
          group: "clutter",
        },
      ],
    },
  ],
} as unknown as panes.DiskScan;
const partition: panes.OptimizePresent = {
  offeredItemIDs: copies.items.map((copy) => copy.id),
  supersededDiskItemIDs: [],
};

/** One render of Free Disk with Optimizable selected: its row, its head and the pane it sends. */
function render(present: panes.OptimizePresent | undefined, cache: Map<string, string>) {
  const buckets = panes.bucketsOf(disk, copies, true, present, true);
  const sections = list.sectionsOf(
    buckets.map((bucket) => ({ bucket, gone: new Set<string>(), reading: false, scanning: false, answered: true, receipt: false })),
    "all",
    new Map(),
  );
  const section = sections.find((candidate) => candidate.key === "optimizable")!;
  const head = draw.paneHead(section);
  const markdown = draw.rowsMarkdown(section, draw.marksOf(section, new Set()), "dark", cache, { head }, section.title);
  const firstImage = /base64,([^?]+)\?/.exec(markdown)?.[1];
  const firstPage = firstImage ? Buffer.from(firstImage, "base64").toString("utf8") : "";
  return { row: draw.leftRow(section), caption: head.caption, firstPage };
}

test("walk 6: the pane's head and Optimizable's row read one figure in each render, before and after Mint's partition", () => {
  const cache = new Map<string, string>();
  const before = render(undefined, cache);
  const after = render(partition, cache);
  assert.equal(before.caption, "4.8 GB · 1,959 of 1,959 chosen");
  assert.deepEqual([before.row.size, before.row.tag?.text], ["4.8 GB", "1,959"]);
  assert.equal(after.caption, "4.9 GB · 1,964 of 1,964 chosen");
  assert.deepEqual([after.row.size, after.row.tag?.text], ["4.9 GB", "1,964"]);
  for (const one of [before, after]) {
    assert.ok(one.caption.startsWith(`${one.row.size} · ${one.row.tag?.text} of `), JSON.stringify(one.row));
    // The image Raycast shows carries this render's head, drawn or reused.
    assert.ok(one.firstPage.includes(one.caption), one.caption);
  }
  // The pane sent after the partition is never the one drawn before it.
  assert.ok(!after.firstPage.includes(before.caption));
  // And an unchanged render sends the same pane again, its head still this one.
  assert.ok(render(partition, cache).firstPage.includes(after.caption));
});
