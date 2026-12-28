import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  HANDOFF_WATCH_MS,
  handOffLink,
  handOffToResume,
  listedApps,
  onDisk,
  settleHandOffs,
} from "../src/uninstall-list.ts";
import { uninstallInMintLink } from "../src/uninstall-rules.ts";

// Yukun, 2026-11-23: Mint's window removed Clipbara (Open in Mint), and Uninstall App still listed it; ↵ then sent
// Mint a link to a bundle that was gone. A temporary folder stands in for /Applications.
function applications(...names: string[]) {
  const root = mkdtempSync(join(tmpdir(), "mint-uninstall-list-"));
  const apps = names.map((name) => {
    const path = join(root, `${name}.app`);
    mkdirSync(join(path, "Contents"), { recursive: true });
    return { id: path, name, path, bundleIdentifier: `com.example.${name.replace(/\W/g, "")}` };
  });
  return { root, apps, remove: (path: string) => rmSync(path, { recursive: true, force: true }) };
}

const read = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");

test("an app removed after Mint listed it leaves Uninstall App's list; leftovers that stayed keep their row", (t) => {
  const folder = applications("Clipbara", "CleanShot X", "Pages & Numbers");
  t.after(() => rmSync(folder.root, { recursive: true, force: true }));
  const [clipbara, cleanShot, pages] = folder.apps;
  assert.deepEqual(
    listedApps(folder.apps).map((app) => app.name),
    ["Clipbara", "CleanShot X", "Pages & Numbers"],
  );

  // Mint's window removed Clipbara; the kept (or still open) answer from apps.list names it.
  folder.remove(clipbara.path);
  assert.equal(onDisk(clipbara.path), false);
  assert.deepEqual(
    listedApps(folder.apps).map((app) => app.name),
    ["CleanShot X", "Pages & Numbers"],
  );
  // Removed here with a leftover that stayed: its row says what stayed, to open in Finder.
  folder.remove(pages.path);
  assert.deepEqual(
    listedApps(folder.apps, { [pages.id]: {} }).map((app) => app.name),
    ["CleanShot X", "Pages & Numbers"],
  );
  assert.equal(onDisk(cleanShot.path), true);
});

test(
  "only a missing bundle drops a row: one this process cannot read stays listed",
  { skip: process.getuid?.() === 0 },
  (t) => {
    const folder = applications();
    const locked = join(folder.root, "Locked");
    mkdirSync(join(locked, "Secret.app"), { recursive: true });
    chmodSync(locked, 0o000);
    t.after(() => {
      chmodSync(locked, 0o755);
      rmSync(folder.root, { recursive: true, force: true });
    });
    assert.equal(onDisk(join(locked, "Secret.app")), true);
    assert.equal(onDisk(join(folder.root, "Nowhere.app")), false);
  },
);

test("a picked app that is gone is never handed to Mint", (t) => {
  const folder = applications("Clipbara");
  t.after(() => rmSync(folder.root, { recursive: true, force: true }));
  const [clipbara] = folder.apps;
  assert.equal(handOffLink(clipbara.path), uninstallInMintLink(clipbara.path));
  folder.remove(clipbara.path);
  assert.equal(handOffLink(clipbara.path), undefined);

  // The command asks the disk before every hand-off: at ↵, after the question, and before uninstall.execute.
  const uninstall = read("mint-uninstall.tsx");
  assert.doesNotMatch(uninstall, /uninstallInMintLink\(/, "the Open in Mint link is made only through handOffLink");
  const body = uninstall.slice(uninstall.indexOf("async function uninstall("));
  const first = body.indexOf("if (!onDisk(app.path)) return gone(app);");
  assert.ok(first > 0 && first < body.indexOf("look(app)"), "↵ on a gone app looks at nothing");
  assert.match(body, /const link = handOffLink\(app\.path\);\s+if \(!link\) return gone\(app\);/);
  const beforeRun = body.lastIndexOf(
    "if (!onDisk(app.path)) return gone(app);",
    body.indexOf('action: "uninstall.execute"'),
  );
  assert.ok(beforeRun > body.indexOf("primaryAction: {"), "asked again after the question, before Mint runs");
  // Selecting a gone app looks at nothing either.
  assert.match(
    uninstall,
    /if \(!onDisk\(app\.path\)\) \{\s+void gone\(app\);\s+return;\s+\}\s+const timer = setTimeout\(\(\) => look\(app\)/,
  );
});

test("an app handed to Mint is watched until Mint removes it, and no longer than Mint holds its review", (t) => {
  const folder = applications("Clipbara", "GarageBand");
  t.after(() => rmSync(folder.root, { recursive: true, force: true }));
  const [clipbara, garageBand] = folder.apps;
  const now = Date.parse("2026-11-23T08:26:26Z");
  const handed = { [clipbara.path]: now, [garageBand.path]: now - HANDOFF_WATCH_MS };
  assert.deepEqual(settleHandOffs(handed, now), { gone: [], stale: [garageBand.path] });

  folder.remove(clipbara.path);
  assert.deepEqual(settleHandOffs(handed, now + 16_000), { gone: [clipbara.path], stale: [garageBand.path] });
  // A clock that moved back never keeps a watch going.
  assert.deepEqual(settleHandOffs({ [garageBand.path]: now + 60_000 }, now), { gone: [], stale: [garageBand.path] });
});

test("a new opening goes on watching a hand-off not seen to finish", (t) => {
  const folder = applications("Clipbara");
  t.after(() => rmSync(folder.root, { recursive: true, force: true }));
  const [clipbara] = folder.apps;
  const now = Date.parse("2026-11-23T08:27:00Z");
  const handedOff = { at: now - 60_000, data: { name: "Clipbara", path: clipbara.path } };
  assert.deepEqual(handOffToResume(handedOff, now), { [clipbara.path]: now - 60_000 });
  assert.deepEqual(handOffToResume({ ...handedOff, data: { ...handedOff.data, done: true } }, now), {});
  assert.deepEqual(handOffToResume({ ...handedOff, at: now - HANDOFF_WATCH_MS }, now), {});
  assert.deepEqual(handOffToResume(undefined, now), {});
  folder.remove(clipbara.path);
  assert.deepEqual(handOffToResume(handedOff, now), {});
});
