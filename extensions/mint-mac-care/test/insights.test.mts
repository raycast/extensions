// Mint Insights (Yukun approved the pictures on 2026-12-30: "开始做"; "让用户一定能 take action…明确地看到那个收掉多少"; then "左
// 1/3 可以进行一些…更细节的 granular 的一些操作"): a list, each row with its picture and one step that carries its amount. Each test calls what the command reads, counts, draws or shows;
// the view is the real one (`src/mint-insights.tsx`, compiled by `view-render-hook.mjs`) with Mint's files in a HOME of
// the test's own.
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { js } from "./free-disk-view.mts";
import { evaluate, valueAfter, viewSource } from "./source-expression.mts";

const HOME = mkdtempSync(join(tmpdir(), "mint-insights-home-"));
process.env.HOME = HOME;
const MINT = join(HOME, "Library", "Application Support", "Mint");
mkdirSync(join(MINT, "memory-care", "outcome"), { recursive: true });
register("./view-render-hook.mjs", import.meta.url);
const stub = (await import("./raycast-view-stub.mjs")) as any;
const model = await import("../src/insights-model.ts");
const figures = await import("../src/insights-figures.ts");
const read = await import("../src/insights-read.ts");
const { textWidth } = await import("../src/mint-visuals.ts");
const { thinWidth } = await import("../src/mint-dots.ts");
const view = (await import("../src/mint-insights.tsx" as string)) as { default: () => any };

const GB = 1e9;
const HOUR = 3_600_000;
const NOW = new Date(2026, 11, 30, 15, 20).getTime();
const VERSION = {
  capabilities: ["surface.v1", "surface.groups.v1", "surface.optimizable.v1", "surface.saved.v1"],
};
const run = (hoursAgo: number, bytes: number, autoCareBucket?: string) => ({
  date: new Date(NOW - hoursAgo * HOUR).toISOString(),
  freedBytes: bytes,
  lossless: autoCareBucket === "optimizable",
  ...(autoCareBucket ? { autoCareBucket } : {}),
});
/** The picture inside a pane's markdown. */
const drawn = (markdown: string) => Buffer.from(/base64,([^?]+)/.exec(markdown)![1], "base64").toString("utf8");
const said = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((match) => match[1]);
const dotsOf = (svg: string) =>
  [...svg.matchAll(/ d="([^"]*)"[^>]*stroke="([^"]*)"/g)].map((match) => ({
    ink: match[2],
    count: (match[1].match(/h1/g) ?? []).length,
  }));
const count = (svg: string, ink: string) =>
  dotsOf(svg)
    .filter((group) => group.ink === ink)
    .reduce((sum, group) => sum + group.count, 0);
const GREEN = "#3DDC84";
const BLUE = "#62A3FF";
const AMBER = "#F5BD45";

test("what came back by itself is Auto Care's own runs, by the hour; the last seven days when the last one had none", () => {
  const history = [
    run(2, 1.2 * GB, "optimizable"),
    run(2, 0.3 * GB, "rebuildable"),
    run(9, 0.4 * GB, "rebuildable"),
    run(1, 9 * GB), // the person's own run
    run(30, 5 * GB, "optimizable"),
    run(200, 7 * GB, "optimizable"),
    { date: "broken", freedBytes: 1, autoCareBucket: "optimizable" },
    null,
  ];
  const day = model.careDay(model.parseCareRuns(history), NOW);
  assert.equal(day.days, 1);
  assert.equal(Math.round(day.bytes / 1e6), 1900);
  assert.deepEqual([day.totals.smaller, day.totals.again, day.totals.yours], [1.2 * GB, 0.7 * GB, 0]);
  assert.equal(day.hours[13].smaller, 1.2 * GB);
  assert.equal(day.hours[6].again, 0.4 * GB);
  assert.deepEqual(day.most, { hour: 13, bytes: 1.5 * GB });
  const week = model.careDay(model.parseCareRuns(history.slice(3)), NOW);
  assert.equal(week.days, 7);
  assert.equal(week.bytes, 5 * GB);
  assert.equal(model.careDay(model.parseCareRuns("broken"), NOW).bytes, 0);
  assert.deepEqual([0, 3, 12, 15].map(model.hourName), ["Midnight", "3 AM", "Noon", "3 PM"]);
});

const dial = (input: object) => drawn(figures.byItselfPicture({ appearance: "dark", now: NOW, ...input } as never));

test("the dial's dots add up to its words, the two ways apart, however much came back", () => {
  for (const scale of [0.02, 1, 40, 900]) {
    const care = model.careDay(
      model.parseCareRuns([run(2, 1.2 * GB * scale, "optimizable"), run(9, 0.7 * GB * scale, "rebuildable")]),
      NOW,
    );
    const svg = dial({ care, ready: { way: "smaller", bytes: 2 * GB, at: NOW - 12 * 60_000 } });
    // One dot more in each colour: its mark in the list.
    const green = count(svg, GREEN) - 1;
    const blue = count(svg, BLUE) - 1;
    assert.ok(green + blue <= 620 && green > 40, `${scale}: ${green} + ${blue}`);
    assert.ok(Math.abs(green / (green + blue) - 1.2 / 1.9) < 0.012, `${scale}`);
    assert.ok(svg.length < 30_000);
  }
});

test("what is ready leads with what its ↵ is about: smaller with nothing deleted, or what apps make again, never a sum", () => {
  const at = NOW - 12 * 60_000;
  const care = model.careDay(
    model.parseCareRuns([run(2, 1.9 * GB, "optimizable"), run(3, 0.6 * GB, "rebuildable")]),
    NOW,
  );
  const none = model.careDay([], NOW);
  const smaller = (ready: object, from = care) => said(dial({ care: from, ready: { way: "smaller", ...ready } }));
  const words = smaller({ bytes: 1.7 * GB, at });
  for (const line of [
    "1.7",
    "GB ready to come back",
    "Nothing is deleted. Scanned 12 min ago.",
    "2.5 GB came back by itself in the last 24 hours.",
    "1.9 GB",
    "Optimized",
    "600 MB",
    "Cleaned",
  ])
    assert.ok(words.includes(line), `${line}: ${words.join(" | ")}`);
  const again = said(dial({ care: none, ready: { way: "again", bytes: 12 * GB, at } }));
  for (const line of [
    "GB safe to clean",
    "Deletes only what your apps make again.",
    "Scanned 12 min ago. ↵ opens the list first.",
  ])
    assert.ok(again.includes(line), `${line}: ${again.join(" | ")}`);
  assert.ok(!again.some((line) => /Nothing is deleted/.test(line)));
  // The dial is what came back by itself, not a part of the figure above it; with none, it says so.
  for (const line of ["Nothing by itself", "in the last 7 days"])
    assert.ok(again.includes(line), `${line}: ${again.join(" | ")}`);
  const cleaned = model.careDay(model.parseCareRuns([run(3, 0.6 * GB, "rebuildable")]), NOW);
  assert.ok(said(dial({ care: cleaned, ready: { way: "again", bytes: 12 * GB, at } })).includes("Cleaned by itself"));
  // Auto Care off: the hourly Scan's figure stands by itself. Being read, not known, and none: no amount is made up.
  assert.ok(smaller({ bytes: 1.7 * GB, at }, none).includes("GB ready to come back"));
  assert.ok(smaller({ reading: true }, none).includes("…"));
  const unknown = smaller({}, none);
  assert.ok(unknown.includes("—") && unknown.includes("Nothing is deleted. ↵ looks first."), unknown.join(" | "));
  assert.ok(smaller({ bytes: 0, at }, none).includes("All back"));
});

test("a group's row says what Auto Care does there, whether it is on, and what it gave back", () => {
  const care = model.careDay(model.parseCareRuns([run(2, 1.9 * GB, "optimizable")]), NOW);
  const on = said(dial({ care, group: { way: "smaller", on: true } }));
  assert.ok(on.includes("GB came back by itself") && on.includes("Files take less space. Nothing is deleted."));
  assert.ok(on.includes("It runs whenever your Mac is idle and plugged in."));
  const off = said(dial({ care: model.careDay([], NOW), group: { way: "again", on: false } }));
  assert.ok(off.includes("Off") && off.includes("Deletes only what your apps make again."));
  assert.ok(off.includes("↵ turns Auto Care on for it."));
  const unread = said(dial({ care: model.careDay([], NOW), group: { way: "again" } }));
  assert.ok(!unread.includes("Off") && !unread.includes("On"), "Mint has not said yet");
});

const agent = (tool: string, title: string, week: number | undefined, back: number, safe: number, kind = "agent") =>
  ({ tool, title, kind, week, back, safe, yours: 0, bytes: 20 * GB, given: 0, files: [], parts: [] }) as any;

test("this week: a row for each AI tool that grew, those with something to get back first, in AI Agents' own figures", () => {
  const agents = [
    agent("claudeCode", "Claude Code", 5 * GB, 0, 2e6),
    agent("codex", "Codex", 4.4 * GB, 2.7 * GB, 1 * GB),
    agent("cursor", "Cursor", 0.6 * GB, 0, 0.2 * GB),
    agent("ollama", "Ollama", 9 * GB, 0, 9 * GB, "models"),
    agent("gemini", "Gemini CLI", undefined, 0, 0),
  ];
  const answer = { at: NOW, weekFrom: NOW - 7 * 24 * HOUR, agents };
  const weeks = model.weeksOf(answer);
  assert.deepEqual(
    weeks.map((week) => [week.tool, week.ready?.way, week.ready?.bytes]),
    [
      ["codex", "smaller", 2.7 * GB],
      ["cursor", "again", 0.2 * GB],
      ["claudeCode", undefined, undefined],
    ],
  );
  assert.equal(Math.round(weeks[0].others / 1e8), 56);
  const svg = drawn(figures.weekPicture(weeks[0], "dark"));
  const words = said(svg);
  for (const line of [
    "GB added this week",
    "2.7 GB can come back from Codex.",
    "nothing deleted",
    "Each circle is 200 MB",
  ])
    assert.ok(words.includes(line), `${line}: ${words.join(" | ")}`);
  // 0.2 GB a circle, twenty dots each: 14 can come back.
  assert.equal(count(svg, GREEN), 14 * 20);
  assert.ok(svg.length < 30_000, `${svg.length}`);
  // Grew with nothing to get back: said, and never as in use.
  assert.ok(
    said(drawn(figures.weekPicture(weeks[2], "dark"))).includes("Nothing to get back from Claude Code right now."),
  );
  assert.deepEqual(model.weeksOf({ ...answer, agents: [agents[3], agents[4]] }), []);
  assert.deepEqual(model.weeksOf({ at: NOW, agents }), [], "one day of records says nothing of a week");
});

test("the circles are within half a circle of each figure and two lines at most, from megabytes to terabytes", () => {
  for (const amounts of [
    [2.7e9, 4.4e9, 2e9],
    [3e7, 1.2e7, 0],
    [9e11, 2e10, 3e12],
    [1e9, 1e9],
  ]) {
    const { unit, counts } = figures.circleCounts(amounts);
    assert.ok(Math.max(...counts) <= 38, `${amounts}`);
    amounts.forEach((bytes, index) => {
      if (bytes >= unit / 2)
        assert.ok(Math.abs(counts[index] * unit - bytes) <= unit / 2, `${bytes}: ${counts[index]} × ${unit}`);
    });
  }
});

const idleApp = (name: string, gb: number, selectable = true) => ({
  id: `id-${name}`,
  name,
  size: gb * GB,
  selectable,
});
const piles = (...apps: object[]) => [{ key: "idle", title: "Idle", color: "", bytes: 0, apps }] as never;

test("memory: a column a day from Mint's record, the idle apps lit, and the watch named only while it runs", () => {
  const days = Object.fromEntries(
    Array.from({ length: 40 }, (_, index) => {
      const date = new Date(2026, 11, 30 - index);
      const name = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map((part) => String(part).padStart(2, "0"))
        .join("-");
      return [name, index === 3 ? { p: false } : { mp: index === 5 ? 0.96 : 0.7 }];
    }),
  );
  const kept = model.memoryDays({ days }, NOW);
  assert.equal(kept.length, 29, "thirty days back, less the one with no reading");
  assert.equal(kept.at(-1)?.day, new Date(2026, 11, 30).getTime());
  assert.deepEqual(model.memoryDays("broken", NOW), []);
  const memory = model.memoryNow(
    { usedBytes: 40 * GB, totalBytes: 64 * GB },
    piles(idleApp("Notes", 0.9), idleApp("Preview", 1.5), idleApp("Kept", 3, false)),
  )!;
  assert.deepEqual(
    memory.idle.apps.map((app) => app.name),
    ["Preview", "Notes"],
    "largest first, without one Mint leaves running",
  );
  const svg = drawn(figures.memoryPicture({ days: kept, memory, watches: true, appearance: "dark" }));
  const words = said(svg);
  for (const line of ["GB held by 2 idle apps", "40.0 GB of 64 GB in use.", "Dec 25, 96%", "Now"])
    assert.ok(words.includes(line), `${line}: ${words.join(" | ")}`);
  assert.ok(words.includes("Mint speaks up before an app takes it all."));
  // 288 dots are the whole memory: 2.4 of 64 GB is 11 of them.
  assert.equal(count(svg, AMBER), 11);
  assert.ok(svg.length < 30_000, `${svg.length}`);
  assert.ok(
    !said(drawn(figures.memoryPicture({ days: kept, memory, watches: false, appearance: "light" }))).some((line) =>
      /speaks up/.test(line),
    ),
  );
  // No idle app: the memory in use is said once (the walk of 12-31: "8.5 GB in use", then "8.5 GB of 17.2 GB in use.").
  const quiet = model.memoryNow({ usedBytes: 8.5 * GB, totalBytes: 17.2 * GB }, piles())!;
  const once = said(drawn(figures.memoryPicture({ days: kept, memory: quiet, watches: false, appearance: "dark" })));
  assert.ok(once.includes("GB of 17.2 GB in use"), once.join(" | "));
  assert.equal(once.filter((line) => /in use/.test(line)).length, 1);
  // Mint has not answered yet: the record's highest day, said as that and not as what is in use now.
  const waiting = said(
    drawn(figures.memoryPicture({ days: kept, memory: undefined, watches: false, appearance: "dark" })),
  );
  assert.ok(
    waiting.some((line) => line.endsWith("in use at its highest")),
    waiting.join(" | "),
  );
  // Beside it, not over it (the walk saw "89%" under its words): 1.87 of the size wide in macOS's own font.
  assert.ok(thinWidth("89%", 56) > 1.8 * 56);
  // One app: 720 dots are the whole memory, and its own are lit beside the other idle ones.
  const own = drawn(figures.idleAppPicture(memory.idle.apps[0], memory, "dark"));
  assert.ok(said(own).includes("GB held by Preview"));
  const amber = [...own.matchAll(/ d="([^"]*)"[^>]*stroke="#F5BD45"( stroke-opacity)?/g)].map((match) => [
    Boolean(match[2]),
    match[1].match(/h1/g)!.length,
  ]);
  assert.deepEqual(amber.slice(0, 2), [
    [true, 10],
    [false, 17],
  ]);
  assert.equal(model.memoryNow({ usedBytes: null, totalBytes: 1 }, []), undefined);
  const on = { exhaustion: true, mode: "ask" };
  assert.equal(model.guardWatches(on, { aliveMs: NOW - 60_000 }, NOW), true);
  assert.equal(model.guardWatches(on, { aliveMs: NOW - HOUR }, NOW), false, "Mint is not running");
  assert.equal(model.guardWatches({ ...on, mode: "off" }, { aliveMs: NOW }, NOW), false);
  assert.equal(model.guardWatches(undefined, undefined, NOW), false);
});

/** A stand-in mint-cli that answers `disk.saved` with `answer`, or fails with mint-cli's busy exit. */
function standIn(answer: object | undefined): string {
  const path = join(mkdtempSync(join(tmpdir(), "mint-insights-cli-")), "mint-cli");
  writeFileSync(
    path,
    `#!${process.execPath}\n` +
      (answer
        ? `process.stdout.write(${JSON.stringify(JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action: "disk.saved", ok: true, ...answer }))});`
        : `process.stderr.write("busy"); process.exit(5);`),
  );
  chmodSync(path, 0o755);
  return path;
}
/** The stand-ins are unsigned scripts: checked as signed. */
const signed = async () => true;

test("what is ready is Free Disk's figures, each group its own: Mint's last Scan, asked once and kept; not known when Mint does not answer", async () => {
  const savedAt = new Date(Date.now() - 20 * 60_000).toISOString();
  writeFileSync(join(MINT, "last-scan.json"), JSON.stringify({ savedAt }));
  const rows = [
    {
      id: "1",
      label: "Xcode DerivedData",
      path: "/Users/y/Library/Developer/Xcode/DerivedData",
      sizeBytes: 4.6 * GB,
      defaultSelected: true,
      tier: "recommended",
      group: "rebuildable",
    },
    {
      id: "2",
      label: "film.mov",
      path: "/Users/y/film.mov",
      sizeBytes: 9 * GB,
      defaultSelected: false,
      tier: "needs-review",
      group: "clutter",
    },
  ];
  // A read that fails says nothing of that group, never 0.
  assert.equal((await read.readReady(standIn(undefined), VERSION as never, undefined, signed)).again, undefined);
  const cli = standIn({
    available: true,
    savedAt,
    sessionID: "S",
    sections: [{ id: "a", title: "Caches", items: rows }],
  });
  const ready = await read.readReady(cli, VERSION as never, undefined, signed);
  assert.equal(ready.again, 4.6 * GB, "Yours is never counted");
  assert.equal(ready.smaller, undefined, "copies were not looked at: no figure is made up");
  assert.ok(ready.againAt && Date.now() - ready.againAt < HOUR);
  // Kept for this Scan: Mint is not asked again (this one would fail).
  assert.equal((await read.readReady(standIn(undefined), VERSION as never, undefined, signed)).again, 4.6 * GB);
});

test("what an Optimize left is the figure until Mint looks at copies again, and never over a newer Disk page", async () => {
  const { optimizableFigure, pageOptimizable } = await import("../src/recent-answer.ts");
  const ran = NOW - HOUR;
  const left = { bytes: 13.7 * GB, at: ran };
  assert.deepEqual(optimizableFigure({ bytes: 11.9 * GB, at: ran - HOUR }, left), { ...left, left: true });
  assert.deepEqual(optimizableFigure(undefined, left), { ...left, left: true });
  const page = { bytes: 2 * GB, at: ran + HOUR / 2 };
  assert.deepEqual(optimizableFigure(page, left), page);
  assert.deepEqual(optimizableFigure(page, undefined), page);
  const figure = optimizableFigure(undefined, left);
  assert.equal(pageOptimizable(figure.bytes, figure.at, ran - 60_000), 13.7 * GB);
  assert.equal(pageOptimizable(figure.bytes, figure.at, ran + HOUR / 2), undefined, "Mint has looked since");
});

test("the records are read from Mint's folder, and one that is missing or half written leaves its part out", async () => {
  const folder = mkdtempSync(join(tmpdir(), "mint-insights-files-"));
  assert.deepEqual(await read.readCareRuns(folder), []);
  assert.deepEqual(await read.readMemoryRecord(NOW, folder), { days: [], watches: false });
  writeFileSync(join(folder, "disk-clean-history.json"), JSON.stringify([run(2, GB, "optimizable")]));
  writeFileSync(join(folder, "care-days.json"), '{"days": {"2026-12-29"');
  assert.equal((await read.readCareRuns(folder)).length, 1);
  assert.deepEqual((await read.readMemoryRecord(NOW, folder)).days, []);
});

type Reads = {
  ready?: object;
  care?: unknown[];
  agents?: unknown;
  memory?: unknown;
  plans?: object;
  /** Reads that ended with an error, or are under way, in place of their answers. */
  whole?: { agents?: object; memory?: object; plans?: object };
};
/** The command's list, drawn once with these reads (in the order the view makes them). */
function opened({ ready, care = [], agents, memory, plans, whole = {} }: Reads) {
  stub.newRender();
  stub.scene.version = VERSION;
  stub.scene.reads = {
    usePromise: [
      { data: model.parseCareRuns(care) },
      ready,
      whole.agents ?? { data: agents },
      {},
      whole.memory ?? { data: memory },
    ],
    useCachedPromise: [whole.plans ?? { data: plans }],
  };
  const root = view.default();
  return root.type(root.props);
}
const flat = (node: any): any[] => {
  if (Array.isArray(node)) return node.flatMap(flat);
  if (!node || typeof node !== "object") return [];
  return [node, ...flat(node.props?.children)];
};
const rowsOf = (list: any) =>
  flat(list.props.children)
    .filter((node) => node.type?.name === "List.Item")
    .map((node) => node.props);
/** A row's actions in order: an Action by its title, Auto Care's switch by its group. */
const steps = (row: any) =>
  flat(row.actions)
    .filter((node) => ["Action", "DiskCareToggle", "LockedCareAction"].includes(node.type?.name))
    .map((node) =>
      node.type.name === "Action"
        ? node.props.title
        : node.type.name === "DiskCareToggle"
          ? `switch ${node.props.row.bucket}`
          : "plan page",
    );

test("every row has its own step on ↵ with its amount, and ⌘↵ only ever opens a page", () => {
  const care = [{ ...run(0, 1.9 * GB, "optimizable"), date: new Date(Date.now() - HOUR).toISOString() }];
  const app = (name: string, bytes: number) => ({
    id: `id-${name}`,
    name,
    bytes,
    selectable: true,
    defaultSelected: true,
    pile: "idle",
  });
  const list = opened({
    ready: { data: { smaller: 1.7 * GB, again: 0.8 * GB, at: Date.now(), againAt: Date.now() } },
    care,
    plans: { automationAllowed: true, tasks: [] },
    agents: {
      at: NOW,
      weekFrom: NOW - 7 * 24 * HOUR,
      agents: [agent("codex", "Codex", 4.4 * GB, 2.7 * GB, 0), agent("cursor", "Cursor", 0.6 * GB, 0, 0)],
    },
    memory: { usedBytes: 40 * GB, totalBytes: 64 * GB, items: [app("Preview", 1.5 * GB), app("Notes", 0.9 * GB)] },
  });
  const rows = rowsOf(list);
  assert.deepEqual(
    rows.map((row) => [row.title, steps(row)[0]]),
    [
      // Nothing deleted, at once; what apps make again only through Free Disk's list, which asks first.
      ["Optimizable", "Get Back 1.7 GB"],
      ["Safe to clean", "Clean 800 MB…"],
      ["Optimizable", "switch optimizable"],
      ["Safe to clean", "switch rebuildable"],
      ["Codex", "Optimize Codex, 2.7 GB…"],
      ["Cursor", "Open Cursor"],
      ["All Idle Apps", "Quit 2 Idle Apps, Free 2.4 GB…"],
      ["Preview", "Quit Preview, Free 1.5 GB…"],
      ["Notes", "Quit Notes, Free 900 MB…"],
    ],
  );
  for (const row of rows) {
    assert.match(steps(row)[1], /^Open (Free Disk|Mint)$/, row.title);
    assert.match(row.detail.props.markdown, /^!\[[^\]]+\]\(data:image\/svg/, row.title);
  }
  assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
  const whole = rows.reduce((sum, row) => sum + row.detail.props.markdown.length, 0);
  assert.ok(whole < 250_000, `${whole}`);
});

test("Auto Care already on: ↵ gets the space back now and never turns it off, ⌘↵ still only opens a page", () => {
  const on = (bucket: string) => ({
    taskType: "cleanup",
    diskCareBucket: bucket,
    diskCareScope: { chips: ["*"], minimumAgeDays: 0 },
    enabled: true,
    scheduleFrequency: "hourly",
    scheduleTimeMinutes: 420,
  });
  const plans = { automationAllowed: true, tasks: [on("optimizable"), on("rebuildable")] };
  const rowsAt = (ready: object) =>
    rowsOf(opened({ ready: { data: ready }, plans })).filter((row) => !/^ready/.test(row.id));
  const both = rowsAt({ smaller: 1.7 * GB, again: 0.8 * GB, at: Date.now(), againAt: Date.now() });
  assert.deepEqual(both.map(steps).slice(0, 2), [
    ["Get Back 1.7 GB", "Open Free Disk", "Open Mint", "switch optimizable"],
    ["Clean 800 MB…", "Open Free Disk", "Open Mint", "switch rebuildable"],
  ]);
  // Nothing to take now: both keys open a page, and the switch stays behind them.
  const none = rowsAt({ smaller: 0, again: 0 });
  for (const row of none.slice(0, 2)) assert.deepEqual(steps(row).slice(0, 2), ["Open Free Disk", "Open Mint"]);
});

test("what Mint has not said is not made up, and a plan without Auto Care leads to the plan page", () => {
  const first = (reads: Reads) => steps(rowsOf(opened(reads))[0])[0];
  assert.equal(first({ ready: { data: undefined, isLoading: true } }), "Get Back Space");
  assert.equal(first({ ready: { data: { smaller: 0, again: 3 * GB } } }), "Open Free Disk");
  // Auto Care not read yet: no tag says Off, and nothing can be switched.
  const unread = rowsOf(opened({ ready: {} }))[1];
  assert.equal(unread.accessories, undefined);
  assert.deepEqual(steps(unread), ["Open Free Disk", "Open Mint"]);
  assert.equal(steps(rowsOf(opened({ ready: {}, plans: { automationAllowed: false, tasks: [] } }))[1])[0], "plan page");
});

test("a part that could not be read says so in its own place, and ↵ asks for it again (Raycast's review of #36375)", async () => {
  const asked: string[] = [];
  const failed = (name: string, message: string) => ({
    error: new Error(message),
    isLoading: false,
    revalidate: () => asked.push(name),
  });
  const whole = {
    plans: failed("plans", "Mint's settings could not be read"),
    agents: failed("agents", "EACCES: permission denied"),
    memory: failed("memory", "Mint said no"),
  };
  const ready = { data: { smaller: 1.7 * GB, at: Date.now() }, revalidate: () => asked.push("ready") };
  stub.scene.toasts.length = 0;
  const rows = rowsOf(opened({ ready, whole }));
  assert.deepEqual(
    rows.filter((row) => /-failed$/.test(row.id)).map((row) => [row.id, row.title, ...steps(row)]),
    [
      ["care-failed", "Auto Care not loaded yet", "Try Again", "Open Mint"],
      ["agents-failed", "Not measured yet", "Try Again", "Open Mint"],
      ["memory-failed", "Memory not loaded yet", "Try Again", "Open Mint"],
    ],
  );
  // No group row that looks as if Auto Care were still being read, and what was read stays.
  assert.ok(!rows.some((row) => ["optimizable", "rebuildable", "clutter"].includes(row.id)));
  assert.deepEqual(steps(rows[0])[0], "Get Back 1.7 GB");
  for (const row of rows.filter((one) => /-failed$/.test(one.id))) {
    // The whole title shows: about 29 letters fit beside the pane, and a tag would cut it (the VM walk of 2027-01-01).
    assert.ok(row.title.length <= 29, row.title);
    assert.equal(row.accessories, undefined);
    // One press reads every part again, whichever row it was on.
    asked.length = 0;
    flat(row.actions)
      .find((node) => node.props?.title === "Try Again")
      .props.onAction();
    assert.deepEqual(asked, ["ready", "plans", "agents", "memory"]);
  }
  assert.match(rows.find((row) => row.id === "memory-failed").detail.props.markdown, /Mint said no/);

  // One toast for the opening, in Mint's words and with Retry, however many reads failed.
  const calls = [stub.scene.all.useCachedPromise[0], stub.scene.all.usePromise[2], stub.scene.all.usePromise[4]];
  for (const call of calls) call.options.onError(new Error("Mint said no"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(
    stub.scene.toasts.map((toast: any) => [toast.title, toast.message, toast.primaryAction.title]),
    [["Auto Care not loaded yet", "Mint said no", "Retry"]],
  );

  // Out of time: the approved line. Still asking: no failure yet. Kept from before: its rows stay.
  const busy = rowsOf(opened({ ready, whole: { memory: failed("memory", "") } })).find(
    (row) => row.id === "memory-failed",
  );
  assert.match(busy.detail.props.markdown, /Your Mac is busy right now\. Try again in a moment\./);
  const asking = { data: undefined, isLoading: true };
  const quiet = (reads: Reads) => !rowsOf(opened(reads)).some((row) => /-failed$/.test(row.id));
  assert.ok(quiet({ ready, whole: { plans: asking, agents: asking, memory: asking } }));
  const plans = { ...failed("plans", "x"), data: { automationAllowed: true, tasks: [] } };
  assert.ok(quiet({ ready, whole: { plans } }));
  // The AI tools' read ends without an error when the disk was too slow every time and nothing was kept: said here too.
  assert.match(viewSource("mint-insights.tsx"), /await readAgentsPatiently\(\{[^]*?if \(!read\) throw new Error/);
});

test("no page says what Mint or the Mac could not do: a phrase names the thing and how it stands (Yukun, 2027-01-01)", () => {
  // Whether a download or a copy of Mint is genuine is said outright: those words are for the person's safety.
  // `mint-blocker.ts` holds mint-cli's own sentences, to recognize them; its pages have their own words.
  const outright = /signature|verified|installer|verify/;
  const src = new URL("../src/", import.meta.url);
  const found = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && file !== "mint-blocker.ts")
    .flatMap((file) =>
      readFileSync(new URL(file, src), "utf8")
        .split("\n")
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
        .flatMap((line) => line.match(/"[^"]*"|`[^`]*`/g) ?? [])
        .filter((words) => /could ?n[o']t|did ?n[o']t answer/i.test(words) && !outright.test(words))
        .map((words) => `${file}: ${words}`),
    );
  assert.deepEqual(found, []);
});

test("↵ on what is ready runs Optimizable alone, and what apps make again opens Free Disk on that group", () => {
  const source = viewSource("mint-insights.tsx");
  // The command's own press, which can send no clean (`get-back-space.test.mts`).
  assert.deepEqual(source.match(/getBackSpace\([^)]*\)/g), ["getBackSpace()"]);
  assert.match(source, /openCommand\("mint-scan", "Free Disk", \{ bucket: "safeToClean" \}\)/);
});

test("Free Memory opened for one app starts with that one chosen, and with none when it has quit", () => {
  const source = viewSource("mint-memory.tsx");
  const expression = valueAfter(source, "const ids = new Set(everyApp", "setChosen((current) =>", /,?\n\s*\);/);
  assert.ok(expression.includes("only"), expression);
  const choose = (only: string | undefined, ids: string[]) =>
    [
      ...evaluate<Set<string>>(js(`(${expression})`), {
        touched: { current: false },
        current: new Set(),
        only,
        ids: new Set(ids),
        piles: [{ key: "idle", apps: ids.map((id) => ({ id, selectable: true })) }],
      }),
    ].sort();
  assert.deepEqual(choose(undefined, ["a", "b"]), ["a", "b"]);
  assert.deepEqual(choose("b", ["a", "b"]), ["b"]);
  assert.deepEqual(choose("gone", ["a", "b"]), []);
});

// The walk of 2026-12-31 in Raycast itself (`/Volumes/MintVMs/runs/raycast-store-1231a`).

test("no words of the dial end under Raycast's action bar: below y 343 they stop before x 187", () => {
  const at = NOW - HOUR;
  const most = model.careDay(model.parseCareRuns([run(3, 888.8 * GB, "optimizable")]), NOW);
  for (const care of [model.careDay([], NOW), most])
    for (const input of [
      { care, ready: { way: "smaller", bytes: 5.5 * GB, at } },
      { care, group: { way: "again", on: false } },
    ])
      for (const match of dial(input).matchAll(/<text x="([\d.-]+)" y="([\d.]+)"([^>]*)>([^<]*)</g)) {
        const [, x, y, rest, text] = match;
        const size = Number(/font-size="([\d.]+)"/.exec(rest)?.[1]);
        if (Number(y) > 343) assert.ok(Number(x) + textWidth(text, size) < 187, `${text} at ${x}, ${y}`);
      }
});

test("a Scan past its day stays listed with its age, as in Free Disk and Mac Status, never as nothing known", async () => {
  const file = join(HOME, "Library", "Caches", "com.app.one");
  mkdirSync(file, { recursive: true });
  const savedAt = new Date(Date.now() - 7 * 24 * HOUR).toISOString();
  const row = { id: "1", label: "App caches", path: file, sizeBytes: 8.4 * GB, maxRecommendedAction: "trash" };
  writeFileSync(join(MINT, "last-scan.json"), JSON.stringify({ savedAt, result: { items: [row] } }));
  const ready = await read.readReady(standIn({ available: false }), VERSION as never, undefined, signed);
  assert.equal(ready.again, 8.4 * GB);
  assert.equal(ready.againAt, Date.parse(savedAt));
  const words = said(
    dial({ care: model.careDay([], NOW), ready: { way: "again", bytes: ready.again, at: NOW - 7 * 24 * HOUR } }),
  );
  assert.ok(words.includes("Scanned 7 days ago. ↵ opens the list first."), words.join(" | "));
});

test("after ↵ the row says what came back and what is left, until Mint has looked again", () => {
  const at = NOW - HOUR;
  const end = { at: NOW, bytes: 1.2 * GB, left: 4.3 * GB, held: true };
  assert.deepEqual(model.afterGetBack({ smaller: 5.5 * GB, at }, undefined), { smaller: 5.5 * GB, at, held: false });
  assert.deepEqual(model.afterGetBack({ at }, end), { smaller: 4.3 * GB, at: NOW, back: 1.2 * GB, held: true });
  assert.deepEqual(model.afterGetBack({ smaller: 4.1 * GB, at: NOW + 1 }, end), {
    smaller: 4.1 * GB,
    at: NOW + 1,
    held: false,
  });
  // The week refused it whole: nothing came back, and no amount is said to have.
  assert.equal(model.afterGetBack({ at }, { ...end, bytes: 0 }).back, undefined);
  const care = model.careDay([], NOW);
  const part = said(dial({ care, ready: { way: "smaller", bytes: 4.3 * GB, back: 1.2 * GB, at } }));
  for (const line of ["4.3", "GB ready to come back", "1.2 GB is back. Nothing was deleted."])
    assert.ok(part.includes(line), `${line}: ${part.join(" | ")}`);
  const whole = said(dial({ care, ready: { way: "smaller", bytes: 0, back: 5.5 * GB, at } }));
  for (const line of ["5.5", "GB back", "Nothing was deleted."])
    assert.ok(whole.includes(line), `${line}: ${whole.join(" | ")}`);
  // Where the week stopped it, ↵ is the plan page, not the same press again.
  const source = viewSource("mint-insights.tsx");
  assert.match(source, /held \? \([\s\S]{0,160}title="Go Unlimited"[^\n]*wall\.held\(smaller\)/);
  assert.match(source, /if \(end\?\.held\) wall\.held\(end\.left\)/);
});
