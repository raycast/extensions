// Round 15, VM walk 6 F4 (12-04, `/Volumes/MintVMs/runs/raycast-store-1204f/REPORT.md`): on a cold Mint, Mac Status's
// reads ran out while mint-cli checked Mint.app (six `could_not_check`, about 40 s each). W6: Raycast's own toast,
// "Failed to fetch latest data · Your Mac is busy right now. Try again in a moment.", twice. W8: "4.9 GB can come back"
// with Safe to clean "—", while Free Disk listed 22.7 GB.
//
// These tests open the real Mac Status view (`src/mint-status.tsx`, compiled by `view-render-hook.mjs`) on a Mac whose
// Mint files are the test's own (HOME), with each read's state as @raycast/utils holds it. Each answer and each error
// is real: the request the view's read sends, run by `runMintSurface` (or `readStatus`) against a stand-in mint-cli
// that answers some reads and fails others with mint-cli's own words.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Mint's files on this Mac are never read: Mac Status reads its Disk page, last Scan and copies files under HOME.
process.env.HOME = mkdtempSync(join(tmpdir(), "mint-status-home-"));
register("./view-render-hook.mjs", import.meta.url);
const stub = (await import("./raycast-view-stub.mjs")) as unknown as {
  scene: Scene;
  newRender: () => void;
};
const cli = await import("../src/mint-cli.ts");
const { readStatus } = await import("../src/mint-ai.ts");
const store = await import("../src/recent-store.ts");
const { STATUS_WORDS } = await import("../src/mint-model.ts");
const view = (await import("../src/mint-status.tsx" as string)) as { default: (props: object) => Element };

type Element = { type: ((props: any) => Element) & { name: string }; props: Record<string, any> };
type Read = { data?: unknown; error?: Error; isLoading: boolean; revalidate?: () => void };
type Call = {
  fn: (...args: unknown[]) => Promise<unknown>;
  args: unknown[];
  options?: { onError?: (e: Error) => void; execute?: boolean };
};
type Scene = {
  reads: Record<string, Read[]>;
  all: Record<string, Call[]>;
  toasts: Array<{
    title?: string;
    message?: string;
    style?: string;
    primaryAction?: { title: string; onAction: (toast: { hide: () => void }) => void };
  }>;
  cli: string;
  version: unknown;
};

const GB = 1e9;
const I21 = "Taking longer than usual";
const RAYCAST_DEFAULT = "Failed to fetch latest data";
const VERSION = {
  appVersion: "1.2.7",
  capabilities: ["surface.v1", "surface.groups.v1", "surface.optimizable.v1", "surface.saved.v1"],
};

/** Answers as Mint 1.2.7 gives them; a read listed in `fails` gets mint-cli's busy line on stderr instead (exit 5). */
function standIn(fails: string[]) {
  const dir = mkdtempSync(join(tmpdir(), "mint-status-cli-"));
  const path = join(dir, "mint-cli");
  const answers = {
    status: {
      schemaVersion: 2,
      capability: "status.v1",
      groups: {
        optimizableBytes: 4.9 * GB,
        safeToCleanBytes: 49.7 * GB,
        yoursBytes: 30 * GB,
        keepBytes: 200 * GB,
        scannedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
      },
    },
    "autocare.list": { folders: [], plans: [], automationAllowed: true },
    "memory.scan": { piles: { idleBytes: 1.2 * GB } },
    "access.check": { allowed: true, plan: false, remainingCleanupBytes: 1 * GB },
    "disk.saved": { available: false, itemCount: 0, totalBytes: 0, sections: [] },
  };
  writeFileSync(join(dir, "answers.json"), JSON.stringify({ answers, fails }));
  writeFileSync(
    path,
    `#!${process.execPath}
const { readFileSync } = require("node:fs");
const { answers, fails } = JSON.parse(readFileSync(${JSON.stringify(join(dir, "answers.json"))}, "utf8"));
const argv = process.argv.slice(2);
const action = argv[0] === "status" ? "status" : JSON.parse(Buffer.from(argv[argv.indexOf("--request-base64") + 1], "base64").toString("utf8")).action;
if (fails.includes(action)) { process.stderr.write(${JSON.stringify(STATUS_WORDS.busy)}); process.exit(5); }
if (action === "status") process.stdout.write(JSON.stringify(answers.status));
else process.stdout.write(JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action, ok: true, ...answers[action] }));
`,
  );
  chmodSync(path, 0o755);
  return { path, done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** The request a read of the view sends, run against the stand-in (its signature check passed). */
async function answer(call: Call, path: string): Promise<Read> {
  const source = call.fn.toString();
  const action = /readStatus\(/.test(source) ? "status" : /action: "([a-z.]+)"/.exec(source)?.[1];
  assert.ok(action, `a read this test does not know: ${source}`);
  const ask =
    action === "status"
      ? readStatus(path, async () => true)
      : cli.runMintSurface(path, { action } as never, 60_000, undefined, async () => true);
  return ask.then(
    (data) => ({ data, isLoading: false }),
    (error: Error) => ({ error, isLoading: false }),
  );
}

type Row = { id?: string; title?: string; accessory?: string };
type Screen = { sections: Array<{ title?: string; subtitle?: string; rows: Row[] }> };
function walk(node: unknown, screen: Screen) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((child) => walk(child, screen));
  const element = node as Element;
  const name = element.type?.name;
  if (name === "List.Section") {
    screen.sections.push({ title: element.props.title, subtitle: element.props.subtitle, rows: [] });
    return walk(element.props.children, screen);
  }
  if (name === "List.Item") {
    const accessories = element.props.accessories as Array<{ text?: string }> | undefined;
    screen.sections
      .at(-1)
      ?.rows.push({ id: element.props.id, title: element.props.title, accessory: accessories?.[0]?.text });
    return;
  }
  if (name === "List" || typeof element.type === "symbol") return walk(element.props.children, screen);
}

/**
 * Mac Status opened with this stand-in: a first render asks every read; each read's answer or error lands; a failed
 * read calls its `onError`, or, with none, @raycast/utils shows Raycast's own toast. What Raycast draws, and its toasts.
 */
async function open(fails: string[]) {
  const mint = standIn(fails);
  const revalidated: string[] = [];
  try {
    stub.scene.cli = mint.path;
    stub.scene.version = VERSION;
    stub.scene.toasts.length = 0;
    stub.scene.reads = {};
    const draw = () => {
      stub.newRender();
      const root = view.default({});
      return root.type(root.props);
    };
    draw();
    const calls = stub.scene.all;
    for (const hook of ["useCachedPromise", "usePromise"]) {
      stub.scene.reads[hook] = await Promise.all(
        calls[hook].map(async (call, index) => {
          const read = call.options?.execute === false ? { isLoading: false } : await answer(call, mint.path);
          return { ...read, revalidate: () => revalidated.push(`${hook}#${index}`) };
        }),
      );
    }
    const tree = draw();
    for (const hook of ["useCachedPromise", "usePromise"]) {
      stub.scene.all[hook].forEach((call, index) => {
        const error = stub.scene.reads[hook][index].error;
        if (!error) return;
        if (call.options?.onError) call.options.onError(error);
        else stub.scene.toasts.push({ title: RAYCAST_DEFAULT, message: error.message, style: "failure" });
      });
    }
    const screen: Screen = { sections: [] };
    walk(tree, screen);
    return { screen, toasts: [...stub.scene.toasts], revalidated, reads: stub.scene.reads };
  } finally {
    mint.done();
  }
}

const disk = (screen: Screen) => screen.sections.find((section) => section.title === "Disk")!;
const rowOf = (screen: Screen, id: string) => disk(screen).rows.find((row) => row.id === id);

function freshRaycast() {
  for (const name of ["mint-recent", ""])
    new (stub as unknown as { Cache: new (o: object) => { clear(): void } }).Cache({ namespace: name }).clear();
}

test("F4 (W6): every read fails on a cold Mint: one toast, in Mac Status's words (I21 and the busy line), with Retry", async () => {
  freshRaycast();
  const { toasts, revalidated } = await open(["status", "autocare.list", "memory.scan", "access.check", "disk.saved"]);
  assert.equal(toasts.length, 1, JSON.stringify(toasts));
  assert.equal(toasts[0].title, I21);
  assert.equal(toasts[0].message, STATUS_WORDS.busy);
  assert.equal(toasts[0].primaryAction?.title, "Retry");
  assert.ok(!toasts.some((toast) => toast.title === RAYCAST_DEFAULT));
  // Nothing is asked again until the person chooses Retry; then every read is.
  assert.deepEqual(revalidated, []);
  toasts[0].primaryAction!.onAction({ hide: () => undefined });
  assert.deepEqual(revalidated.sort(), [
    "useCachedPromise#0",
    "useCachedPromise#1",
    "useCachedPromise#2",
    "usePromise#0",
    "usePromise#1",
    "usePromise#2",
  ]);
});

test("F4 (W8): Safe to clean's read fails and nothing stands in: the total says “—” as Safe to clean does, never 4.9 GB", async () => {
  freshRaycast();
  const { screen, toasts } = await open(["disk.saved"]);
  assert.equal(rowOf(screen, "disk:optimizable")?.accessory, "4.9 GB");
  assert.equal(rowOf(screen, "disk:rebuildable")?.accessory, "—");
  assert.equal(disk(screen).subtitle, "—");
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].title, I21);
});

test("F4: Safe to clean's read fails with its last answer kept: that answer stands in, and the total is whole", async () => {
  freshRaycast();
  const item = (id: string, bytes: number) => ({
    id,
    label: id,
    path: `/Users/person/Library/Caches/${id}`,
    sizeBytes: bytes,
    defaultSelected: true,
    tier: "recommended",
    group: "rebuildable",
  });
  store.keepSaved("1:1", {
    available: true,
    savedAt: new Date(Date.now() - 20 * 60_000).toISOString(),
    sessionID: "SAVED",
    sections: [{ id: "caches", title: "Caches", items: [item("A", 8.9 * GB), item("B", 8.9 * GB)] }],
  });
  const { screen } = await open(["disk.saved"]);
  assert.equal(rowOf(screen, "disk:rebuildable")?.accessory, "17.8 GB");
  assert.equal(disk(screen).subtitle, "22.7 GB can come back");
  // A clean ended since that Scan: its rows may be gone, so it does not stand in.
  store.forgetDiskRun({ token: "T", answerFile: join(tmpdir(), "mint-none.json") } as never, Date.now());
  const after = await open(["disk.saved"]);
  assert.equal(rowOf(after.screen, "disk:rebuildable")?.accessory, "—");
  assert.equal(disk(after.screen).subtitle, "—");
});

test("F4: every read answers: the total is Optimizable and Safe to clean, no toast", async () => {
  freshRaycast();
  const { screen, toasts } = await open([]);
  assert.deepEqual(toasts, []);
  // Mint has no last Scan here (`available: false`): Safe to clean not looked at, the total is what is known.
  assert.equal(rowOf(screen, "disk:optimizable")?.accessory, "4.9 GB");
  assert.equal(disk(screen).subtitle, "4.9 GB can come back");
});
