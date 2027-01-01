// Free Disk in two panes (Yukun approved the canvas on 2026-11-23: "Yes, build it"; DZG-912): ↑↓ switches bucket,
// the right pane opens on its items (one head line over them, as the Disk page lists them; nothing above pushing them
// out of view), every one of them (Yours had 977 that day), and Choose Items… keeps its ticks when Esc returns. Each
// test calls what the command draws or decides.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  cleanPlan,
  freeDiskStatus,
  isTicked,
  sectionsOf,
  tickAll,
  toggleTick,
  type Section,
} from "../src/free-disk-list.ts";
import {
  PAGE_MOST,
  ROWS_DRAWN_MOST,
  ROWS_PER_PAGE,
  SCAN_ROW,
  moreRowsLine,
  bucketMessage,
  chooseLine,
  fitMiddle,
  footerPicture,
  headCaption,
  leftRow,
  marksOf,
  messagePicture,
  moreToGo,
  paneActions,
  paneBanner,
  paneFacts,
  paneHead,
  rowPages,
  rowsMarkdown,
  scanPicture,
  scanSummary,
  wrapLines,
  type RowIcons,
} from "../src/free-disk-panes.ts";
import { bucketsOf, type DiskItem, type DiskScan } from "../src/mint-panes.ts";
import { textWidth } from "../src/mint-visuals.ts";

const KINDS = [
  "Media",
  "Installers",
  "Archives",
  "Apps",
  "Conversations",
  "Downloads",
  "Documents",
  "Screenshots",
  "Old files",
  "Disk images",
  "Developer",
  "Mail",
];

/** Mint's last Scan shaped as on 2026-11-23: Safe to clean 45 rows, Yours 977, Keep 22 (names and paths made up). */
function bigScan(): DiskScan {
  const item = (id: string, index: number, group: string, over: Partial<DiskItem> = {}): DiskItem => ({
    id,
    label:
      index % 7 === 0
        ? `会议记录 第${index}版 & 附件 <final>.pdf`
        : `Screen Recording 2026-11-${String((index % 28) + 1).padStart(2, "0")} at 10.${index}.mov`,
    path: `/Users/y/Library/Application Support/Example App/Some/Deep/Folder/${id}/item-${index}.bin`,
    sizeBytes: 5_000_000_000 - index * 4_000_000,
    defaultSelected: false,
    tier: "needs-review",
    group,
    chip: KINDS[index % KINDS.length],
    ...over,
  });
  return {
    sessionID: "SAVED-BIG",
    sections: [
      {
        id: "s",
        title: "S",
        items: [
          ...Array.from({ length: 45 }, (_, index) =>
            item(`S${index}`, index, "rebuildable", { tier: "recommended", chip: "Caches" }),
          ),
          ...Array.from({ length: 977 }, (_, index) => item(`Y${index}`, index, "clutter")),
          ...Array.from({ length: 22 }, (_, index) =>
            item(`K${index}`, index, "retained", {
              chip: "In use",
              blockedReason: index === 0 ? "Open in Photos" : null,
            }),
          ),
        ],
      },
    ],
  };
}

const sectionsFor = (scan: DiskScan, ticks: ReadonlyMap<string, boolean> = new Map()) =>
  sectionsOf(
    bucketsOf(scan, undefined, true, undefined, true).map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: bucket.key !== "optimizable",
      receipt: false,
    })),
    "all",
    ticks,
  );

/** The names a row page draws, in order: the text at x = 50 on a row's top line (its path sits at a half point). */
const drawnNames = (svg: string) =>
  [...svg.matchAll(/<text x="50" y="(\d+)">([^<]*)<\/text>/g)].map((match) => match[2]);

/** Every word an image says, in order. */
const said = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]).join(" ");

/** The images of a pane's markdown, decoded, top to bottom. */
const imagesOf = (markdown: string) =>
  [...markdown.matchAll(/data:image\/svg\+xml;base64,([^?]+)\?raycast-width=\d+&raycast-height=(\d+)/g)].map(
    (match) => ({ svg: Buffer.from(match[1], "base64").toString("utf8"), height: Number(match[2]) }),
  );

/** Icons as the command has them: an app for every seventh row, a folder for the rest, two of them drawn. */
const ICON = "data:image/png;base64," + Buffer.alloc(1_200, 7).toString("base64");
function iconsFor(sections: Section[], drawn = true): RowIcons {
  const keys = new Map<string, string>();
  for (const section of sections) {
    section.rows.forEach((row, index) =>
      keys.set(
        row.entry.id,
        index % 7 === 0 ? "bundle:/Applications/Claude.app" : index % 5 === 0 ? "type:mov" : "folder",
      ),
    );
  }
  const images = new Map(
    drawn
      ? [
          ["bundle:/Applications/Claude.app", ICON],
          ["folder", ICON],
        ]
      : [],
  );
  return { keys, images };
}

test("↑↓ switches bucket: the left lists the Scan row and the buckets in the Disk page's order; each pane draws its own rows, up to its bound, then how many more", () => {
  const sections = sectionsFor(bigScan());
  assert.deepEqual(
    sections.map((section) => [section.key, section.rows.length]),
    [
      ["optimizable", 0],
      ["safeToClean", 45],
      ["yours", 977],
      ["keep", 22],
    ],
  );
  assert.deepEqual(
    sections.map((section) => {
      const row = leftRow(section);
      return [row.title, row.size, row.tag?.text];
    }),
    [
      ["Optimizable", "—", "Scan"],
      ["Safe to clean", "221.0 GB", "45"],
      ["Yours", "2977.9 GB", "0"],
      ["Keep", "109.1 GB", "22 stay"],
    ],
  );
  // Each bucket's rows, largest first, and none of another bucket's; its pane draws them up to ROWS_DRAWN_MOST (round
  // 15, VM walk 6 F1: 2026-11-23 to round 14 it drew every row up to 3,000).
  for (const section of sections.filter((candidate) => candidate.rows.length)) {
    const pages = rowPages(section, marksOf(section, new Set()), "dark", iconsFor(sections), paneHead(section));
    assert.equal(pages.length, Math.ceil(section.rows.length / ROWS_PER_PAGE), section.key);
    const names = pages.flatMap((page) => drawnNames(page.svg));
    assert.equal(names.length, section.rows.length, section.key);
    const ids = new Set(section.rows.map((row) => row.entry.id));
    for (const other of sections.filter((candidate) => candidate !== section)) {
      assert.ok(!other.rows.some((row) => ids.has(row.entry.id)), `${section.key} and ${other.key} share no row`);
    }
  }
  // Every pane opens on its items: its first image is the head line over its first rows, nothing above them.
  for (const section of sections.filter((candidate) => candidate.rows.length)) {
    for (const selected of [true, false]) {
      const markdown = rowsMarkdown(
        section,
        marksOf(section, new Set()),
        "dark",
        new Map(),
        { icons: iconsFor(sections), head: paneHead(section), pages: selected ? undefined : 1 },
        section.title,
      );
      const images = imagesOf(markdown);
      const drawn = Math.min(section.rows.length, ROWS_DRAWN_MOST);
      assert.equal(images.length, selected ? Math.ceil(drawn / ROWS_PER_PAGE) : 1, section.key);
      // Past the bound, the rest named by count, in the words the extension already had.
      if (selected && section.rows.length > drawn)
        assert.ok(markdown.includes(moreRowsLine(section.rows.length - drawn)));
      const first = said(images[0].svg);
      assert.ok(first.startsWith(`${section.title} ${headCaption(section)} `), `${section.key}: ${first.slice(0, 80)}`);
      const names = drawnNames(images[0].svg);
      assert.equal(names.length, Math.min(ROWS_PER_PAGE, section.rows.length), section.key);
      assert.equal(
        names[0],
        section.rows[0].entry.title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"),
      );
      // The head is one line: the first row's name sits right under it.
      assert.match(images[0].svg, /<text x="50" y="43">/);
    }
  }
  // The view: ↑↓ selects; the selected row draws its files and ends with its facts, the others their first page, or, in
  // the buckets listed by source, their picture alone (2026-12-30, Yukun's approved design: the picture, then the files);
  // no Metadata anywhere in Free Disk. The facts go in as `after`, so an unchanged pane is the same text (round 15).
  const view = readFileSync(join(import.meta.dirname, "..", "src", "mint-scan.tsx"), "utf8");
  assert.match(view, /onSelectionChange=\{\(id\) => \{\s*if \(id\) setSelected\(id\);\s*\}\}/);
  assert.match(view, /const selectedHere = selected === id;/);
  assert.match(view, /pages: selectedHere \? undefined : drawn \? 0 : 1/);
  assert.match(view, /section\.state === "rows" && SPLIT\.includes\(key\)\s*\? figureMarkdown\(/);
  assert.match(view, /markdown = \[drawn, files\]\.filter\(Boolean\)\.join/);
  assert.match(
    view,
    /after: selectedHere\s*\?\s*picturesMarkdown\(\[footerPicture\(section, facts\(key, section\), appearance\)\], section\.title\)\s*:\s*undefined/,
  );
  assert.doesNotMatch(view, /metadata=|Detail\.Metadata/);
  const markdownAt = view.indexOf("const files = rowsMarkdown(");
  assert.ok(markdownAt > 0 && view.indexOf("footerPicture(", markdownAt) > markdownAt, "the facts follow the rows");
});

test("Yours' 977 items: the first 300 drawn, 30 rows to an image of at most 1,200 pt, then how many more; a tick redraws one", () => {
  const sections = sectionsFor(bigScan());
  const [, , yours] = sections;
  const icons = iconsFor(sections);
  const marks = marksOf(yours, new Set());
  const banner = paneBanner("yours", {
    status: { kind: "showing" } as never,
    scanning: { yours: 0.34 },
    hasRows: true,
  });
  const pages = rowPages(yours, marks, "dark", icons, paneHead(yours, banner));
  assert.equal(ROWS_PER_PAGE, 30);
  assert.equal(pages.length, 33);
  assert.equal(pages.flatMap((page) => drawnNames(page.svg)).length, 977);
  // Round 15 (VM walk 6 F1): the pane draws at most ROWS_DRAWN_MOST rows of them; before, all 977 in 33 images.
  assert.equal(ROWS_DRAWN_MOST, 300);
  // Every image: at most 30 rows and PAGE_MOST (1,177 pt) tall, the head and a two-line banner included; well-formed
  // groups; an icon embedded once and pointed at by each row that wears it; under 40 KB.
  assert.ok(PAGE_MOST <= 1_200, `${PAGE_MOST}`);
  assert.ok(pages[0].height > pages[1].height && pages[0].height <= PAGE_MOST, `${pages[0].height}`);
  for (const page of pages) {
    assert.ok(drawnNames(page.svg).length <= 30);
    assert.ok(page.height <= PAGE_MOST, `${page.height}`);
    assert.ok(page.svg.length < 40_000, `${page.svg.length}`);
    assert.equal(page.svg.match(/<g[ >]/g)?.length, page.svg.match(/<\/g>/g)?.length);
    assert.ok(page.svg.startsWith("<svg ") && page.svg.endsWith("</svg>"));
    assert.ok((page.svg.match(/<image /g)?.length ?? 0) <= 2);
    // A name with "&" and "<" is written as XML.
    assert.doesNotMatch(page.svg, /& |<final>/);
  }
  const first = pages[0].svg;
  assert.equal(first.match(/<image id="i\d" width="18" height="18" href="data:image\/png;base64,/g)?.length, 2);
  assert.equal(first.match(/<use href="#i\d" x="24"/g)?.length, 30 - 5);
  // A row whose icon is not drawn yet wears a glyph of its kind (here the .mov rows, a page).
  assert.match(first, /stroke-width="1\.2"><path d="M28 /);
  const cache = new Map<string, string>();
  const markdown = rowsMarkdown(yours, marks, "dark", cache, { icons, head: paneHead(yours) }, "Yours");
  const images = markdown.split("\n\n");
  assert.equal(images.length, 10 + 1);
  assert.equal(images.at(-1), moreRowsLine(677));
  assert.ok(markdown.length < 1_200_000, `${markdown.length}`);
  assert.ok(images.every((image) => image.length < 54_000));
  // A tick on row 250 redraws its page (the ninth) alone; every other image is the one drawn before.
  const ticked = sectionsFor(bigScan(), toggleTick("yours", yours.rows[250].entry, new Map()))[2];
  const before = new Set(cache.keys());
  const again = rowsMarkdown(
    ticked,
    marksOf(ticked, new Set()),
    "dark",
    cache,
    { icons, head: paneHead(ticked) },
    "Yours",
  );
  assert.equal(
    [...cache.keys()].filter((key) => !before.has(key)).length,
    2,
    "page 9, and page 1 for its head's count",
  );
  const changed = again.split("\n\n").map((image, index) => image !== images[index]);
  assert.deepEqual(
    changed.map((value, index) => (value ? index : -1)).filter((index) => index >= 0),
    [0, 8],
  );
  // Icons arriving redraw only the pages whose rows wear them.
  const late = rowsMarkdown(ticked, marksOf(ticked, new Set()), "dark", cache, { icons: iconsFor(sections, false) });
  assert.notEqual(late.split("\n\n")[1], again.split("\n\n")[1]);
  // The cache keeps its last 38 pages: the 10 the selected bucket draws at most, the other buckets' first pages and
  // a render's redraws (review 12-03 C-F12; round 15; `test/free-disk-rows-cap.test.mts`).
  for (let round = 0; round < 6; round += 1) {
    rowsMarkdown(ticked, marksOf(ticked, new Set()), round % 2 ? "dark" : "light", cache, { icons });
  }
  assert.ok(cache.size <= 38, `${cache.size}`);
  // Names and paths are cut in the middle, as the Disk page cuts them.
  const cut = fitMiddle("~/Library/Application Support/Example App/Some/Deep/Folder/x.bin", 120, 11);
  assert.ok(cut.includes("…") && cut.startsWith("~/Lib") && cut.endsWith("x.bin"), cut);
  assert.ok(textWidth(cut, 11) <= 120);
  assert.ok(
    wrapLines(
      "Your own files, apps, conversations and media. Choose what you no longer need; it goes to the Trash.",
      200,
      12.5,
    ).every((line) => textWidth(line, 12.5) <= 200 || !line.includes(" ")),
  );
});

test("Choose Items…: ↵ ticks one, ⌘⇧T all, and Esc returns to Free Disk with the ticks kept; ↵ there cleans them", () => {
  const scan = bigScan();
  const [, , yours] = sectionsFor(scan);
  // The parent's ticks, which ChooseItems hands back at every tick (`onChange`).
  let parent: ReadonlyMap<string, boolean> = new Map();
  const onChange = (next: ReadonlyMap<string, boolean>) => {
    parent = next;
  };
  // In Choose Items: ↵ on two rows, then ↵ on the first again, then ⌘⇧T, then ⌘⇧T again.
  let latest = parent;
  const commit = (next: ReadonlyMap<string, boolean>) => {
    latest = next;
    onChange(next);
  };
  const entries = yours.rows.map((row) => row.entry);
  commit(toggleTick("yours", entries[0], latest));
  commit(toggleTick("yours", entries[1], latest));
  assert.equal(
    chooseLine({ rows: entries.map((entry) => ({ entry, ticked: isTicked("yours", entry, latest) })) }),
    "2 of 977 chosen · 10.0 GB",
  );
  // Esc: nothing more is sent; Free Disk's Yours has the two ticked.
  const back = sectionsFor(scan, parent)[2];
  assert.deepEqual([back.ticked, leftRow(back).tag?.text], [2, "2"]);
  const part = cleanPlan([back])[0];
  assert.deepEqual([part.how, part.entries.map((entry) => entry.id)], ["trash", ["Y0", "Y1"]]);
  assert.equal(
    paneActions("yours", { section: back, part, busy: false, lookOn: false, ownLook: false, needsLook: false })[0]
      .title,
    "Move 2 Items to Trash",
  );
  commit(toggleTick("yours", entries[0], latest));
  commit(tickAll("yours", entries, true, latest));
  assert.equal(sectionsFor(scan, parent)[2].ticked, 977);
  commit(tickAll("yours", entries, false, latest));
  assert.equal(sectionsFor(scan, parent)[2].ticked, 0);
  // Safe to clean's ↵ keeps the question before a permanent delete (Free Disk's `free` asks it).
  const safe = sectionsFor(scan, parent)[1];
  assert.equal(
    paneActions("safeToClean", {
      section: safe,
      part: cleanPlan([safe])[0],
      busy: false,
      lookOn: false,
      ownLook: false,
      needsLook: false,
    })[0].title,
    "Clean 45 Items",
  );
  // The view: each tick goes to the parent's current ticks at once, never only on the way back, and Choose Items lists
  // what Free Disk lists now (review 12-03 C-F1; `test/free-disk-ticks.test.mts`).
  const view = readFileSync(join(import.meta.dirname, "..", "src", "mint-scan.tsx"), "utf8");
  const choose = view.slice(view.indexOf("function ChooseItems("));
  assert.match(choose, /chooseSection\(useSyncExternalStore\(feed\.subscribe, feed\.get\), pushed\)/);
  assert.match(choose, /onAction=\{\(\) => onChange\(\(current\) => toggleTick\(section\.key, entry, current\)\)\}/);
  assert.match(
    choose,
    /onAction=\{\(\) => onChange\(\(current\) => tickAll\(section\.key, entries, !allTicked, current\)\)\}/,
  );
  assert.match(view, /<ChooseItems\s+section=\{section\}\s+feed=\{chooseFeed\.current\}\s+onChange=\{setTicks\}/);
  assert.match(view, /useEffect\(\(\) => chooseFeed\.current\.set\(sections\)\);/);
  assert.match(view, /onAction=\{\(\) => free\(\[part\]\)\}/);
  // The question's button is `planQuestion`'s: Delete Permanently, destructive, for a delete; Move to Trash for Keep.
  assert.match(
    view,
    /primaryAction: \{\s+title: question\.confirm,\s+style: question\.destructive \? Alert\.ActionStyle\.Destructive : Alert\.ActionStyle\.Default,\s+\}/,
  );
});

test("each panel: ⌘↵ only reads, and Choose Items… ⌘T, Choose All ⌘⇧T, Scan Again ⌘R and Auto Care ⌘⇧A keep their keys", () => {
  const [optimizable, safe, yours, keep] = sectionsFor(bigScan());
  const base = { busy: false, lookOn: false, ownLook: false, needsLook: false };
  const kinds = (key: Parameters<typeof paneActions>[0], over: Partial<Parameters<typeof paneActions>[1]> = {}) =>
    paneActions(key, { ...base, ...over }).map((action) => action.kind);
  const cases = [
    kinds(SCAN_ROW),
    kinds(SCAN_ROW, { lookOn: true }),
    kinds("optimizable", { section: optimizable }),
    kinds("safeToClean", { section: safe, part: cleanPlan([safe])[0] }),
    kinds("yours", { section: yours }),
    kinds("yours", { section: yours, busy: true }),
    kinds("keep", { section: keep }),
  ];
  assert.deepEqual(cases, [
    ["rescan", "autoCare", "openMint"],
    ["openMint", "autoCare"],
    ["scanGroup", "openMint", "rescan", "autoCare"],
    ["free", "openMint", "choose", "tickAll", "rescan", "autoCare"],
    ["choose", "openMint", "tickAll", "rescan", "autoCare"],
    ["openMint", "autoCare", "choose"],
    ["openMint", "showItems", "rescan"],
  ]);
  for (const list of cases) {
    // The second place (⌘↵) reads: Mint, Auto Care's page, or a list.
    if (list[1]) assert.ok(["openMint", "autoCare", "showItems"].includes(list[1]), list.join());
    // What has a key of its own sits from the third place on, unless it is ↵ itself.
    for (const kind of ["choose", "tickAll", "rescan", "deletePermanently"]) {
      const at = list.indexOf(kind as never);
      if (at >= 0) assert.ok(at === 0 || at >= 2, `${kind} in ${list.join()}`);
    }
  }
  // Yours with items chosen: Move to Trash on ↵, the permanent delete last.
  const tickedYours = sectionsFor(
    bigScan(),
    tickAll(
      "yours",
      yours.rows.slice(0, 3).map((row) => row.entry),
      true,
      new Map(),
    ),
  )[2];
  assert.deepEqual(
    paneActions("yours", { ...base, section: tickedYours, part: cleanPlan([tickedYours])[0] }).map(
      (action) => action.title,
    ),
    [
      "Move 3 Items to Trash",
      "Open Mint",
      "Choose Items…",
      "Choose All",
      "Scan Again",
      "Auto Care…",
      "Delete 3 Items Permanently",
    ],
  );
});

test("the pictures: the Scan row's bars, a bucket's banner and kinds, the offer, the receipt, light and dark", () => {
  const NOW = Date.parse("2026-11-23T18:00:00Z");
  const sections = sectionsFor(bigScan());
  const [optimizable, safe, yours, keep] = sections;
  const showing = freeDiskStatus({
    now: NOW,
    reading: false,
    receipts: [],
    listed: true,
    freeable: 0,
    listedAt: NOW - 12 * 60_000,
  });
  const summary = scanSummary({
    status: showing,
    sections,
    now: NOW,
    listedAt: NOW - 12 * 60_000,
    scanning: {},
    receipts: {},
  });
  assert.deepEqual(
    summary.bars.map((bar) => [bar.title, bar.note, bar.figure]),
    [
      ["Optimizable", "not scanned yet", "—"],
      ["Safe to clean", "45 of 45 chosen", "221.0 GB"],
      ["Yours", "0 of 977 chosen", "2977.9 GB"],
      ["Keep", "stays as it is", "109.1 GB"],
    ],
  );
  assert.equal(summary.blurb, "Found by Mint's Scan 12 min ago. Press ↵ to scan again for what's there now.");
  const scanSVG = scanPicture(summary, "dark", undefined, [{ title: "Items found", text: "1,044" }]).svg;
  assert.match(scanSVG, />Last Scan</);
  assert.match(scanSVG, />45 of 45 chosen</);
  // Its facts close the picture (no Metadata under it).
  assert.ok(said(scanSVG).endsWith("Items found 1,044"));
  // A bucket: one line with its name, size and chosen count, the banner under it while a look runs, then the rows.
  const banner = paneBanner("yours", {
    status: showing,
    scanning: { yours: 0.34 },
    hasRows: true,
  })!;
  const head = rowPages(yours, marksOf(yours, new Set()), "dark", undefined, paneHead(yours, banner))[0].svg;
  const words = said(head);
  assert.ok(
    words.startsWith("Yours 2977.9 GB · 0 of 977 chosen Scanning 34% · showing the last Scan meanwhile"),
    words.slice(0, 140),
  );
  assert.equal(headCaption(safe), "221.0 GB · 45 of 45 chosen");
  assert.equal(headCaption(keep), "109.1 GB · 22 stay as they are");
  // After the last row: what the bucket is, its kinds (nine at most, the rest folded) and its facts.
  const footer = said(
    footerPicture(
      yours,
      [
        { title: "Goes to", text: "the Trash, so it can come back" },
        { title: "Auto Care", tag: { text: "On", on: true } },
      ],
      "dark",
    ).svg,
  );
  for (const part of ["Your own files", "4 more kinds", "Goes to the Trash, so it can come back", "Auto Care On"]) {
    assert.ok(footer.includes(part), part);
  }
  // Keep's rows are locks, with why each stays.
  const keepPath = said(rowPages(keep, marksOf(keep, new Set()), "dark")[0].svg);
  assert.match(keepPath, /Open in Photos · [^ ]*…[^ ]*item-0\.bin/);
  assert.ok(marksOf(keep, new Set()).every((mark) => mark === "lock"));
  // A run strikes rows as Mint names them: green and "−size".
  const struck = marksOf(safe, new Set(["S0", "S1"]));
  assert.deepEqual(struck.slice(0, 3), ["done", "done", "on"]);
  assert.match(
    rowPages(safe, struck, "dark")[0].svg,
    /fill="#3DDC84" text-anchor="end"[^>]*><text x="420" y="[\d.]+">−5\.0 GB/,
  );
  // Optimizable with nothing known: the offer, and the Disk page's figure while Mint has not looked since.
  const offer = bucketMessage(optimizable, { busy: false, pageBytes: 3_200_000_000 });
  assert.deepEqual([offer.title, offer.hint], ["See what can come back without deleting", "Press ↵ to scan."]);
  assert.match(offer.lines.join(" "), /Mint's Disk page last found 3\.2 GB here\./);
  assert.equal(bucketMessage(optimizable, { busy: false, scanning: 0.12 }).hint, "Scanning 12%…");
  assert.equal(bucketMessage(optimizable, { busy: true }).hint, "Ready when the run under way is done.");
  // After a clean took every row: the receipt, and where more can go (F29, 12-03): Yours when no part of the total is.
  const freedSection: Section = { ...safe, state: "freed", rows: [], bytes: 0, ticked: 0, tickedBytes: 0 };
  const receipt = bucketMessage(freedSection, {
    busy: false,
    receipt: { bytes: 26_330_000_000, text: "freed" },
    how: "clean",
    gone: 45,
    more: { key: "yours", bytes: 35_000_000_000, title: "Yours" },
  });
  assert.deepEqual(
    [receipt.figure, receipt.caption, receipt.lines[0], receipt.hint],
    [
      "26.3 GB",
      "freed",
      "45 items gone. Your apps rebuild what they need on their own.",
      "35.0 GB in Yours to look through.",
    ],
  );
  // A part of the Disk total is named first, even beside a larger Yours: "more can come back" (F29, 12-03).
  assert.deepEqual(moreToGo(sections, "safeToClean"), { key: "yours", bytes: yours.bytes, title: "Yours" });
  const partLeft = moreToGo(sections, "optimizable");
  assert.ok(partLeft && yours.bytes > safe.bytes);
  assert.equal(
    bucketMessage({ ...optimizable, state: "freed" }, { busy: false, how: "optimize", more: partLeft }).hint,
    "221.0 GB more can come back in Safe to clean.",
  );
  const receiptSVG = messagePicture(receipt, safe.color, "dark", undefined, [{ title: "Freed", text: "26.3 GB" }]).svg;
  assert.match(receiptSVG, />26\.3</);
  assert.ok(said(receiptSVG).endsWith("Freed 26.3 GB"));
  // Light: ink in black, the same words; a tick a dark box with a white check.
  const light = rowPages(safe, marksOf(safe, new Set()), "light", undefined, paneHead(safe))[0].svg;
  assert.match(light, /rgba\(0,0,0,/);
  assert.ok(light.includes("221.0 GB · 45 of 45 chosen"));
  assert.match(light, /<g fill="#1C1C1E"><rect x="0\.75"/);
  // The facts under each pane.
  const facts = (key: Parameters<typeof paneFacts>[0], section?: Section) =>
    paneFacts(key, {
      section,
      now: NOW,
      listedAt: NOW - 12 * 60_000,
      scanning: false,
      itemsFound: 1044,
      autoCare: "On",
    }).map((fact) => [fact.title, fact.text ?? fact.tag?.text]);
  assert.deepEqual(facts(SCAN_ROW), [
    ["Last Scan", "12 min ago"],
    ["Items found", "1,044"],
    ["Scan again", "↵ here · ⌘R on a bucket"],
  ]);
  assert.deepEqual(facts("safeToClean", safe), [
    ["Chosen", "45 of 45 · 221.0 GB"],
    ["Last Scan", "12 min ago"],
    ["Auto Care", "On"],
  ]);
  assert.deepEqual(facts("yours", yours), [
    ["Chosen", "0 of 977 · 0 B"],
    ["Goes to", "the Trash, so it can come back"],
    ["Last Scan", "12 min ago"],
  ]);
  assert.deepEqual(facts("keep", keep), [
    ["Frees", "Nothing; Mint leaves these as they are"],
    ["Items", "22 · 109.1 GB"],
    ["Last Scan", "12 min ago"],
  ]);
  // One "Last Scan" in every pane (round 15, VM walk 6): Optimizable's read its copies look's time, "not yet" here.
  assert.deepEqual(facts("optimizable", optimizable), [
    ["Deletes", "Nothing"],
    ["Last Scan", "12 min ago"],
    ["Auto Care", "On"],
  ]);
});
