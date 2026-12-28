/**
 * `brew cleanup` on disk: planning, settling a run, and the pre-flight permission
 * check. Fixtures are parsed from brew output captured on 2026-12-18 (Homebrew
 * 7.0.21), except the autoremove, prune and link lines, which follow `cleanup.rb`
 * word for word.
 */

import { execSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  cleanupEnv,
  findBlocked,
  fixCommands,
  fixGroup,
  heldBack,
  inspectKeg,
  kegTap,
  singleCleanupProblem,
  isCellarKeg,
  planCleanup,
  settleCleanup,
  snapshotCleanup,
  stillInstalled,
  type BlockedKeg,
} from "./cleanup";
import { parseCleanup, type CleanupItem } from "./cleanup-output";

const roots = { cellar: "/opt/homebrew/Cellar", repository: "/opt/homebrew" };

describe("planCleanup", () => {
  const { items } = parseCleanup(
    [
      "Would remove: /opt/homebrew/Cellar/caddy/2.11.4 (37 files, 46.5MB)",
      "Would remove: /opt/homebrew/Cellar/caddy/2.11.3 (37 files, 46.5MB)",
      "Would remove: /opt/homebrew/Cellar/xz/5.8.4 (96 files, 2.7MB)",
      "Would remove: /Users/me/Library/Caches/Homebrew/caddy--2.11.4 (10MB)",
    ].join("\n"),
    "",
    roots,
  );

  it("leaves out every old version of a blocked formula, but not its downloads", () => {
    const plan = planCleanup(items, [{ name: "caddy" } as BlockedKeg]);
    expect(plan.items.map((i) => i.id)).toEqual([
      "/opt/homebrew/Cellar/xz/5.8.4",
      "/Users/me/Library/Caches/Homebrew/caddy--2.11.4",
    ]);
    expect(plan.bytes).toBe(12_700_000);
  });
});

describe("heldBack", () => {
  const item = (kind: string, name: string, id = `${kind}:${name}`) => ({ kind, name, id }) as CleanupItem;
  const keg = (path: string, dependency?: true) => ({ path, name: "caddy", dependency }) as BlockedKeg;

  it("finds the versions that wait for another version's fix", () => {
    const items = [
      item("keg", "caddy", "/c/1"),
      item("keg", "caddy", "/c/2"),
      item("download", "caddy"),
      item("keg", "jq"),
    ];
    expect(heldBack(items, [keg("/c/1")]).map((each) => each.id)).toEqual(["/c/2"]);
  });

  it("leaves out an unused dependency that has a blocked row of its own", () => {
    const items = [item("dependency", "caddy")];
    expect(heldBack(items, [keg("/c/1", true)])).toEqual([]);
    expect(heldBack(items, [keg("/c/1")])).toEqual(items);
  });
});

describe("settleCleanup", () => {
  let root: string;
  let disk: { cellar: string; repository: string };
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cleanup-"));
    disk = { cellar: join(root, "Cellar"), repository: root };
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const folder = (path: string) => {
    mkdirSync(join(root, path), { recursive: true });
    return join(root, path);
  };
  /** Review `dryRun`, let `act` stand in for brew, then settle what it printed. */
  const settle = (dryRun: string, act: () => void, stdout: string, stderr = "") => {
    const { items } = parseCleanup(dryRun, "", disk);
    const before = snapshotCleanup(items, disk);
    act();
    const { removed, failed } = settleCleanup(items, before, parseCleanup(stdout, stderr, disk));
    return { removed: removed.map((item) => item.name), failed: failed.map((item) => item.name) };
  };

  it("counts an announced removal only when it is really gone", () => {
    const gone = folder("cache/npm_cache");
    const stuck = folder("cache/cargo_cache"); // brew's rm_rf says nothing when this fails
    const lines = (verb: string) => `${verb}: ${gone} (1 files, 1MB)\n${verb}: ${stuck} (1 files, 1MB)`;
    expect(settle(lines("Would remove"), () => rmSync(gone, { recursive: true }), lines("Removing"))).toEqual({
      removed: ["npm_cache"],
      failed: ["cargo_cache"],
    });
  });

  it("reports a surviving empty folder, and counts the ones brew removes without naming", () => {
    const kept = folder("share/kept");
    const gone = folder("share/gone");
    const dryRun = `Would remove (empty directory): ${kept}\nWould remove (empty directory): ${gone}`;
    expect(settle(dryRun, () => rmSync(gone, { recursive: true }), `Pruned 1 directories from ${root}`)).toEqual({
      removed: ["gone"],
      failed: ["kept"],
    });
  });

  it("does not take credit for something another cleanup removed", () => {
    const path = folder("cache/npm_cache");
    const dryRun = `Would remove: ${path} (1 files, 1MB)`;
    expect(settle(dryRun, () => rmSync(path, { recursive: true }), "")).toEqual({ removed: [], failed: [] });
  });

  it("does not call it a failure when brew chose to keep something", () => {
    folder("Cellar/oniguruma/6.9.9"); // pinned in a terminal while the list was open
    const dryRun = "==> Would autoremove 1 unneeded formula:\noniguruma";
    expect(settle(dryRun, () => undefined, "")).toEqual({ removed: [], failed: [] });
  });

  it("goes by a dependency's versions, not the folder that holds them", () => {
    const version = folder("Cellar/oniguruma/6.9.9");
    writeFileSync(join(disk.cellar, "oniguruma", "notes.txt"), "mine"); // keeps the folder alive
    const dryRun = "==> Would autoremove 1 unneeded formula:\noniguruma";
    const run = `Uninstalling ${version}... (14 files, 1.4MB)`;
    expect(settle(dryRun, () => rmSync(version, { recursive: true }), run)).toEqual({
      removed: ["oniguruma"],
      failed: [],
    });
    folder("Cellar/oniguruma/6.9.9");
    expect(settle(dryRun, () => undefined, run)).toEqual({ removed: [], failed: ["oniguruma"] });
  });

  it("counts a pruned cache, whose folder stays, only if brew pruned it", () => {
    const path = folder("cache/go_cache");
    const dryRun = `Would prune 3 files from: ${path}`;
    const run = `Pruning 3 files from: ${path}...`;
    expect(settle(dryRun, () => undefined, run)).toEqual({ removed: ["go_cache"], failed: [] });
    expect(settle(dryRun, () => undefined, "")).toEqual({ removed: [], failed: [] });
    const warning = `Warning: Permission denied @ apply2files - ${path}/ab/cd`;
    expect(settle(dryRun, () => undefined, run, warning)).toEqual({ removed: [], failed: ["go_cache"] });
  });

  it("leaves a denied old version to its own section", () => {
    const keg = folder("Cellar/caddy/2.11.4");
    const denied = `Error: Could not cleanup old kegs! Fix your permissions on:\n  ${keg}`;
    expect(
      settle(`Would remove: ${keg} (1 files, 1MB)`, () => undefined, `Removing: ${keg}... (1 files, 1MB)`, denied),
    ).toEqual({ removed: [], failed: [] });
  });

  it("lists the leftover Ruby files git clean previews without a colon, and counts them", () => {
    const path = folder("Library/Homebrew/vendor/bundle/ruby/3.3.0");
    const dryRun = "Would remove Library/Homebrew/vendor/bundle/ruby/3.3.0/";
    expect(parseCleanup(dryRun, "", disk).items).toMatchObject([{ id: path, path, kind: "other" }]);
    expect(settle(dryRun, () => rmSync(path, { recursive: true }), "")).toEqual({ removed: ["3.3.0"], failed: [] });
  });
});

describe("cleanupEnv", () => {
  it("adds to the user's own HOMEBREW_NO_CLEANUP_FORMULAE rather than replacing it", () => {
    expect(cleanupEnv(["node", "caddy"], "jq,node").HOMEBREW_NO_CLEANUP_FORMULAE).toBe("jq,node,caddy");
    expect(cleanupEnv([], undefined)).not.toHaveProperty("HOMEBREW_NO_CLEANUP_FORMULAE");
  });
});

// This path reaches `sudo chown -R`, so anything but one exact keg is refused.
describe("isCellarKeg", () => {
  it.each([
    "/opt/homebrew/Cellar",
    "/opt/homebrew/Cellar/caddy",
    "/opt/homebrew/Cellar/caddy/..",
    "/opt/homebrew/Cellar/../../etc",
    "/opt/homebrew/Cellar/caddy/2.11.4/bin",
    "/opt/homebrew/Cellar2/caddy/2.11.4",
    "/etc/x/y",
  ])("refuses %s", (path) => {
    expect(isCellarKeg(path, roots.cellar)).toBe(false);
    expect(() =>
      fixCommands([{ path, name: "caddy" } as BlockedKeg], "me", roots.cellar, "/opt/homebrew/bin/brew"),
    ).toThrow();
  });

  it("accepts a keg and quotes what it passes to the shell", () => {
    expect(
      fixCommands(
        [{ path: "/opt/homebrew/Cellar/caddy/2.11.4", name: "caddy" } as BlockedKeg],
        "o'me",
        roots.cellar,
        "/opt/homebrew/bin/brew",
      ),
    ).toEqual([
      "sudo chown -R 'o'\\''me' /opt/homebrew/Cellar/caddy/2.11.4 && chmod -R u+rwX /opt/homebrew/Cellar/caddy/2.11.4",
      "/opt/homebrew/bin/brew cleanup caddy",
    ]);
  });
});

describe("fixGroup", () => {
  const keg = (name: string, version: string, dependency?: true): BlockedKeg =>
    ({ path: `/opt/homebrew/Cellar/${name}/${version}`, name, version, dependency }) as BlockedKeg;

  it("takes a formula's blocked old versions together, because brew removes them together", () => {
    const [old, older, other, inUse] = [
      keg("caddy", "2.11.4"),
      keg("caddy", "2.11.3"),
      keg("nginx", "1.1"),
      keg("caddy", "2.11.9", true),
    ];
    const group = fixGroup(older, [old, older, other, inUse]);
    expect(group).toEqual([older, old]);
    expect(fixCommands(group, "me", roots.cellar, "/opt/homebrew/bin/brew")).toEqual([
      "sudo chown -R me /opt/homebrew/Cellar/caddy/2.11.3 /opt/homebrew/Cellar/caddy/2.11.4 && chmod -R u+rwX /opt/homebrew/Cellar/caddy/2.11.3 /opt/homebrew/Cellar/caddy/2.11.4",
      "/opt/homebrew/bin/brew cleanup caddy",
    ]);
  });
});

describe("inspectKeg", () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) {
      chmodSync(join(dir, "caddy"), 0o755);
      chmodSync(join(dir, "caddy/2.11.4/bin"), 0o755);
      rmSync(dir, { recursive: true });
    }
  });
  const keg = (binMode: number) => {
    const cellar = mkdtempSync(join(tmpdir(), "cellar-"));
    made.push(cellar);
    const path = join(cellar, "caddy/2.11.4");
    mkdirSync(join(path, "bin"), { recursive: true });
    writeFileSync(join(path, "bin/caddy"), "");
    chmodSync(join(path, "bin"), binMode);
    return path;
  };

  it("finds a folder whose files cannot be deleted", async () => {
    const path = keg(0o555);
    expect(await inspectKeg(path)).toMatchObject({ path, name: "caddy", version: "2.11.4", folder: join(path, "bin") });
  });

  it("finds one in an unused dependency too, whose fix leaves the uninstall to the next cleanup", async () => {
    const path = keg(0o555);
    const disk = { cellar: join(path, "../.."), repository: "/opt/homebrew" };
    const { items } = parseCleanup("==> Would autoremove 1 unneeded formula:\ncaddy", "", disk);
    const [blocked] = await findBlocked(items, disk);
    expect(blocked).toMatchObject({ path, name: "caddy", dependency: true });
    expect(planCleanup(items, [blocked]).items).toEqual([]);
    expect(fixCommands([blocked], "me", disk.cellar, "/opt/homebrew/bin/brew")).toEqual([
      `sudo chown -R me ${path} && chmod -R u+rwX ${path}`,
    ]);
  });

  it("gives write access back to a folder you already own, which chown alone leaves read-only", async () => {
    const path = keg(0o555);
    const [fix] = fixCommands([{ path, name: "caddy" } as BlockedKeg], "me", join(path, "../.."), "brew");
    execSync(fix.split(" && ")[1]); // the half that needs no sudo: the folder is already ours
    expect(await inspectKeg(path)).toBeUndefined();
  });

  it("lists a version once when it is both old and part of an unused dependency", async () => {
    const path = keg(0o555);
    const disk = { cellar: join(path, "../.."), repository: "/opt/homebrew" };
    const dryRun = `==> Would autoremove 1 unneeded formula:\ncaddy\nWould remove: ${path} (1 files, 46.5MB)`;
    const blocked = await findBlocked(parseCleanup(dryRun, "", disk).items, disk);
    expect(blocked).toMatchObject([{ path, size: "46.5MB" }]);
    expect(blocked[0].dependency).toBeUndefined();
  });

  it("finds a read-only folder above the version, and fixes it without touching the other versions", async () => {
    const path = keg(0o755);
    const rack = join(path, "..");
    chmodSync(rack, 0o555);
    const blocked = (await inspectKeg(path)) as BlockedKeg;
    expect(blocked).toMatchObject({ path, folder: rack, rackBlocked: true });
    const [fix] = fixCommands([blocked], "me", join(rack, ".."), "brew");
    expect(fix).toBe(
      `sudo chown me ${rack} && sudo chown -R me ${path} && chmod u+rwX ${rack} && chmod -R u+rwX ${path}`,
    );
    execSync(fix.split(" && ").slice(2).join(" && "));
    expect(await inspectKeg(path)).toBeUndefined();
  });

  it("notices the folder above even when the version itself is blocked too", async () => {
    const path = keg(0o555);
    chmodSync(join(path, ".."), 0o555);
    expect(await inspectKeg(path)).toMatchObject({ folder: join(path, "bin"), rackBlocked: true });
  });

  it("drops a version that is already gone, so a retry does not fail on it", () => {
    const path = keg(0o755);
    const [here, gone] = [path, join(path, "../2.11.3")].map((each) => ({ path: each }) as BlockedKeg);
    expect(stillInstalled([gone, here])).toEqual([here]);
    expect(stillInstalled([gone])).toEqual([]);
  });

  it("passes a keg the user can delete", async () => {
    expect(await inspectKeg(keg(0o755))).toBeUndefined();
  });

  it("passes a keg that is already gone", async () => {
    expect(await inspectKeg("/nonexistent/Cellar/caddy/2.11.4")).toBeUndefined();
  });
});

describe("kegTap", () => {
  const receipt = (body: string) => {
    const path = join(mkdtempSync(join(tmpdir(), "keg-")), "axe/2.3.0");
    mkdirSync(path, { recursive: true });
    writeFileSync(join(path, "INSTALL_RECEIPT.json"), body);
    return path;
  };

  it("reads the tap a version was installed from", async () => {
    expect(await kegTap(receipt('{"source":{"tap":"cameroncooke/axe"}}'))).toBe("cameroncooke/axe");
  });

  it.each(["", "{}", '{"source":{"tap":7}}', "not json"])("has no tap for receipt %j", async (body) => {
    expect(await kegTap(receipt(body))).toBeUndefined();
  });

  it("has no tap without a receipt", async () => {
    expect(await kegTap(join(tmpdir(), "no-such-keg"))).toBeUndefined();
  });
});

describe("singleCleanupProblem", () => {
  const item = (kind: CleanupItem["kind"], name: string, path = `/opt/homebrew/Cellar/${name}/1.0`) =>
    ({ id: path, path, kind, name, bytes: 1 }) as CleanupItem;

  it("allows what brew would remove by name", () => {
    expect(
      singleCleanupProblem([item("download", "t3-code", "/c/t3-code--0.1.16")], [], [], "t3-code"),
    ).toBeUndefined();
  });

  it("refuses when brew would remove nothing, such as a download whose formula is gone", () => {
    expect(singleCleanupProblem([], [], [], "gone")).toMatch(/gone/);
  });

  it("refuses a run that would reach a blocked version, even under another name after a rename", () => {
    const keg = item("keg", "newname");
    expect(singleCleanupProblem([keg], [{ path: keg.path, name: "newname" } as BlockedKeg], [], "oldname")).toMatch(
      /permission/,
    );
  });

  it("refuses a run that would reach a package you skip", () => {
    expect(singleCleanupProblem([item("keg", "newname")], [], ["newname"], "oldname")).toMatch(/newname/);
  });
});
