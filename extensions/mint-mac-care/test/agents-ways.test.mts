// AI Agents by how the space comes back (2026-12-24, Yukun: "就按这版做"): which rows of Mint's Scan go in which way, the
// field the pane draws, the dots of a run, and what ↵ and ⌃X send to Mint. Rows are shaped as Mint 1.2.11 writes them.
import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  agentStats,
  agentsAnswer,
  agentsTotal,
  parseClaims,
  parseOffer,
  readyLeads,
  isOldRead,
  widgetEmpty,
} from "../src/agents-model.ts";
import type { Agent, LiveTool } from "../src/agents-model.ts";
import {
  NOTHING_CAME,
  agentAfter,
  agentPane,
  cameAfter,
  cleanTitle,
  filePane,
  heldBack,
  isChosen,
  linesOf,
  nextDots,
  nextStep,
  runDots,
  settledDots,
  waysPresent,
  waysShown,
  withInside,
} from "../src/agents-pane.ts";
import type { Came, Motion, PaneState } from "../src/agents-pane.ts";
import {
  canChoose,
  commonFolder,
  fileWords,
  keepLine,
  rowFacts,
  rowTitle,
  safeLine,
  yoursLine,
} from "../src/agents-rows.ts";
import type { AgentFile } from "../src/agents-rows.ts";
import { windowWords } from "../src/growth-parts.ts";
import { formatCompact } from "../src/mint-cli.ts";
import {
  FIELD_COLUMNS,
  FIELD_ROWS,
  PANE_ROOM,
  PANE_WIDTH,
  agentFieldSVG,
  lineFits,
  wayDotsIcon,
} from "../src/mint-visuals.ts";

register("./raycast-api-hook.mjs", import.meta.url);
const { clearFiles, endedTitle, identityOf, inTrash, lookInTrash, removalEnded, removedFromTrash, saidOf } =
  await import("../src/agents-run.ts");
const { Cache } = (await import("./raycast-api-stub.mjs")) as unknown as {
  Cache: new (options: { namespace: string }) => { clear: () => void };
};
const forget = () => ["mint-agents", "mint-recent"].forEach((namespace) => new Cache({ namespace }).clear());

const HOME = "/Users/person";
const MB = 1e6;
const GB = 1e9;
const NOW = new Date(2026, 11, 24, 9, 0).getTime();

const tool = (root: string, parts: Record<string, number>, more?: LiveTool["more"]): LiveTool => ({
  bytes: Object.values(parts).reduce((sum, bytes) => sum + bytes, 0),
  folder: `${HOME}/${root}`,
  parts: Object.entries(parts).map(([name, bytes]) => ({ name, bytes, path: `${HOME}/${root}/${name}` })),
  more,
});
const row = (fields: Record<string, unknown>) => ({
  category: "agent-data",
  maxRecommendedAction: "review",
  ...fields,
});
const worktree = (name: string, bytes: number, matchReason: string, sourceDisplayName = "Claude Code") =>
  row({
    id: name,
    path: `${HOME}/github/app/.claude/worktrees/${name}`,
    label: `${name} — ${sourceDisplayName} worktree of app · no uncommitted changes · changed 29 days ago`,
    sizeBytes: bytes,
    matchReason,
    sourceDisplayName,
  });
const SCAN = {
  savedAt: new Date(NOW - 3_600_000).toISOString(),
  result: {
    items: [
      worktree("old-one", 4 * GB, "agent-worktree"),
      worktree("old-two", 1 * GB, "agent-worktree-restorable"),
      worktree("finished", 20 * MB, "agent-worktree-finished"),
      // Git's own worktree: no AI tool made it.
      {
        ...worktree("plain-git", 9 * GB, "agent-worktree", "Git"),
        path: `${HOME}/github/.app-worktrees/plain-git`,
      },
      worktree("gone", 7 * GB, "agent-worktree"),
      ...[1, 2, 3].map((n) =>
        row({
          id: `talk-${n}`,
          path: `${HOME}/.claude/projects/p/${n}.jsonl`,
          label: `Conversation ${n}`,
          sizeBytes: 100 * MB,
          matchReason: "conversation-pictures",
          sourceDisplayName: "Claude Code",
        }),
      ),
      row({
        id: "vm",
        path: `${HOME}/Library/Application Support/Claude/vm_bundles/claudevm.bundle`,
        label: "Claude — Cowork VM · free until you use Cowork again · your chats stay",
        sizeBytes: 7 * GB,
        matchReason: "app-redownloadable-data",
        sourceDisplayName: "Claude",
      }),
      row({
        id: "codex-cache",
        path: `${HOME}/.cache/codex-runtimes/codex-primary-runtime`,
        label: "Codex runtime cache",
        sizeBytes: 1.2 * GB,
        maxRecommendedAction: "trash",
        sourceDisplayName: "Codex",
      }),
      row({ id: "movie", path: `${HOME}/Movies/a.mov`, label: "a.mov", sizeBytes: 5 * GB, sourceDisplayName: "" }),
    ],
    reportOnlyItems: [
      worktree("busy-1", 2 * GB, "agent-worktree-in-use"),
      worktree("busy-2", 1 * GB, "agent-worktree-in-use"),
    ].map((item) => ({ ...item, maxRecommendedAction: "protected" })),
  },
};
const answerOf = (extra: Partial<Parameters<typeof agentsAnswer>[0]> = {}) =>
  agentsAnswer({
    home: HOME,
    live: {
      at: NOW,
      tools: {
        claudeCode: tool(".claude", { projects: 2 * GB, plugins: 100 * MB }),
        claudeDesktop: tool("Library/Application Support/Claude", { vm_bundles: 7 * GB, "claude-code": 1 * GB }),
        codex: tool(".codex", { sessions: 6 * GB, archived_sessions: 1 * GB, plugins: 200 * MB }, [
          { name: "codex-runtimes", bytes: 1.3 * GB, path: `${HOME}/.cache/codex-runtimes` },
        ]),
      },
    },
    claims: parseClaims(SCAN, HOME),
    present: (path) => !path.endsWith("/gone"),
    ...extra,
  })!;
const one = (answer: ReturnType<typeof answerOf>, name: string) => answer.agents.find((agent) => agent.tool === name)!;
const near = (value: number, wanted: number) => assert.ok(Math.abs(value - wanted) < 1, `${value} is not ${wanted}`);

test("worktrees an agent left count under it: yours, finished ones safe, the ones in use kept as one line", () => {
  const claude = one(answerOf(), "claudeCode");
  // Its own folders, the five worktrees that are there, and neither Git's own nor the one that is gone.
  near(claude.bytes, 2.1 * GB + 4 * GB + 1 * GB + 20 * MB + 3 * GB);
  near(claude.safe, 20 * MB);
  near(claude.yours, 5 * GB + 300 * MB);
  assert.deepEqual(
    claude.files.map(({ way, kind, title, count }) => [way, kind, title, count]),
    [
      ["yours", "worktree", "old-one", undefined],
      ["keep", "inUse", "2 worktrees in use", 2],
      ["yours", "worktree", "old-two", undefined],
      ["yours", "pictures", "Conversation pictures", 3],
      ["safeToClean", "finished", "finished", undefined],
    ],
  );
  const { keep } = waysShown(claude);
  near(keep, 2.1 * GB - 300 * MB + 3 * GB);
  // What stays, less the pictures inside it.
  near(claude.parts.find((part) => part.title === "Conversations")!.bytes, 1.7 * GB);
  assert.equal(answerOf().scanAt, NOW - 3_600_000);
});

test("a cache outside a tool's folders, a virtual machine and archived conversations each go their own way", () => {
  const answer = answerOf();
  const codex = one(answer, "codex");
  near(codex.bytes, 7.2 * GB + 1.3 * GB);
  near(codex.safe, 1.2 * GB);
  assert.deepEqual(
    codex.files.map(({ way, kind, title }) => [way, kind, title]),
    [
      ["safeToClean", "cache", "Codex runtime cache"],
      ["yours", "archive", "Archived conversations"],
    ],
  );
  const desktop = one(answer, "claudeDesktop");
  assert.deepEqual(
    desktop.files.map(({ kind, title, bytes }) => [kind, title, bytes]),
    [["machine", "Cowork virtual machine", 7 * GB]],
  );
  assert.deepEqual(
    desktop.parts.map((part) => part.title),
    ["Its own Claude Code"],
  );
});

test("one worktree in use is spoken of as one", () => {
  const inUse = (count: number) =>
    fileWords({ way: "keep", kind: "inUse", title: "", path: "", bytes: 1, count }, "Claude Code");
  assert.equal(inUse(1).know, "A copy of your project Claude Code works in.");
  assert.equal(inUse(1).then.text, "Locked or in use. Mint leaves it alone.");
  assert.equal(inUse(3).know, "3 copies of your projects Claude Code works in.");
  assert.equal(inUse(3).then.text, "Locked or in use. Mint leaves them alone.");
});

test("without Mint a tool is what it is made of, every byte named, whatever an older Scan said", () => {
  // VM walk 11: Mint gone, Claude Desktop's 2.0 GB was explained by one row of 377 MB, beside "nothing to get back".
  const offer = parseOffer(
    {
      scannedAt: new Date(NOW).toISOString(),
      compressions: [{ path: `${HOME}/.codex/sessions/a`, savingBytes: 1 * GB }],
    },
    HOME,
  );
  const answer = answerOf({ mint: false, offer });
  assert.equal(answer.offerAt, undefined);
  assert.equal(answer.scanAt, undefined);
  for (const entry of answer.agents) {
    assert.deepEqual([entry.back, entry.safe, entry.yours, entry.given, entry.files], [0, 0, 0, 0, []]);
    near(
      entry.parts.reduce((sum, part) => sum + part.bytes, 0),
      entry.bytes,
    );
    assert.equal(agentPane(entry, { appearance: "dark", size: formatCompact }).aside, undefined);
  }
  assert.deepEqual(
    one(answer, "claudeDesktop").parts.map((part) => part.title),
    ["Virtual machine", "Its own Claude Code"],
  );
  assert.deepEqual(
    one(answer, "codex").parts.map((part) => part.title),
    ["Conversations", "Runtime cache", "Archived conversations", "Plugins"],
  );
});

test("no byte is in two ways, whatever Mint's Scan and the disk disagree on", () => {
  const saving = (path: string, bytes: number) => ({ path, savingBytes: bytes });
  const offer = parseOffer(
    {
      scannedAt: new Date(NOW - 3_600_000).toISOString(),
      compressions: [
        saving(`${HOME}/.codex/sessions/a.jsonl`, 5 * GB),
        saving(`${HOME}/.codex/archived_sessions/b.jsonl`, 400 * MB),
        saving(`${HOME}/.claude/projects/p/1.jsonl`, 60 * MB),
      ],
    },
    HOME,
  );
  const answer = answerOf({ offer });
  for (const agent of answer.agents) {
    const ways = waysShown(agent);
    near(ways.optimizable + ways.safeToClean + ways.yours + ways.keep, agent.bytes);
    const listed = agent.files.reduce((sum, file) => sum + file.bytes, 0);
    const parts = agent.parts.reduce((sum, part) => sum + part.bytes, 0);
    assert.ok(listed + parts + agent.back <= agent.bytes + 1, `${agent.title} lists more than it keeps`);
    assert.ok(agent.files.every((file) => file.bytes >= 0));
  }
  // The archive is hers less what Optimize would take of it with nothing deleted.
  near(one(answer, "codex").files.find((file) => file.kind === "archive")!.bytes, 600 * MB);
  // A folder that shrank since the Scan holds no more than it holds.
  const shrunk = answerOf({
    live: {
      at: NOW,
      tools: {
        claudeDesktop: tool("Library/Application Support/Claude", { vm_bundles: 1 * GB, "claude-code": 1 * GB }),
      },
    },
  });
  assert.ok(one(shrunk, "claudeDesktop").yours <= 2 * GB);
});

test("a row's name and facts are Mint's own words, without where it is or an em dash", () => {
  const label =
    "reels-1124 — Claude Code worktree of Mint · no uncommitted changes · 4 ignored files only here (out/, …) · changed 29 days ago";
  assert.equal(rowTitle(label, "/x/reels-1124", "worktree"), "reels-1124");
  assert.equal(rowFacts(label), "No uncommitted changes. 4 ignored files only here (out/, …). Changed 29 days ago.");
  assert.equal(rowTitle("Claude shared dictionary cache · eng", "/x/y", "cache"), "Claude shared dictionary cache");
  assert.equal(rowTitle("", "/x/y", "cache"), "y");
  assert.equal(rowFacts("Codex runtime cache"), "");
  assert.equal(commonFolder(["/a/b/c", "/a/b/d/e", "/a/b/f"]), "/a/b");
  assert.equal(commonFolder(["/a/b/c"]), "/a/b");
});

test("what a build made in an agent's worktree is that agent's, and safe to clean; anywhere else it is the project's", () => {
  const build = (path: string, matchReason = "repo-build-output") =>
    row({
      id: path,
      path: `${HOME}/${path}`,
      label: "Build output — app/build · restore: rebuild the project · Codex worktree of app",
      sizeBytes: 300 * MB,
      category: "dev-caches",
      matchReason,
    });
  const items = [
    build("github/app/.claude/worktrees/old-one/build"),
    build("github/app/build"),
    build(".codex/worktrees/4f1a/app/build", "extended-project-rebuild"),
    ...["4f1a", "9c2e"].map((id) => ({
      ...worktree(id, 25 * MB, "agent-worktree", "Codex"),
      path: `${HOME}/.codex/worktrees/${id}/app`,
      label: "app — Codex worktree of app · 1 uncommitted change would be lost",
    })),
  ];
  const { rows } = parseClaims({ ...SCAN, result: { items } }, HOME);
  assert.deepEqual(
    rows.map(({ tool: name, way, kind, title }) => [name, way, kind, title]),
    [
      ["claudeCode", "safeToClean", "build", "old-one/build"],
      ["codex", "safeToClean", "build", "app/build"],
      ["codex", "yours", "worktree", "app"],
      ["codex", "yours", "worktree", "app"],
    ],
  );
  const codex = one(
    answerOf({
      live: { at: NOW, tools: { codex: tool(".codex", { sessions: GB, worktrees: 351 * MB }) } },
      claims: parseClaims({ ...SCAN, result: { items } }, HOME),
    }),
    "codex",
  );
  // Codex names every worktree after its project: the folder above it tells them apart.
  assert.deepEqual(codex.files.map(({ title }) => title).sort(), ["app · 4f1a", "app · 9c2e", "app/build"]);
  assert.deepEqual(
    codex.parts.map(({ title }) => title),
    ["Conversations"],
  );
  assert.equal(cleanTitle(rows.slice(0, 1)), "Clean Build Output");
  assert.equal(safeLine(rows.slice(0, 1), "Codex"), "Build output. Made again when needed.");
  assert.equal(
    fileWords(rows[0], "Claude Code", { facts: "Restore: rebuild the project." }).know,
    "What a build made in a worktree. The next build makes it again.",
  );
});

const file = (fields: Partial<AgentFile>): AgentFile => ({
  id: "x",
  way: "yours",
  kind: "worktree",
  title: "x",
  path: "/x",
  bytes: GB,
  ...fields,
});
const agent = (fields: Partial<Agent> = {}): Agent => ({
  tool: "codex",
  title: "Codex",
  kind: "agent",
  bytes: 11 * GB,
  back: 0,
  backFiles: 0,
  backCopies: 0,
  given: 0,
  safe: 0,
  yours: 0,
  files: [],
  parts: [
    { title: "Conversations", bytes: 1.6 * GB },
    { title: "Everything else", bytes: 0.4 * GB },
  ],
  ...fields,
});
const CACHE = file({ id: "cache", way: "safeToClean", kind: "cache", title: "Runtime cache", bytes: 1.3 * GB });
const TREE = file({ id: "tree", bytes: 1.2 * GB });
const ARCHIVE = file({ id: undefined, kind: "archive", title: "Archived conversations", bytes: 0.7 * GB });
const FULL = agent({ back: 5.8 * GB, backFiles: 90, safe: 1.3 * GB, yours: 1.9 * GB, files: [CACHE, TREE, ARCHIVE] });
const draw = (tool: Agent, state: Partial<PaneState> = {}) =>
  agentPane(tool, { appearance: "dark", size: formatCompact, offerAt: NOW, ...state });
const headline = (tool: Agent, state?: Partial<PaneState>) => {
  const { figure, label, aside } = draw(tool, state);
  return [figure, label, aside].filter(Boolean).join(" · ");
};
const came = (fields: Partial<Came>): Came => ({ ...NOTHING_CAME, ...fields });

test("the figure says what can come back without a choice; what is up to the person is said as that", () => {
  assert.equal(headline(FULL), "7.1 GB · can come back · of 11.0 GB");
  assert.equal(headline(agent({ yours: 7.3 * GB })), "11.0 GB · on this Mac · 7.3 GB is up to you");
  // Yukun's Mac, 12-24: 25 MB of finished worktrees beside 16.4 GB of hers is a row, not the news.
  const small = agent({ bytes: 51.1 * GB, safe: 25 * MB, yours: 16.4 * GB });
  assert.equal(headline(small), "51.1 GB · on this Mac · 16.4 GB is up to you");
  assert.equal(readyLeads(250 * MB, 7.3 * GB, 13.4 * GB), true);
  assert.equal(headline(agent()), "11.0 GB · on this Mac · nothing to get back");
  // Never "nothing to get back" before anyone looked.
  assert.equal(headline(agent(), { offerAt: undefined }), "11.0 GB · on this Mac");
  assert.equal(headline(agent({ given: 3 * GB })), "3.0 GB · already back · now 11.0 GB");
  assert.equal(headline(FULL, { looking: 0.42 }), "7.1 GB · can come back · Looking · 42%");
});

test("a run counts up from nothing to what came back, and the tool down to what it keeps", () => {
  const dots = runDots(FULL, NOTHING_CAME, "optimize", FULL.back);
  const at = (share: number, bytes = FULL.back): Motion => ({
    way: "optimize",
    offered: FULL.back,
    bytes,
    dots: Math.round(dots * share),
    of: dots,
    lead: share < 1,
  });
  assert.equal(headline(FULL, { motion: at(0) }), "0 GB · back · now 11.0 GB");
  assert.equal(headline(FULL, { motion: at(1) }), "5.8 GB · back · now 5.2 GB");
  // Mint gave back more than its estimate: the last frame says what it did.
  assert.equal(headline(FULL, { motion: at(1, 6.1 * GB) }), "6.1 GB · back · now 4.9 GB");
  assert.equal(draw(FULL, { motion: at(1) }).rows![0].value, "0 GB");
  const after = agentAfter(FULL, { way: "optimize", bytes: 5.8 * GB, done: [], whole: true });
  const back = came({ optimized: 5.8 * GB });
  assert.equal(headline(after, { came: back }), "5.8 GB · back · now 5.2 GB");
  assert.deepEqual(
    draw(after, { came: back }).rows!.map(({ title, value, out }) => [title, value, out === true]),
    [
      ["Optimized", "5.8 GB back", true],
      ["Safe to clean", "1.3 GB", false],
      ["Yours", "1.9 GB", false],
      ["Keep", "2.0 GB", false],
    ],
  );
});

test("what goes to the Trash is dimmed, not gone, until it is deleted there", () => {
  const ended = { way: "trash" as const, bytes: 1.2 * GB, done: [TREE], whole: true };
  const after = agentAfter(FULL, ended);
  const moved = cameAfter(NOTHING_CAME, ended);
  near(after.bytes, 9.8 * GB);
  assert.equal(headline(after, { came: moved }), "1.2 GB · in the Trash · of 11.0 GB");
  const yours = (tool: Agent, state: Partial<PaneState>) =>
    draw(tool, state).blocks.find(({ way }) => way === "yours")!;
  assert.ok(yours(after, { came: moved }).dimmed! > 0);
  // The field is as wide as before the move.
  assert.deepEqual(
    draw(after, { came: moved }).blocks.map((block) => block.columns),
    draw(FULL).blocks.map((block) => block.columns),
  );
  assert.equal(
    nextStep(agentAfter(after, { way: "delete", bytes: 1, done: [], whole: true }), { cleans: false, offerAt: NOW }),
    "optimize",
  );
  const deleted = cameAfter(moved, { way: "delete", bytes: 1.2 * GB, done: [TREE], whole: true });
  assert.deepEqual([deleted.trash, deleted.deleted], [[], 1.2 * GB]);
  assert.equal(headline(after, { came: deleted }), "1.2 GB · back · now 9.8 GB");
});

test("a worktree goes to the Trash with what a build made in it, and the Trash is searched for both", () => {
  const tree = file({ id: "tree", path: "/p/.claude/worktrees/x", bytes: 25 * MB });
  const build = file({
    id: "build",
    way: "safeToClean",
    kind: "build",
    path: "/p/.claude/worktrees/x/build",
    bytes: 346 * MB,
  });
  const other = { ...build, id: "other", path: "/p/.claude/worktrees/xy/build", bytes: 10 * MB };
  const claude = agent({ bytes: GB, safe: 356 * MB, yours: 25 * MB, files: [build, tree, other] });
  const moved = withInside(claude, tree);
  assert.equal(moved.bytes, 371 * MB);
  assert.equal(withInside(claude, build).bytes, 346 * MB);
  const after = agentAfter(claude, { way: "trash", bytes: moved.bytes, done: [moved], whole: true });
  assert.deepEqual([after.bytes, after.safe, after.yours], [629 * MB, 10 * MB, 0]);
  assert.deepEqual(after.files, [other]);
  assert.match(fileWords(tree, "Claude Code", { hasBuild: true }).then.text, /with its build output/);
});

test("↵ goes from what deletes nothing, to what is safe, to the Trash, to the person's choice", () => {
  const input = { cleans: true, offerAt: NOW };
  assert.equal(nextStep(FULL, input), "optimize");
  const optimized = { ...FULL, back: 0 };
  assert.equal(nextStep(optimized, input), "clean");
  assert.equal(nextStep(optimized, { ...input, scanOld: true }), "scan");
  assert.equal(nextStep(optimized, { ...input, cleans: false }), "choose");
  const cleaned = { ...optimized, safe: 0 };
  assert.equal(nextStep(cleaned, { ...input, came: came({ trash: [TREE] }) }), "delete");
  assert.equal(nextStep(cleaned, input), "choose");
  assert.equal(nextStep(agent(), input), "open");
  // Never looked at: what needs nothing deleted is looked for before anything is cleaned.
  assert.equal(nextStep(agent(), { cleans: false }), "look");
  assert.equal(nextStep(optimized, { cleans: true }), "look");
  assert.equal(cleanTitle([CACHE]), "Clean Caches");
  assert.equal(cleanTitle([file({ kind: "finished" })]), "Remove 1 Finished Worktree");
  assert.equal(cleanTitle([CACHE, file({ kind: "finished" })]), "Clean 2 Items");
  assert.equal(cleanTitle([]), undefined);
});

test("Safe to clean starts ticked, Yours never does, and pictures are not deleted with their conversation", () => {
  assert.equal(isChosen(CACHE, new Map()), true);
  assert.equal(isChosen(CACHE, new Map([["cache", false]])), false);
  assert.equal(isChosen(TREE, new Map()), false);
  assert.equal(isChosen(TREE, new Map([["tree", true]])), true);
  assert.equal(isChosen(ARCHIVE, new Map()), false);
  assert.equal(canChoose(TREE), true);
  assert.equal(canChoose(TREE, "Quit Claude first."), false);
  assert.equal(canChoose(file({ kind: "pictures" })), false);
  assert.equal(canChoose(ARCHIVE), false);
  assert.equal(canChoose(file({ way: "keep", kind: "inUse" })), false);
});

test("a cache in use is not space to get back: it stays in Keep, with Mint's reason", () => {
  const held = heldBack(FULL, (id) => id === "cache");
  assert.equal(held.safe, 0);
  assert.deepEqual(waysPresent(held), ["optimizable", "yours"]);
  near(waysShown(held).keep, waysShown(FULL).keep + 1.3 * GB);
  const words = fileWords(held.files[0], "Codex", { blocked: "Close Codex before cleaning its cache." });
  assert.deepEqual(words.then, { title: "Why it stays", text: "Close Codex before cleaning its cache." });
  assert.equal(
    heldBack(FULL, () => false),
    FULL,
  );
});

test("a worktree in the Trash keeps its row, and its namesake keeps the name that told them apart", () => {
  const gone = file({ id: "a", title: "atlas · 4f1a", path: "/Users/me/.codex/worktrees/4f1a/atlas", bytes: GB });
  const stays = file({ id: "b", title: "atlas", path: "/Users/me/.codex/worktrees/9c2e/atlas", bytes: GB });
  const yours = (files: AgentFile[]) =>
    linesOf({ ...FULL, files }, came({ trash: [gone] }))
      .find(({ way }) => way === "yours")!
      .lines.map(({ key, title, trashed }) => [key, title, trashed === true]);
  const moved = [
    ["b", "atlas · 9c2e", false],
    ["a", "atlas · 4f1a", true],
  ];
  assert.deepEqual(yours([stays]), moved);
  assert.deepEqual(yours([stays, gone]), moved);
});

test("each way says what it is made of in a few words", () => {
  assert.equal(safeLine([CACHE], "Codex"), "Caches. Codex makes them again.");
  assert.equal(
    safeLine([file({ kind: "finished" })], "Codex"),
    "1 finished worktree. Every commit stays on its branch.",
  );
  assert.equal(
    safeLine([CACHE, file({ kind: "finished", bytes: 1 })], "Codex"),
    "Caches and 1 finished worktree. Commits stay.",
  );
  assert.equal(yoursLine([ARCHIVE]), "Archived conversations. You decide.");
  assert.equal(yoursLine([TREE, TREE, ARCHIVE]), "2 worktrees and archived conversations. You decide.");
  assert.equal(yoursLine([file({ kind: "machine" })]), "A virtual machine. You decide.");
  const parts = [{ title: "Conversations" }, { title: "Antigravity" }, { title: "Everything else" }];
  assert.equal(keepLine([], parts), "Conversations, Antigravity.");
  assert.equal(
    keepLine([file({ way: "keep", kind: "inUse", count: 32 })], parts),
    "32 worktrees in use, conversations.",
  );
  assert.equal(keepLine([], [{ title: "Everything else" }]), "What it needs to run.");
});

test("whatever a way is made of, its line is drawn whole", () => {
  const yours: AgentFile["kind"][] = ["worktree", "pictures", "archive", "machine", "model", "media"];
  const safe: AgentFile["kind"][] = ["cache", "build", "finished"];
  for (const [kinds, line] of [
    [yours, yoursLine],
    [safe, (files: AgentFile[]) => safeLine(files, "VS Code AI extensions")],
  ] as const)
    for (const one of kinds)
      for (const two of kinds)
        for (const many of [1, 128]) {
          const files = [file({ kind: one, bytes: 2, count: many }), file({ kind: two, bytes: 1, count: many })];
          assert.ok(lineFits(line(files)), line(files));
        }
  const pictures = file({ kind: "media", bytes: 90 * GB, count: 60 });
  assert.equal(yoursLine([pictures, ARCHIVE]), "60 pictures and videos and more. You decide.");
});

const lowest = (svg: string) =>
  Math.max(...[...svg.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)].map(([, y]) => Number(y)));
test("every pane is drawn whole inside its frame, above Raycast's bottom bar, in both appearances", () => {
  const trash = came({ trash: [TREE], optimized: 5.8 * GB, cleaned: 1.3 * GB });
  const motion: Motion = { way: "optimize", offered: 5.8 * GB, bytes: 5.8 * GB, dots: 50, of: 154, lead: true };
  const facts = fileWords(TREE, "Codex", {
    facts: "11 uncommitted changes would be lost, and so would 17 ignored files only here (build/, out/, …). ".repeat(
      3,
    ),
  });
  for (const appearance of ["dark", "light"] as const) {
    const state = {
      appearance,
      size: formatCompact,
      offerAt: NOW,
      note: "Last Scan 3 days ago. Scan again before you clean.",
    };
    const panes = [
      agentPane(FULL, state),
      agentPane(FULL, { ...state, motion }),
      agentPane({ ...FULL, back: 0, safe: 0 }, { ...state, came: trash }),
      agentPane(agent(), state),
      agentPane(agent({ bytes: 3 * MB, parts: [] }), { ...state, note: undefined }),
      filePane(
        FULL,
        { way: "yours", bytes: TREE.bytes, before: 0 },
        { ...facts, path: `~/github/${"deep/".repeat(40)}x` },
        state,
      ),
      filePane(FULL, { way: "optimizable", bytes: FULL.back, before: 0 }, { ...facts, path: "" }, state),
    ];
    for (const pane of panes) {
      const { svg, height } = agentFieldSVG(pane);
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/);
      const dots = [...svg.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="(?:3|3\.6|1\.6)"/g)];
      assert.equal(dots.length, FIELD_COLUMNS * FIELD_ROWS);
      for (const [, x] of dots) assert.ok(Number(x) > 0 && Number(x) < PANE_WIDTH, x);
      assert.ok(lowest(svg) <= PANE_ROOM && lowest(svg) <= height, `${lowest(svg)} of ${height}`);
      // One image a beat: small enough to swap eight times a second.
      assert.ok(svg.length < 40_000, `${svg.length} characters`);
    }
  }
  assert.match(wayDotsIcon(["optimizable", "yours"], "dark"), /^data:image\/svg\+xml;base64,/);
});

test("one file lights its own dots and no other's", () => {
  const lit = (way: "yours" | "safeToClean", bytes: number, before: number) =>
    filePane(
      FULL,
      { way, bytes, before },
      { ...fileWords(TREE, "Codex"), path: "/x" },
      { appearance: "dark", size: formatCompact },
    ).blocks.find((block) => block.way === way)!.lit!;
  const [first, past] = lit("yours", 1.2 * GB, 0);
  const [next, end] = lit("yours", 0.7 * GB, 1.2 * GB);
  assert.equal(first, 0);
  assert.ok(Math.abs(past - next) <= 1 && end > next);
  // A sliver still has a dot.
  const [from, to] = lit("yours", 1, 1.9 * GB);
  assert.equal(to - from, 1);
});

test("a run's dots follow what Mint finished, a column a beat, and a short run still takes about a second", () => {
  const weights = new Map([
    ["a", 3 * GB],
    ["b", 1 * GB],
  ]);
  assert.equal(settledDots(weights, [], 100), 0);
  assert.equal(settledDots(weights, ["a"], 100), 75);
  assert.equal(settledDots(weights, ["a", "a", "stranger"], 100), 75);
  assert.equal(settledDots(weights, ["a", "b"], 100), 100);
  assert.equal(settledDots(new Map([["a", 0]]), ["a"], 100), 0);
  const beats = (dots: number) => {
    let shown = 0;
    let count = 0;
    while (shown < dots) {
      const next = nextDots(shown, dots, dots);
      assert.ok(next > shown && next - shown <= FIELD_ROWS);
      shown = next;
      count += 1;
    }
    return count;
  };
  assert.equal(beats(154), 22);
  for (const dots of [7, 14, 35, 56])
    assert.ok(beats(dots) >= 7 && beats(dots) <= 9, `${dots} dots in ${beats(dots)} beats`);
  // Dots never pass what Mint has finished.
  assert.equal(nextDots(10, 10, 154), 10);
});

test("the widget and the page say the same figures: ready ones, else what is up to the person", () => {
  const stats = (agents: Agent[]) =>
    agentStats({ at: NOW, agents }, windowWords).map(({ title, bytes, tooltip }) => [
      title,
      formatCompact(bytes),
      tooltip,
    ]);
  assert.deepEqual(stats([FULL])[1], ["Can come back", "7.1 GB", "Some of it with nothing deleted"]);
  assert.deepEqual(stats([agent({ back: GB })])[1], ["Can come back", "1.0 GB", "Nothing deleted"]);
  assert.deepEqual(stats([agent({ bytes: 51 * GB, safe: 25 * MB, yours: 16.4 * GB })])[1], [
    "Up to you",
    "16.4 GB",
    "You decide",
  ]);
  const total = agentsTotal([FULL, agent({ safe: 3 * MB })]);
  assert.deepEqual([total.ready, total.yours], [7.1 * GB, 1.9 * GB]);
});

/** A mint-cli that answers from a table and writes down what it was sent. */
function standIn(replies: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), "mint-agents-run-"));
  const cli = join(dir, "mint-cli");
  const log = join(dir, "sent.jsonl");
  writeFileSync(join(dir, "replies.json"), JSON.stringify(replies));
  writeFileSync(
    cli,
    `#!${process.execPath}
const { appendFileSync, readFileSync } = require("node:fs");
const request = JSON.parse(Buffer.from(process.argv[process.argv.indexOf("--request-base64") + 1], "base64").toString("utf8"));
appendFileSync(${JSON.stringify(log)}, JSON.stringify(request) + "\\n");
const reply = JSON.parse(readFileSync(${JSON.stringify(join(dir, "replies.json"))}, "utf8"))[request.action];
process.stdout.write(JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action: request.action, ok: Boolean(reply), error: reply ? undefined : "no reply", ...reply }));
`,
  );
  chmodSync(cli, 0o755);
  type Sent = { action: string; itemIDs?: string[]; permanent?: boolean; sessionID?: string; confirmed?: boolean };
  const sent = () =>
    existsSync(log)
      ? readFileSync(log, "utf8")
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as Sent)
      : [];
  return { cli, sent, end: () => rmSync(dir, { recursive: true, force: true }) };
}
const trust = async () => true;
const item = (id: string, group: string, blockedReason: string | null = null) => ({
  id,
  label: `${id} — Claude Code worktree of app · no uncommitted changes`,
  path: `/x/${id}`,
  sizeBytes: GB,
  defaultSelected: false,
  tier: "needs-review",
  group,
  blockedReason,
});
const SAVED = {
  available: true,
  sessionID: "S1",
  sections: [
    {
      id: "a",
      title: "A",
      items: [
        item("cache", "rebuildable"),
        item("busy-cache", "retained", "Close Codex before cleaning its cache."),
        item("tree", "clutter"),
        item("tree-now-in-use", "retained"),
      ],
    },
  ],
};

test("a clean sends only rows Mint still lists there, deleted for good only from Safe to clean", async () => {
  forget();
  const clean = {
    cleanedCount: 1,
    failedCount: 0,
    movedToTrashBytes: GB,
    permanentlyDeletedBytes: GB,
    blockedCount: 0,
  };
  const mint = standIn({ "disk.saved": SAVED, "disk.clean": clean });
  try {
    const begun: string[][] = [];
    const input = {
      cli: mint.cli,
      begun: (_: string, rows: AgentFile[]) => void begun.push(rows.map((r) => r.id!)),
      verify: trust,
    };
    const cleaned = await clearFiles({
      ...input,
      how: "clean",
      files: [
        CACHE,
        file({ id: "busy-cache", way: "safeToClean", kind: "cache" }),
        file({ id: "gone", way: "safeToClean" }),
      ],
    });
    assert.equal(cleaned.status, "ran");
    assert.deepEqual(cleaned.status === "ran" && cleaned.outcome.done, ["cache"]);
    const trashed = await clearFiles({
      ...input,
      how: "trash",
      files: [TREE, file({ id: "tree-now-in-use" }), file({ id: "talk", kind: "pictures" })],
    });
    assert.equal(trashed.status, "ran");
    assert.deepEqual(begun, [["cache"], ["tree"]]);
    const cleans = mint.sent().filter((request) => request.action === "disk.clean");
    assert.deepEqual(
      cleans.map(({ itemIDs, permanent, sessionID, confirmed }) => [itemIDs, permanent, sessionID, confirmed]),
      [
        [["cache"], true, "S1", true],
        [["tree"], false, "S1", true],
      ],
    );
  } finally {
    mint.end();
  }
});

test("nothing is sent for a row in use, a Scan past its day, or one that went", async () => {
  forget();
  const mint = standIn({ "disk.saved": SAVED });
  const old = standIn({ "disk.saved": { available: false } });
  const begun = () => assert.fail("a run began");
  try {
    const busy = file({ id: "busy-cache", way: "safeToClean", kind: "cache" });
    assert.deepEqual(await clearFiles({ cli: mint.cli, how: "clean", files: [busy], begun, verify: trust }), {
      status: "kept",
      reason: "Close Codex before cleaning its cache.",
    });
    const gone = file({ id: "went" });
    assert.deepEqual(await clearFiles({ cli: mint.cli, how: "trash", files: [gone], begun, verify: trust }), {
      status: "kept",
    });
    // Never across groups: a row of Yours is not deleted because it was ticked in Safe to clean.
    assert.deepEqual(await clearFiles({ cli: mint.cli, how: "clean", files: [TREE], begun, verify: trust }), {
      status: "kept",
    });
    assert.deepEqual(await clearFiles({ cli: old.cli, how: "clean", files: [CACHE], begun, verify: trust }), {
      status: "scan",
    });
    assert.ok([...mint.sent(), ...old.sent()].every((request) => request.action === "disk.saved"));
  } finally {
    mint.end();
    old.end();
  }
  const said = saidOf(SAVED);
  assert.deepEqual(said.get("busy-cache"), {
    way: "keep",
    facts: "No uncommitted changes.",
    blocked: "Close Codex before cleaning its cache.",
  });
});

const inode = (path: string) => {
  const { dev, ino } = lstatSync(path);
  return { device: dev, inode: ino };
};
const trashEntry = (
  id: string,
  name: string,
  identity: { device: number; inode: number } | undefined,
  bytes = 2 * GB,
) => ({
  id,
  name,
  bytes,
  path: `${HOME}/.Trash/${name}`,
  isDirectory: true,
  inICloud: false,
  needsAdministrator: false,
  ...(identity ? { identity } : {}),
});

test("only the very file this page moved is taken from the Trash, whatever it is called there (Raycast's review of #36375)", () => {
  const moved = file({ path: "/code/app", bytes: 2 * GB, identity: { device: 1, inode: 42 } });
  const ids = (items: ReturnType<typeof trashEntry>[], files = [moved]) =>
    inTrash(items, files).map(({ item: { id } }) => id);
  const older = trashEntry("older", "app", { device: 1, inode: 7 });
  const renamed = trashEntry("moved", "app 14.32.05", { device: 1, inode: 42 });
  // The reviewer's case: an older "app" of the same size kept its name, the one just moved was renamed.
  assert.deepEqual(ids([older, renamed]), ["moved"]);
  assert.deepEqual(ids([renamed, older]), ["moved"]);
  // The moved one is gone already (emptied, or put back): the older one is never taken for it.
  assert.deepEqual(ids([older]), []);
  // The same number on another volume is another file.
  assert.deepEqual(ids([trashEntry("other", "app", { device: 2, inode: 42 })]), []);
  // Told apart by nothing but name and size, or twice the same: nothing is deleted.
  assert.deepEqual(ids([trashEntry("older", "app", undefined)]), []);
  assert.deepEqual(ids([older, renamed], [file({ path: "/code/app", bytes: 2 * GB })]), []);
  assert.deepEqual(ids([renamed, trashEntry("again", "app", { device: 1, inode: 42 })]), []);
});

test("what a file is called in the Trash does not change which file it is", () => {
  const dir = mkdtempSync(join(tmpdir(), "mint-identity-"));
  try {
    const from = join(dir, "app");
    const bin = join(dir, "bin");
    mkdirSync(from);
    mkdirSync(join(bin, "app"), { recursive: true });
    const before = identityOf(from);
    assert.deepEqual(before, inode(from));
    renameSync(from, join(bin, "app 14.32.05"));
    assert.deepEqual(identityOf(join(bin, "app 14.32.05")), before);
    assert.notDeepEqual(identityOf(join(bin, "app")), before);
    assert.equal(identityOf(from), undefined, "gone from where it was");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("only what Mint's counts and names agree on is deleted for certain (Raycast's review of #36375)", () => {
  const asked = ["a", "b"].map((id, index) => ({ item: trashEntry(id, id, { device: 1, inode: index + 1 }) }));
  const gone = (answer: Parameters<typeof removedFromTrash>[1]) =>
    removedFromTrash(asked, answer).map(({ item: { id } }) => id);
  const refused = { name: "b", reason: "macOS would not let Mint remove it." };
  assert.deepEqual(gone({ removedCount: 2, failedCount: 0, failures: [] }), ["a", "b"]);
  assert.deepEqual(gone({ removedCount: 1, failedCount: 1, failures: [refused] }), ["a"]);
  assert.deepEqual(gone({ removedCount: 1, failedCount: 1, partiallyRemovedCount: 1, failures: [refused] }), ["a"]);
  // Counted and not named, in part, or not counted at all: none is called deleted.
  assert.deepEqual(gone({ removedCount: 1, failedCount: 1, failures: [] }), []);
  assert.deepEqual(gone({ removedCount: 1, failedCount: 0 }), []);
  assert.deepEqual(gone({ removedCount: 2, failedCount: 0, partiallyRemovedCount: 1, failures: [] }), []);
  assert.deepEqual(gone({ removedCount: 0, failedCount: 2, failures: [refused] }), []);
  assert.deepEqual(gone({}), []);
  assert.equal(
    removalEnded({ removedCount: 2, failedCount: 0, physicallyReclaimedBytes: 2 * GB }),
    `${formatCompact(2 * GB)} back`,
  );
  assert.equal(
    removalEnded({ removedCount: 1, failedCount: 1, physicallyReclaimedBytes: GB, failures: [refused] }),
    `${formatCompact(GB)} back · 1 left in the Trash`,
  );
  assert.equal(removalEnded({ removedCount: 0, failedCount: 1, failures: [refused] }), "1 left in the Trash");
});

test("one line's Delete from Trash takes that line alone, also of two that had one name (Raycast's review of #36375)", async () => {
  const first = file({ id: "first", path: "/code/one/app", bytes: 2 * GB, identity: { device: 1, inode: 1 } });
  const second = file({ id: "second", path: "/code/two/app", bytes: 2 * GB, identity: { device: 1, inode: 2 } });
  // The second found its name taken: macOS added the time.
  const items = [
    trashEntry("t1", "app", { device: 1, inode: 1 }),
    trashEntry("t2", "app 14.32.05", { device: 1, inode: 2 }),
  ];
  const mint = standIn({ "disk.trash.scan": { sessionID: "T1", complete: true, items } });
  const ids = async (wanted: AgentFile[]) =>
    (await lookInTrash(mint.cli, wanted, trust)).found.map(({ item: { id } }) => id);
  try {
    assert.deepEqual(await ids([first]), ["t1"]);
    assert.deepEqual(await ids([second]), ["t2"]);
    assert.deepEqual(await ids([first, second]), ["t1", "t2"], "the tool's own row: all this page moved");
  } finally {
    mint.end();
  }
  // The page: a line hands over its own file, and with one only that one is looked for and counted.
  const source = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
  assert.match(source("agents-files.tsx"), /deleteFromTrash\(agent\.tool, file\)/);
  assert.match(source("mint-agents.tsx"), /const files = one \? moved\.filter\(\(file\) => file === one\) : moved;/);
  const moved = came({ trash: [first, second] });
  const lines = linesOf(FULL, moved).flatMap((section) => section.lines);
  assert.ok(
    lines.find((line) => line.key === "second")?.file === second,
    "the line's file is the very one that was moved",
  );
  const after = cameAfter(moved, { way: "delete", bytes: 2 * GB, done: [second], whole: true });
  assert.deepEqual(after.trash, [first], "the other one is still in the Trash on the page");
});

test("a run that took nothing and was told why says it did not finish, as Get Back Space does", () => {
  const kept = "2 kept: Mint could not verify that this is still the item you reviewed, so it was kept.";
  assert.deepEqual(
    (["optimize", "clean", "trash"] as const).map((how) => [
      endedTitle(how, 0, kept),
      endedTitle(how, 5_242_880, kept),
      endedTitle(how, 5_242_880),
      endedTitle(how, 0),
    ]),
    [
      ["Not finished", "5 MB back · nothing deleted", "5 MB back · nothing deleted", "Nothing more to get back"],
      ["Not finished", "5 MB back", "5 MB back", "0 B back"],
      ["Not finished", "5 MB in the Trash", "5 MB in the Trash", "0 B in the Trash"],
    ],
  );
});

test("every list says what its search field is for (Raycast's rules)", () => {
  const folder = new URL("../src/", import.meta.url);
  const views = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".tsx"));
  let lists = 0;
  for (const name of views) {
    const source = readFileSync(new URL(name, folder), "utf8");
    for (const { index } of source.matchAll(/<(List|Grid)(?=[\s>])/g)) {
      // The opening tag: to its own ">", past any inside braces and arrows.
      let end = index;
      for (let depth = 0; end < source.length; end++) {
        if (source[end] === "{") depth++;
        else if (source[end] === "}") depth--;
        else if (source[end] === ">" && depth === 0) break;
      }
      const tag = source.slice(index, end);
      lists++;
      assert.match(tag, /searchBarPlaceholder=/, `${name}: ${tag.slice(0, 120)}`);
    }
  }
  assert.ok(lists > 15, `${lists}`);
});

test("what deletes for good is red, and a command's first page leaves its title to Raycast (Raycast's rules)", () => {
  const source = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
  for (const name of ["mint-agents.tsx", "agents-files.tsx", "free-disk-parts.tsx", "mint-scan.tsx"]) {
    const actions = source(name)
      .split("<Action")
      .filter((action) => /^\s/.test(action) && /icon=\{(Icon\.Trash|[^}]*: Icon\.Trash)\}/.test(action));
    assert.ok(actions.length, name);
    for (const action of actions)
      assert.match(action, /Action\.Style\.Destructive/, `${name}: ${action.slice(0, 120)}`);
  }
  for (const name of ["mint-agents.tsx", "mint-insights.tsx"])
    assert.doesNotMatch(source(name), /navigationTitle/, name);
});

test("the file list: one line for what is only stored smaller, each row that can go, then what stays", () => {
  const sections = linesOf(FULL, came({ trash: [file({ id: "moved", bytes: GB })] }));
  assert.deepEqual(
    sections.map(({ way, lines }) => [way, lines.map((line) => line.title)]),
    [
      ["optimizable", ["90 files, stored smaller"]],
      ["safeToClean", ["Runtime cache"]],
      ["yours", ["x", "Archived conversations", "x"]],
      ["keep", ["Conversations", "Everything else"]],
    ],
  );
  const keys = sections.flatMap(({ lines }) => lines.map((line) => line.key));
  assert.equal(new Set(keys).size, keys.length);
});

test("a widget whose look failed says so, marks the figures before it, and offers Try Again (Raycast's review of #36375)", () => {
  assert.deepEqual(widgetEmpty(false, false), { title: "Measuring…" });
  assert.deepEqual(widgetEmpty(false, true), { title: "Not measured yet", subtitle: "Open AI Agents to measure" });
  assert.equal(widgetEmpty(true, false).title, "No AI tools here yet");
  assert.equal(widgetEmpty(true, true).title, "Not measured yet", "none was found before; now nothing answered");
  const now = Date.UTC(2027, 0, 1);
  const hours = (count: number) => now - count * 3_600_000;
  const quiet = { failed: false, loading: false };
  assert.equal(isOldRead(hours(0), quiet, now), false);
  assert.equal(isOldRead(hours(48), quiet, now), true, "the disk gave nothing and Mint's record stands in");
  assert.equal(isOldRead(hours(48), { failed: false, loading: true }, now), false, "about to be replaced");
  assert.equal(isOldRead(hours(0), { failed: true, loading: false }, now), true);
  assert.equal(isOldRead(undefined, quiet, now), false);
  assert.equal(isOldRead(undefined, { failed: true, loading: true }, now), true, "asked again: it still says so");
  const source = readFileSync(new URL("../src/widgets/ai-agents.tsx", import.meta.url), "utf8");
  assert.match(source, /setFailed\(!next\);/, "no answer and nothing of Mint's to stand in");
  assert.match(source, /catch \{[^}]*setFailed\(true\);/, "an error");
  assert.match(source, /isOldRead\(read\?\.answer\.at, \{ failed, loading \}\)/);
  assert.match(source, /isStale=\{old \|\|/);
  assert.match(source, /`Measured \$\{scannedAgo\(read!\.answer\.at\)\}`/);
  assert.equal(source.match(/\{tryAgain\}/g)?.length, 2, "on the card and on each figure");
});
