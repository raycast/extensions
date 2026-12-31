import assert from "node:assert/strict";
import { test } from "node:test";
import * as receipts from "../src/memory-receipt.ts";
import { formatCompact, plural } from "../src/mint-cli.ts";
import { textWidth } from "../src/mint-visuals.ts";
import { balanced, evaluate, viewSource } from "./source-expression.mts";

// VM walk 3 12-03 W3-O4 (`runs/raycast-store-1203c/evidence/walk/T2-d/q4.png`, `q4.txt`, REPORT.md "O-4"): Slack and
// Draft Notes were chosen; Slack quit, Draft Notes declined. Free Memory's first row read "183 MB freed" and, in orange,
// "Still open: Draft N…": the app still open was cut. The detail and the toast said it in full.
//
// Geometry, read from the walk's accessibility text (`q4.txt`; Raycast 2.15, the normal 750 pt window with the detail
// pane): a row's title starts at x 187; its first accessory starts 27 pt after the title ("183 MB freed" ends at 270,
// "Still open: Draft Notes" starts at 297); accessories end at x 406 ("Quit" 380+26, "18 MB" 368+38, "249 MB"
// 357+49), and the column cuts what goes past. So a row's text is whole when title + 27 + accessory <= 219 pt.
const ROW_TEXT = 406 - 187;
const GAP = 27;
const width = (text: string) => textWidth(text, 13);

const src = viewSource("mint-memory.tsx");
const firstRow = src.indexOf('id="quit"');
const Color = { Orange: "orange" };

/** What the first row draws, through the view's own expressions: its title and its accessory's text. */
function drawnFirstRow(receipt: unknown) {
  const scope = {
    ...receipts,
    run: undefined,
    receipt,
    busy: false,
    picked: [],
    pickedBytes: 0,
    formatCompact,
    plural,
    Color,
  };
  const title = evaluate<string>(balanced(src, src.indexOf("title=", firstRow)), scope);
  const accessories =
    evaluate<{ text: string | { value?: string } }[] | undefined>(
      balanced(src, src.indexOf("accessories=", firstRow)),
      scope,
    ) ?? [];
  const accessory = accessories.map((item) => (typeof item.text === "string" ? item.text : item.text.value)).join(" ");
  return { title, accessory };
}

/** What an app's own row draws on its right, through the view's own expression. */
function drawnAppRow(receipt: unknown, app: { id: string; size: number }, gone = false) {
  const at = src.indexOf("accessories=", src.indexOf("title={app.name}"));
  const accessories = evaluate<{ text: string | { value?: string } }[]>(balanced(src, at), {
    ...receipts,
    receipt,
    busy: false,
    app,
    gone,
    formatCompact,
    Color,
  });
  return accessories.map((item) => (typeof item.text === "string" ? item.text : item.text.value)).join(" ");
}

const fits = (row: { title: string; accessory: string }) => width(row.title) + GAP + width(row.accessory) <= ROW_TEXT;

const MB = 1_000_000;
const slack = { id: "app:slack", name: "Slack", size: 183 * MB };
const draft = { id: "app:draft", name: "Draft Notes", size: 18 * MB };
const walkAnswer = {
  requestedNames: ["Slack", "Draft Notes"],
  quitNames: ["Slack"],
  survivedNames: ["Draft Notes"],
  freedBytes: 183 * MB,
  handlingReviewBlockedNames: [],
};

test("W3-O4: the width estimate says what the walk showed (13 pt, never under Raycast's own by more than 1 pt)", () => {
  for (const [text, drawn] of [
    ["183 MB freed", 83],
    ["Still open: Draft Notes", 138],
    ["Draft Notes", 72],
    ["Packing List", 76],
    ["SimulatorTrampoline", 128],
    ["Quit", 26],
    ["249 MB", 49],
    ["18 MB", 38],
  ] as const) {
    assert.ok(width(text) >= drawn - 1, `${text}: ${width(text).toFixed(1)} under ${drawn}`);
    assert.ok(width(text) <= drawn + 6, `${text}: ${width(text).toFixed(1)} far over ${drawn}`);
  }
  // The walk's row was cut: what it asked for is wider than the column.
  assert.ok(width("183 MB freed") + GAP + width("Still open: Draft Notes") > ROW_TEXT);
});

test("W3-O4: the walk's run: the first row is whole, and Draft Notes reads as still open in a list row", () => {
  const receipt = receipts.memoryReceipt([slack, draft], walkAnswer);
  const row = drawnFirstRow(receipt);
  assert.equal(row.title, "183 MB freed", "the figure stays the title");
  assert.ok(row.accessory, "the row says something is still open");
  assert.ok(
    fits(row),
    `"${row.title}" + "${row.accessory}" is ${(width(row.title) + GAP + width(row.accessory)).toFixed(0)} pt, wider than the column's ${ROW_TEXT}`,
  );
  // Draft Notes' own row says it, beside its name; Slack's says it quit.
  assert.equal(drawnAppRow(receipt, draft), "Still open");
  assert.equal(drawnAppRow(receipt, slack, true), "Quit");
});

test("W3-O4: a name that fits keeps the words as they were: Still open: VLC", () => {
  const vlc = { id: "app:vlc", name: "VLC", size: 65 * MB };
  const receipt = receipts.memoryReceipt([slack, vlc], {
    quitNames: ["Slack"],
    survivedNames: ["VLC"],
    freedBytes: 143 * MB,
    handlingReviewBlockedNames: [],
  });
  const row = drawnFirstRow(receipt);
  assert.deepEqual(row, { title: "143 MB freed", accessory: "Still open: VLC" });
  assert.ok(fits(row));
  assert.equal(drawnAppRow(receipt, vlc), "Still open");
});

test("W3-O4: whatever the figure, the names and their number, the first row is whole", () => {
  const long = "A Very Long Application Name That Would Not Fit On One Line";
  for (const freed of [0, 999_000, 183 * MB, 999 * MB, 9.9e9, 99.9e9, 999.9e9]) {
    for (const count of [1, 2, 3, 40, 999]) {
      for (const name of ["VLC", "Draft Notes", long]) {
        const apps = Array.from({ length: count + 1 }, (_, index) => ({
          id: `app:${index}`,
          name: index === 0 ? "Slack" : `${name} ${index}`,
        }));
        const receipt = receipts.memoryReceipt(apps, {
          quitNames: ["Slack"],
          survivedNames: apps.slice(1).map((app) => app.name),
          freedBytes: freed,
          handlingReviewBlockedNames: [],
        });
        const row = drawnFirstRow(receipt);
        assert.ok(row.accessory, `${count} still open says so`);
        assert.ok(fits(row), `"${row.title}" + "${row.accessory}"`);
      }
    }
  }
  // Every chosen app still open says so on its own row, however many.
  const many = Array.from({ length: 40 }, (_, index) => ({ id: `app:${index}`, name: `App ${index}`, size: MB }));
  const receipt = receipts.memoryReceipt(many, {
    quitNames: [],
    survivedNames: many.map((app) => app.name),
    freedBytes: 0,
    handlingReviewBlockedNames: [],
  });
  for (const app of many) assert.equal(drawnAppRow(receipt, app), "Still open");
});

test("W3-O4: an app that quit, one left alone by the Ignore list, and two of one name are not called still open", () => {
  const ignored = { id: "app:ignored", name: "Notes", size: MB };
  const a = { id: "a", name: "Helper", size: MB };
  const b = { id: "b", name: "Helper", size: MB };
  const receipt = receipts.memoryReceipt([slack, ignored, a, b], {
    quitNames: ["Slack", "Helper"],
    survivedNames: ["Helper"],
    freedBytes: 183 * MB,
    handlingReviewBlockedNames: ["Notes"],
  });
  assert.equal(drawnAppRow(receipt, ignored), "1 MB", "on the Ignore list: its size, as before");
  // Which Helper quit cannot be told: neither row is called still open (nor struck). "Still open: Helper" is 1 pt too
  // wide beside "183 MB freed", so the first row counts it, and the picture beside it names it.
  assert.equal(drawnAppRow(receipt, a), "1 MB");
  assert.equal(drawnAppRow(receipt, b), "1 MB");
  assert.equal(drawnFirstRow(receipt).accessory, "1 still open");
  assert.deepEqual(receipts.stillOpenRows(receipt), [{ title: "Helper", value: "Still open" }]);
  // Before any quit, an app's row shows its size.
  assert.equal(drawnAppRow(undefined, draft), "18 MB");
});

test("W3-O4: the detail and the toast still say every app in full", () => {
  assert.match(src, /stillOpenLine\(answer\),/, "the toast's title");
  assert.match(src, /rows: stillOpenRows\(receipt\)/, "the picture's rows");
});
