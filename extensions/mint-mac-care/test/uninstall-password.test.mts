import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { handOffLink } from "../src/uninstall-list.ts";
import * as rules from "../src/uninstall-rules.ts";

// VM walk 12-03 V-U1. Rectangle, a Homebrew cask its owner installed with no sudo, was sent to Mint: "Uninstall
// Rectangle in Mint? 1 item needs your Mac password." Mint's look (`uninstall.scan`) answered one row, the app,
// `requiresAdmin: true` (`evidence/reads/uninstall-rect.json`): Mint sets it by kind, `!category.isSafeToDelete`, true
// for every app bundle (RaycastSurfaceCommand.swift:1603, AppRemnantScanner.swift:71). Open in Mint then sent
// `mint://uninstall?app=` alone, and Mint's page ticked its usual Caches and Logs, not the app
// (`evidence/walk/W5-mint-uninstall-page.png`, MintTestApp, handed off the same way). A temporary folder stands in for
// /Applications.

const read = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
const api = rules as Record<string, any>;

/** Rectangle's row as Mint 1.2.7 answered it, at `path`. */
const rectangleRow = (path: string) => ({
  boundary: "ordinary",
  category: "app-bundle",
  categoryTitle: "App Bundle",
  defaultSelected: false,
  id: "BB8C5C2B-72D1-456C-993F-F20A42442159",
  label: "Rectangle.app",
  path,
  requiresAdmin: true,
  selectable: true,
  sizeBytes: 10_848_476,
});

function applications(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), "mint-uninstall-password-"));
  const folder = join(root, "Applications");
  mkdirSync(folder);
  const locked = new Set<string>([folder]);
  t.after(() => {
    for (const path of locked) chmodSync(path, 0o755);
    rmSync(root, { recursive: true, force: true });
  });
  const app = (name: string) => {
    const path = join(folder, `${name}.app`);
    mkdirSync(join(path, "Contents"), { recursive: true });
    return path;
  };
  /** A folder this user can read and enter, not write; writable again before the temp folder goes. */
  const lock = (path: string) => {
    locked.add(path);
    chmodSync(path, 0o555);
  };
  return { root, folder, app, lock };
}

test("V-U1: an app its owner installed, in a folder they can write, uninstalls from Raycast with no password", (t) => {
  const mac = applications(t);
  const rectangle = mac.app("Rectangle");
  const items = [rectangleRow(rectangle)];
  assert.equal(rules.onlyMintCanUninstall(items, "1.2.7"), false, "not sent to Mint");
  assert.equal(rules.adminCount(items, "1.2.7"), undefined, "no password line on Raycast's question");

  // Discord: the app, and a 0 B "Other" row Mint does not flag.
  const discord = mac.app("Discord");
  const discordItems = [
    { ...rectangleRow(discord), label: "Discord.app" },
    { ...rectangleRow(join(mac.root, "com.hnc.Discord")), category: "other", requiresAdmin: false, sizeBytes: 0 },
  ];
  assert.equal(rules.onlyMintCanUninstall(discordItems, "1.2.7"), false);
  assert.equal(rules.adminCount(discordItems, "1.2.7"), undefined);
});

test("V-U1: an app only an administrator can move still goes to Mint, and its line counts only those rows", (t) => {
  const mac = applications(t);
  // GarageBand: root:wheel, a bundle this user cannot write.
  const garageBand = mac.app("GarageBand");
  mac.lock(garageBand);
  const items = [rectangleRow(garageBand)];
  assert.equal(rules.onlyMintCanUninstall(items, "1.2.7"), true);
  assert.equal(
    rules.adminCount(items, "1.2.7"),
    "1 item needs your Mac password. Mint keeps it for you to remove in Mint.",
  );

  // A standard account: Applications itself is not writable.
  const pages = mac.app("Pages");
  mac.lock(mac.folder);
  assert.equal(rules.onlyMintCanUninstall([rectangleRow(pages)], "1.2.7"), true);
  chmodSync(mac.folder, 0o755);

  // A receipt root keeps, next to an app its owner can move: only the receipt counts, and Raycast removes the app.
  const receipts = join(mac.root, "receipts");
  mkdirSync(receipts);
  writeFileSync(join(receipts, "com.example.pkg.bom"), "");
  mac.lock(receipts);
  const mixed = [
    rectangleRow(mac.app("Example")),
    { ...rectangleRow(join(receipts, "com.example.pkg.bom")), category: "receipts", requiresAdmin: true },
  ];
  assert.equal(rules.onlyMintCanUninstall(mixed, "1.2.7"), false);
  assert.equal(
    rules.adminCount(mixed, "1.2.7"),
    "1 item needs your Mac password. Mint keeps it for you to remove in Mint.",
  );
});

test("V-U1: the check is Mint's own (UninstallHandoff.needsPassword), and what it cannot read is said", () => {
  assert.equal(typeof api.needsPassword, "function", "needsPassword is missing");
  const me = 501;
  const facts = (over: Partial<Record<string, unknown>> = {}) => ({
    uid: me,
    can: () => true,
    stat: (path: string) =>
      path.endsWith(".app") ? { uid: me, mode: 0o040755 } : { uid: 0, mode: 0o041777 /* a sticky folder */ },
    ...over,
  });
  // A sticky folder keeps another owner's item for them.
  assert.equal(
    api.needsPassword(
      "/tmp/Shared/Theirs.app",
      facts({ stat: (p: string) => (p.endsWith(".app") ? { uid: 502, mode: 0o040755 } : { uid: 0, mode: 0o041777 }) }),
    ),
    true,
  );
  assert.equal(api.needsPassword("/tmp/Shared/Mine.app", facts()), false, "the person's own item in a sticky folder");
  // A folder that cannot be written or entered: an administrator's.
  assert.equal(
    api.needsPassword("/Applications/X.app", facts({ can: (path: string) => path !== "/Applications" })),
    true,
  );
  // A path that cannot be read once the folder can be written: not the password's; Mint's run says what happened.
  assert.equal(api.needsPassword("/Applications/X.app", facts({ stat: () => undefined })), false);
  // A row with no path (an older answer): Mint's flag stands.
  assert.equal(rules.onlyMintCanUninstall([{ category: "app-bundle", requiresAdmin: true }], "1.2.7"), true);
});

test("V-U1: Open in Mint names the app and every row the person chose, so Mint's page ticks them", (t) => {
  assert.equal(typeof api.withChosenRows, "function", "withChosenRows is missing");
  const mac = applications(t);
  const app = mac.app("Pages & Numbers");
  const link = handOffLink(app);
  assert.ok(link);
  const leftovers = ["/Library/Application Support/Pages & Numbers", "/Library/Preferences/com.example.pages.plist"];
  const full: string = api.withChosenRows(link, "com.example.pages", app, [...leftovers, app]);
  const query = new URL(full).searchParams;
  assert.equal(query.get("app"), app, "the app path reads back whole");
  assert.equal(query.get("bundle"), "com.example.pages");
  assert.deepEqual(query.getAll("item"), [app, ...leftovers], "the app first, each row once");

  // At most 64 rows, the app always among them (`UninstallDeepLink.maxItems`).
  const many = Array.from({ length: 100 }, (_, index) => `/Library/Caches/row-${index}`);
  const capped = new URL(api.withChosenRows(link, "com.example.pages", app, many)).searchParams.getAll("item");
  assert.equal(capped.length, 64);
  assert.equal(capped[0], app);

  // What Mint would not read is left out; without a bundle id the link stays as Mint 1.2.3 read it.
  const odd = new URL(api.withChosenRows(link, "com.example.pages", app, ["relative/path", "/a/../b", app]))
    .searchParams;
  assert.deepEqual(odd.getAll("item"), [app]);
  assert.equal(api.withChosenRows(link, "bad id!", app, leftovers), link);
  assert.equal(api.withChosenRows(link, undefined, app, leftovers), link);
});

test("V-U1: the command counts and hands off through these rules", () => {
  const uninstall = read("mint-uninstall.tsx");
  const body = uninstall.slice(uninstall.indexOf("async function uninstall("));
  assert.match(body, /const needPassword = Math\.max\(1, passwordItems\(items\)\.length\);/);
  assert.match(
    body,
    /await open\(\s*withChosenRows\(\s*link,\s*scan\.bundleIdentifier,\s*app\.path,\s*items\.map\(\(item\) => item\.path\),?\s*\),?\s*\);/,
  );
  assert.doesNotMatch(uninstall, /\.filter\(\(item\) => item\.requiresAdmin\)/, "Mint's flag alone never counts");
});
