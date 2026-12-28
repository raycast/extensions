import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { PANE_WIDTH, monoWidth } from "../src/mint-visuals.ts";

// DZG-912, VM walk 12-03 V-F2 (REPORT.md §2 F2, evidence walk/W3-quit-b, W3-quit-c/t12.txt, W3-apps-*.txt):
// Slack and VLC were chosen ("Quit 2 Apps · 236 MB back"). Slack quit, VLC stayed open (its own first-run question
// was up), and the receipt read "143 MB freed" with VLC still listed ("65 MB back") and no word that it did not quit.
const src = readFileSync(join(import.meta.dirname, "..", "src", "mint-memory.tsx"), "utf8");
const load = async () => (await import("../src/memory-receipt.ts").catch(() => ({}))) as Record<string, any>;

const MB = 1_000_000;
const slack = { id: "app:slack", name: "Slack" };
const vlc = { id: "app:vlc", name: "VLC" };
const answer = (over: Record<string, unknown> = {}) => ({
  requestedNames: ["Slack", "VLC"],
  quitNames: ["Slack"],
  survivedNames: ["VLC"],
  freedBytes: 143 * MB,
  handlingReviewBlockedNames: [],
  ...over,
});

test("V-F2: the walk's run: the receipt names VLC as still open and says what to do next", async () => {
  const { memoryReceipt, stillOpenLine, stillOpenNextStep } = await load();
  assert.equal(typeof memoryReceipt, "function", "memoryReceipt is missing");
  const receipt = memoryReceipt([slack, vlc], answer());
  assert.deepEqual(receipt.quitIDs, ["app:slack"], "only Slack is struck");
  assert.equal(receipt.quit, 1);
  assert.deepEqual(receipt.stillOpen, ["VLC"]);
  assert.equal(stillOpenLine(receipt), "Still open: VLC");
  assert.match(stillOpenNextStep(receipt), /Switch to it/);
});

test("V-F2: the figure freed is Mint's, for the apps that quit, never what was chosen", async () => {
  const { memoryReceipt } = await load();
  assert.equal(typeof memoryReceipt, "function", "memoryReceipt is missing");
  assert.equal(memoryReceipt([slack, vlc], answer()).bytes, 143 * MB, "not 236 MB chosen, not Slack's 171 MB listed");
  // Nothing quit: nothing freed, whatever the answer carries.
  const none = memoryReceipt(
    [slack, vlc],
    answer({ quitNames: [], survivedNames: ["Slack", "VLC"], freedBytes: 9 * MB }),
  );
  assert.equal(none.bytes, 0);
  assert.equal(none.quit, 0);
  assert.deepEqual(none.stillOpen, ["Slack", "VLC"]);
  assert.equal(memoryReceipt([slack], answer({ quitNames: ["Slack"], survivedNames: [], freedBytes: -5 })).bytes, 0);
  // An answer that names an app nobody chose never counts as quit.
  const stray = memoryReceipt([vlc], answer({ quitNames: ["Slack"], survivedNames: ["VLC"], freedBytes: 4 * MB }));
  assert.equal(stray.quit, 0);
  assert.equal(stray.bytes, 0);
  assert.deepEqual(stray.quitIDs, []);
});

test("V-F2: everything quit: no still-open word; an app that came back or was skipped is still open, with no guess why", async () => {
  const { memoryReceipt, stillOpenLine, stillOpenNextStep } = await load();
  const all = memoryReceipt([slack, vlc], answer({ quitNames: ["Slack", "VLC"], survivedNames: [] }));
  assert.deepEqual(all.stillOpen, []);
  assert.equal(stillOpenLine(all), undefined);
  assert.equal(stillOpenNextStep(all), undefined);
  // `node` quit and came straight back: Mint lists it neither as quit nor as left open.
  const node = { id: "proc:node", name: "node" };
  const back = memoryReceipt([node], {
    quitNames: [],
    survivedNames: [],
    freedBytes: 0,
    handlingReviewBlockedNames: [],
  });
  assert.equal(stillOpenLine(back), "Still open: node");
  assert.equal(stillOpenNextStep(back), undefined, "it is not asking anything");
  // On the Ignore list: said by its own words, not as still open.
  const ignored = memoryReceipt([slack, vlc], answer({ survivedNames: [], handlingReviewBlockedNames: ["VLC"] }));
  assert.deepEqual(ignored.stillOpen, []);
  assert.equal(ignored.ignored, 1);
  // An older answer without the lists reads as nothing quit, never as a crash.
  const bare = memoryReceipt([vlc], { freedBytes: 3 * MB });
  assert.equal(bare.bytes, 0);
  assert.deepEqual(bare.stillOpen, ["VLC"]);
});

test("V-F2: two apps with one name: the one left open is named once, and neither row is struck", async () => {
  const { memoryReceipt } = await load();
  const a = { id: "a", name: "Helper" };
  const b = { id: "b", name: "Helper" };
  const receipt = memoryReceipt([a, b], answer({ quitNames: ["Helper"], survivedNames: ["Helper"], freedBytes: MB }));
  assert.deepEqual(receipt.quitIDs, [], "which one quit cannot be told");
  assert.equal(receipt.quit, 1);
  assert.equal(receipt.bytes, MB);
  assert.deepEqual(receipt.stillOpen, ["Helper"]);
});

test("V-F2: many apps left open: the line and the picture stay short", async () => {
  const { memoryReceipt, stillOpenLine, stillOpenRows, STILL_OPEN_ROWS } = await load();
  const apps = Array.from({ length: 40 }, (_, index) => ({ id: `app:${index}`, name: `App ${index}` }));
  const names = apps.map((app) => app.name);
  const receipt = memoryReceipt(apps, {
    quitNames: [],
    survivedNames: names,
    freedBytes: 0,
    handlingReviewBlockedNames: [],
  });
  assert.equal(stillOpenLine(receipt), "Still open: App 0, App 1 +38");
  const rows = stillOpenRows(receipt);
  assert.equal(rows.length, STILL_OPEN_ROWS + 1);
  assert.deepEqual(rows[0], { title: "App 0", value: "Still open" });
  assert.deepEqual(rows.at(-1), { title: "34 more", value: "Still open" });
  assert.equal(stillOpenRows(memoryReceipt([slack, vlc], answer())).length, 1);
});

test("V-F2: the request asks Mint to quit only the chosen apps", async () => {
  const { releaseRequest } = await load();
  assert.equal(typeof releaseRequest, "function", "releaseRequest is missing");
  assert.deepEqual(releaseRequest("s1", [slack, vlc], false), {
    action: "memory.release",
    sessionID: "s1",
    itemIDs: ["app:slack", "app:vlc"],
    allowAdvanced: false,
    confirmed: true,
  });
});

test("V-F2: Free Memory's first row and its picture say which chosen apps are still open", () => {
  assert.match(src, /releaseRequest\(scan\.data\.sessionID, apps, advanced\)/);
  assert.match(src, /memoryReceipt\(apps, result\)/);
  // The first row's words fit its column (VM walk 3 W3-O4, `memory-receipt-row.test.mts`); the toast keeps them whole.
  assert.match(src, /receiptRow\(receipt\)\.stillOpen/);
  assert.match(src, /stillOpenLine\(answer\)/);
  assert.match(src, /stillOpenRows\(receipt\)/);
  assert.match(src, /stillOpenNextStep\(receipt\)/);
  assert.doesNotMatch(src, /kept running/);
});

test("V-F2: the next step fits the picture's one caption line, for one app or many", async () => {
  const { memoryReceipt, stillOpenNextStep } = await load();
  const long = { id: "app:long", name: "A Very Long Application Name That Would Not Fit On One Line" };
  for (const apps of [[long], [long, vlc]]) {
    const names = apps.map((app) => app.name);
    const next = stillOpenNextStep(
      memoryReceipt(apps, { quitNames: [], survivedNames: names, freedBytes: 0, handlingReviewBlockedNames: [] }),
    );
    assert.ok(monoWidth(next, 10.5) <= PANE_WIDTH, `${next} is wider than the pane`);
  }
});
