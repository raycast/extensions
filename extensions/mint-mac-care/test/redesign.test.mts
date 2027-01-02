import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { launchSelection } from "../src/mint-care.ts";

// The redesign Yukun approved on 2026-11-12 (output/raycast-redesign-2026-11-12/): eight commands, Mac Status as a
// list with each row's Auto Care, Optimize Storage inside Free Disk, Undo inside Mint History.

const src = new URL("../src/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, src), "utf8");
const sources = () =>
  readdirSync(src, { recursive: true })
    .map(String)
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => [name, read(name)] as const);

test("every Auto Care link lands on a Mac Status row", () => {
  const status = read("mint-status.tsx");
  // The ids Mac Status gives its rows, and the ids the other commands' Auto Care… asks for.
  assert.match(status, /id=\{`disk:\$\{row\.bucket\}`\}/);
  assert.match(status, /id="memory"/);
  assert.match(status, /id=\{`folder:\$\{folder\.path\}`\}/);
  assert.equal(launchSelection({ section: "disk", bucket: "optimizable" }), "disk:optimizable");
  assert.equal(launchSelection({ section: "disk", bucket: "rebuildable" }), "disk:rebuildable");
  assert.equal(launchSelection({ section: "memory" }), "memory");
  assert.equal(launchSelection({ section: "folders", folder: "/Users/a/Downloads" }), "folder:/Users/a/Downloads");
  assert.match(read("mint-actions.tsx"), /name: "mint-status"/);
});

test("nothing opens a command that is gone", () => {
  for (const [name, text] of sources()) {
    for (const gone of ["mint-optimize", "mint-autocare", "mint-undo", "mint-trash", "mint-handling", "mint-rules"]) {
      assert.doesNotMatch(text, new RegExp(`name: "${gone}"`), `${name} opens ${gone}`);
    }
  }
});

test("Mac Status cleans nothing: it opens commands and switches Auto Care only", () => {
  const status = read("mint-status.tsx") + read("care-actions.tsx");
  for (const action of ["disk.clean", "disk.optimize", "memory.release", "organize.run", "uninstall.execute"]) {
    assert.doesNotMatch(status, new RegExp(`action: "${action.replace(".", "\\.")}"`), action);
  }
  // Leave out "Auto Care, last 7 days" until Yukun chooses its measure.
  assert.doesNotMatch(status, /title="[^"]*last 7 days/);
  assert.doesNotMatch(status, /title="Freed"/);
});

test("Free Disk is two panes: the Scan row and the buckets on the left, the selected bucket whole on the right (2026-11-23)", () => {
  const scan = read("mint-scan.tsx");
  assert.match(scan, /launchContext\?: FreeDiskLaunch/);
  // Mac Status opens it on the bucket it names; else the Scan row's pane shows first. No search-bar menu: the left
  // pane is the choice of bucket.
  assert.match(scan, /useState<string>\(launch\?\.bucket \?\? SCAN_ROW\)/);
  assert.match(scan, /selectedItemId=\{launch\?\.bucket\}/);
  assert.match(scan, /<List\s+isShowingDetail/);
  assert.doesNotMatch(scan, /List\.Dropdown|function ReviewGroup\(|function rowItem|function stateItem/);
  assert.match(
    scan,
    /<List\.Section title="Scan" subtitle=\{diskLine\(sections, pageFigure\)\}>\s*\{scanItem\(\)\}\s*<\/List\.Section>/,
  );
  // Optimizable and Safe to clean by source, the bucket's own row first; Yours and Keep one row each (2026-12-30).
  assert.match(scan, /\{\[section, \.\.\.sourceSections\(section\)\]\.map\(\(row\) => bucketItem\(row, section\)\)\}/);
  assert.match(
    scan,
    /sections\.filter\(\(section\) => !SPLIT\.includes\(section\.key\)\)\.map\(\(section\) => bucketItem\(section\)\)/,
  );
  // Every row Mint answered: Keep's too, read-only (Show Items… lists it, never ticked).
  assert.match(scan, /bucketsOf\(disk, copiesAnswer, grouped, partition, true\)/);
  assert.match(scan, /sectionsOf\(groups, "all", ticks\)/);
  assert.match(scan, /readOnly=\{action\.kind === "showItems"\}/);
  const choose = scan.slice(scan.indexOf("function ChooseItems("));
  // A row of a read-only list, and a Keep row Mint says stays (Mint 1.2.8), is locked: shown, never ticked.
  assert.match(choose, /const locked = \(entry: Entry\) => readOnly \|\| !canTick\(section\.key, entry\);/);
  const readOnly = choose.slice(
    choose.indexOf("locked(entry) ? ("),
    choose.indexOf(") : (", choose.indexOf("locked(entry) ? (")),
  );
  assert.match(readOnly, /<Action\.ShowInFinder path=\{entry\.path\} \/>/);
  assert.doesNotMatch(readOnly, /toggleTick|tickAll|commit/);
  // ↵ on a bucket cleans its own chosen items; Choose Items… lists them to tick; ⌘⇧T all of them.
  assert.match(scan, /onAction=\{\(\) => free\(\[part\]\)\}/);
  assert.match(scan, /<ChooseItems\s+section=\{section\}\s+feed=\{chooseFeed\.current\}\s+onChange=\{setTicks\}/);
  assert.match(
    scan,
    /setTicks\(\(current\) => tickAll\(key === SCAN_ROW \? "keep" : key, entries, !allTicked, current\)\)/,
  );
  // The right pane opens on the items (2026-11-23): the head and the first rows in one image, the selected bucket's
  // rows (up to `ROWS_DRAWN_MOST` since round 15) and its facts after them, its pages drawn again only when they
  // change, and no Metadata pushing them out of view.
  assert.match(
    scan,
    /rowsMarkdown\(\s*section,\s*marksOf\(section, strike\.struck\),\s*appearance,\s*pageCache\.current,\s*\{\s*icons: rowIcons,\s*head: paneHead\(section, drawn \? undefined : banner\),\s*pages: selectedHere \? undefined : drawn \? 0 : 1,\s*after: selectedHere/,
  );
  assert.doesNotMatch(scan, /metadata=|Detail\.Metadata/);
  assert.doesNotMatch(scan, /Mint would not choose\?/);
});

test("Mint History offers Put It Back on what Mint can still restore", () => {
  const history = read("mint-history.tsx");
  assert.match(history, /action: "undo\.list"/);
  assert.match(history, /action: "undo\.execute"/);
  assert.match(history, /title="Can be put back"/);
});

// Yukun tried the redesign on 2026-11-13 (via the parent's ray develop).
test("Free Disk never scans on open and says what ↵ does without a session", () => {
  const scan = read("mint-scan.tsx");
  // Only a look an earlier opening started is followed on open (2026-11-23); nothing starts one. `looksAgain` only
  // says how long Raycast's own copies stay listed (the hour), never whether to look.
  assert.match(scan, /useState<Look>\(\{ disk: Boolean\(followed\.disk\), copies: Boolean\(followed\.copies\) \}\)/);
  assert.equal(scan.match(/looksAgain\(/g)?.length, 1);
  assert.match(scan, /const hourKept = kept\.current && !looksAgain\(kept\.current\) \? kept\.current : undefined;/);
  const panes = read("free-disk-panes.ts");
  for (const title of ['optimizable: "Optimizable"', 'safeToClean: "Safe to Clean"', 'yours: "Yours"'])
    assert.ok(panes.includes(title), title);
  assert.match(panes, /title: `Scan \$\{SCAN_TITLES\[key\]\}`/);
  assert.match(scan, /onAction=\{\(\) => scanGroup\(key\)\}/);
  // ↵ on a group scans it and stops there: its rows are listed and a second ↵ acts (Yukun, 2026-11-20). Nothing runs a
  // clean, an optimize or a chooser by itself once a Scan answers.
  assert.doesNotMatch(scan, /scanThen|setThen|Scan and (Optimize|Clean|Choose)/);
  // No filler in the pane: the wait notes are gone.
  assert.doesNotMatch(scan, /diskScanWaitNote|optimizeWaitNote|Mint is scanning your whole disk/);
});

test("Free Disk acts on Mint's last Scan without scanning, from a Mint that offers it (1.2.4)", () => {
  const scan = read("mint-scan.tsx");
  // Asked once on open, only from a Mint that lists it; a Scan of Raycast's own sets a late answer aside
  // (`listedSource`), and a Scan starting no longer ends it nor throws its session away (review 12-03 C-F10).
  assert.match(scan, /includes\("surface\.saved\.v1"\)/);
  assert.match(scan, /action: "disk\.saved"/);
  // Not while Raycast's kept answer can be acted on: its Scan within Mint's 14 minutes, with a session left to send
  // (VM walk 3 12-03 W3-DA: a clean leaves it the session Mint gave for the other rows); beside another command's kept
  // Scan, whose Keep Mint listed for no person, it is (round 14, `keptGivesWay`).
  assert.match(scan, /savedRows && \(!openedActs \|\| otherCommandsScan\(opened\)\)/);
  // It is read again, with whether it is acted on, when a clean this opening followed ends (Codex review 12-03 R4-2).
  assert.match(
    scan,
    /const \[openedActs, setOpenedActs\] = useState\(\(\) =>\s*Boolean\(\s*opened &&\s*canActOn\(opened\) &&\s*opened\.data\.disk\.sessionID &&\s*!\(savedRows && mintScannedSince\(/,
  );
  assert.doesNotMatch(scan, /ends\.saved\.current\?\.abort\(\)/);
  assert.match(scan, /if \(parts\.disk\) updateSessions\(\{ kind: "scanStarted" \}\);/);
  // What it listed last is listed at once from the same last-scan.json (2026-11-23), and its session is the one ↵
  // cleans with.
  assert.match(scan, /readKeptSaved<DiskSaved>\(lastScanStamp\(\)\)/);
  assert.match(scan, /const savedAnswer = saved\.data \?\? keptSaved;/);
  assert.match(scan, /updateSessions\(\{ kind: "saved", sessionID: answer, askedAt: result\.askedAt \}\)/);
  assert.match(scan, /source === "scan"\s*\? scanAnswer\s*: source === "saved"\s*\? savedDisk\s*: source === "kept"/);
  assert.match(scan, /const inHand = sessionFor\(source, sessionsRef\.current, keptActs\);/);
  const cli = read("mint-cli.ts");
  assert.match(cli, /language: SURFACE_LANGUAGE/);
  assert.match(cli, /export const SURFACE_LANGUAGE = "en"/);
});

test("↵ on one Free Disk group looks only at that group: Optimizable never rescans the disk", () => {
  const scan = read("mint-scan.tsx");
  assert.match(
    scan,
    /lookAgain\(key === "optimizable" \? \{ disk: false, copies: true \} : \{ disk: true, copies: false \}\)/,
  );
  assert.match(scan, /const rescan = \(\) => lookAgain\(\{ disk: true, copies: true \}\);/);
  assert.match(scan, /execute: look\.disk,/);
  assert.match(scan, /execute: look\.copies/);
  // The copies are presented against the listed answer: Mint's saved one when it is listed, else this Scan, else
  // Mint's saved one, or (no session) Mint's own last Scan.
  assert.match(
    scan,
    /const presentDisk =\s*savedListed \?\? scanAnswer\?\.sessionID \?\? \(saved\.data\?\.available \? saved\.data\.sessionID : undefined\);/,
  );
  assert.match(scan, /\.\.\.\(diskSession \? \{ diskSessionID: diskSession \} : \{\}\)/);
  // The title and the search bar's line come from the same state as the first row (`freeDiskStatus`, whose order the
  // free-disk-list tests prove: a run, a look, Mint's last Scan on its way, a receipt, just finished, the Scan listed,
  // none).
  assert.match(scan, /navigationTitle=\{status\.navigationTitle\}/);
  assert.match(scan, /searchBarPlaceholder=\{status\.placeholder\}/);
});

test("Mint's last Scan time is the Scan's own, and the menu bar's figure is read as Mint writes it", async () => {
  const { parseOpportunity } = await import("../src/mint-saved.ts");
  assert.deepEqual(
    parseOpportunity({ scannedAt: "2026-11-20T08:00:00Z", reclaimableBytes: 5_000_000_000, itemCount: 3 }),
    {
      at: Date.parse("2026-11-20T08:00:00Z"),
      reclaimableBytes: 5_000_000_000,
    },
  );
  assert.equal(parseOpportunity({ scannedAt: "not a date", reclaimableBytes: 1 }), undefined);
  assert.equal(parseOpportunity({ scannedAt: "2026-11-20T08:00:00Z" }), undefined);
  assert.equal(parseOpportunity(undefined), undefined);
  assert.match(read("mint-saved.ts"), /typeof json\.scannedAt === "string" \? Date\.parse\(json\.scannedAt\)/);
});

test("Mint's saved places are named in English by their ids, never in Mint's language", async () => {
  const { placesFromPresentation } = await import("../src/mint-saved.ts");
  const saved = placesFromPresentation({
    scannedAt: "2026-11-13T23:10:00Z",
    tree: [
      { id: "storage:applications", title: "应用程序", decisionBytes: { rebuildable: 5e9, optimizable: 1e9 } },
      { id: "storage:developer", title: "开发者", decisionBytes: { rebuildable: 2e9, clutter: 3e9 } },
      { id: "storage:somethingNew", title: "新的", decisionBytes: { rebuildable: 9e9 } },
    ],
  });
  assert.deepEqual(
    saved?.places.map((place) => [place.title, place.safeToClean, place.optimizable, place.yours]),
    [
      ["Applications", 5e9, 1e9, 0],
      ["Developer", 2e9, 0, 3e9],
    ],
  );
  assert.equal(saved?.scannedAt, "2026-11-13T23:10:00Z");
});

test("Uninstall keeps each app's lookup, records a run before Mint does it, and shows the last one on top", () => {
  const uninstall = read("mint-uninstall.tsx");
  assert.match(uninstall, /readRecent<UninstallScanResponse>\(`uninstall:\$\{app\.path\}`\)/);
  assert.match(uninstall, /Finding everything \$\{app\.name\} left behind…/);
  // Recorded before uninstall.execute, completed after it.
  const recorded = uninstall.indexOf(
    "keepRecent(LAST_UNINSTALL, { at: Date.now(), data: { name: app.name, path: app.path }",
  );
  const executed = uninstall.indexOf('action: "uninstall.execute"');
  assert.ok(recorded > 0 && executed > recorded, "the run is recorded before Mint runs it");
  assert.match(uninstall, /function LastUninstall\(/);
  assert.match(uninstall, /title="Put It Back"/);
});

test("Free Memory lists every app with its own check, Idle chosen first, and quits only what is chosen", () => {
  const memory = read("mint-memory.tsx");
  // No second screen to choose in: the apps are the list.
  assert.doesNotMatch(memory, /function ChooseApps|title="Choose Apps"|Quit All Idle Apps/);
  assert.match(memory, /pile\.apps\.map\(\(app\) => \{/);
  assert.match(memory, /\.find\(\(pile\) => pile\.key === "idle"\)\s*\?\.apps\.filter\(\(app\) => app\.selectable\)/);
  assert.match(memory, /const quitChosen = \(\) => release\(picked\);/);
  assert.match(memory, /shortcut=\{\{ modifiers: \["cmd", "shift"\], key: "x" \}\}/);
});
