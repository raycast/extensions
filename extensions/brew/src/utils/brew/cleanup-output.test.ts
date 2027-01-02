/**
 * Reading `brew cleanup` output.
 *
 * Output lines are from real runs on 2026-12-18 (Homebrew 7.0.21), except the
 * autoremove, prune and link lines, which follow `cleanup.rb` word for word.
 */

import { describe, expect, it } from "vitest";
import { parseCleanup, unprotected } from "./cleanup-output";

const roots = { cellar: "/opt/homebrew/Cellar", repository: "/opt/homebrew" };

describe("parseCleanup", () => {
  it("reads old versions, downloads, logs and caches from a dry run", () => {
    const { items } = parseCleanup(
      [
        "Would remove: /opt/homebrew/Cellar/caddy/2.11.4 (37 files, 46.5MB)",
        "Would remove: /Users/me/Library/Caches/Homebrew/ada-url_bottle_manifest--4.1.1_1 (22.3KB)",
        "Would remove: /Users/me/Library/Caches/Homebrew/axe--2.3.0.tar.gz (25.1MB)",
        "Would remove: /Users/me/Library/Caches/Homebrew/Cask/devin-desktop@next--3.14.31833+next.a165,a165.dmg (438.6MB)",
        "Would remove: /Users/me/Library/Logs/Homebrew/omlx (6 files, 1.3MB)",
        "==> This operation would free approximately 5.4GB of disk space.",
      ].join("\n"),
      "",
      roots,
    );

    expect(items.map(({ kind, name, version, size }) => [kind, name, version, size])).toEqual([
      ["keg", "caddy", "2.11.4", "46.5MB"],
      ["download", "ada-url", "4.1.1_1", "22.3KB"],
      ["download", "axe", "2.3.0", "25.1MB"],
      ["download", "devin-desktop@next", "3.14.31833+next.a165,a165", "438.6MB"],
      ["other", "omlx", undefined, "1.3MB"],
    ]);
    expect(items[0].bytes).toBe(46_500_000);
    expect(items[4].detail).toBe("6 files");
  });

  it("gives a real run the same ids as its dry run", () => {
    const dry = parseCleanup("Would remove: /opt/homebrew/Cellar/node/26.13.1_2 (2,077 files, 75.3MB)", "", roots);
    const run = parseCleanup("Removing: /opt/homebrew/Cellar/node/26.13.1_2... (2,077 files, 75.3MB)", "", roots);
    expect(run.items).toEqual(dry.items);
  });

  it("lists the formulae autoremove would uninstall, and matches them when it does", () => {
    const dry = parseCleanup(
      "==> Would autoremove 2 unneeded formulae:\nada-url\nsome/tap/libfoo\nWould remove: /opt/homebrew/Cellar/xz/5.8.4 (96 files, 2.7MB)",
      "",
      roots,
    );
    expect(dry.items.map((i) => [i.kind, i.name])).toEqual([
      ["dependency", "ada-url"],
      ["dependency", "libfoo"],
      ["keg", "xz"],
    ]);

    const run = parseCleanup(
      "==> Autoremoving 2 unneeded formulae:\nada-url\nsome/tap/libfoo\nUninstalling /opt/homebrew/Cellar/ada-url/4.1.1... (56 files, 1.1MB)",
      "",
      roots,
    );
    // Only what was actually uninstalled counts as removed.
    expect(run.items.map((i) => i.id)).toEqual([dry.items[0].id]);
  });

  it("reads pruned caches, broken links and empty directories", () => {
    const { items } = parseCleanup(
      [
        "Would prune 12 files from: /Users/me/Library/Caches/Homebrew/go_mod_cache",
        "Would remove (broken link): /opt/homebrew/bin/gone",
        "Would remove (empty directory): /opt/homebrew/share/empty",
      ].join("\n"),
      "",
      roots,
    );
    expect(items.map((i) => [i.kind, i.name, i.detail])).toEqual([
      ["other", "go_mod_cache", "12 files"],
      ["other", "gone", "Broken link"],
      ["other", "empty", "Empty directory"],
    ]);
  });

  it("names a hashed cache after its folder", () => {
    const { items } = parseCleanup(
      "Removing: /Users/me/Library/Caches/Homebrew/bootsnap/7413b7d383646beb6dd2d71a085b08b79ef4a700e3fa76412692fb7b6d98656e... (852 files, 8.1MB)",
      "",
      roots,
    );
    expect(items[0].name).toBe("bootsnap");
    expect(items[0].label).toBe("7413b7d"); // Homebrew keeps one folder per Ruby setup, so two can show at once
  });

  it("tells a bottle from its manifest, which share a name and version", () => {
    const { items } = parseCleanup(
      [
        "Would remove: /Users/me/Library/Caches/Homebrew/node--26.15.0 (21.2MB)",
        "Would remove: /Users/me/Library/Caches/Homebrew/node_bottle_manifest--26.15.0 (39.3KB)",
      ].join("\n"),
      "",
      roots,
    );
    expect(items.map(({ name, version, label }) => [name, version, label])).toEqual([
      ["node", "26.15.0", undefined],
      ["node", "26.15.0", "Manifest"],
    ]);
  });

  it.each([
    "Could not cleanup old kegs! Fix your permissions on:", // up to Homebrew 7.0.22
    "Could not remove these old kegs. Make sure you can write to:", // from 7.0.23
  ])("reports the failed keg and why Homebrew skipped another: %s", (error) => {
    const { denied, skipped, freed } = parseCleanup(
      "==> This operation has freed approximately 7.5GB of disk space.",
      [
        "Warning: Permission denied @ apply2files - /opt/homebrew/Cellar/caddy/2.11.4/bin/caddy",
        "Warning: Skipping /opt/homebrew/Cellar/node/26.15.0: most recent version 26.15.1 not installed",
        "Warning: Skipping (old) /opt/homebrew/Cellar/jq/1.7 due to it being pinned",
        `Error: ${error}`,
        "  /opt/homebrew/Cellar/caddy/2.11.4",
        "  /opt/homebrew/Cellar/nginx/1.29.0",
      ].join("\n"),
      roots,
    );
    expect(denied).toEqual(["/opt/homebrew/Cellar/caddy/2.11.4", "/opt/homebrew/Cellar/nginx/1.29.0"]);
    expect(skipped.map((s) => [s.name, s.version, s.reason, s.needsUpgrade])).toEqual([
      ["node", "26.15.0", "26.15.1 not installed", true],
      ["jq", "1.7", "Pinned", false],
    ]);
    expect(freed).toBe("7.5GB");
  });
});

// Real stderr: HOMEBREW_NO_CLEANUP_FORMULAE=jq,caddy brew cleanup --dry-run caddy
describe("unprotected", () => {
  const refusal = (name: string) =>
    `Error: Refusing to clean ${name} because it is listed in HOMEBREW_NO_CLEANUP_FORMULAE!`;

  it("passes when Homebrew refuses every exempt formula", () => {
    expect(unprotected(["caddy", "axe"], [refusal("caddy"), refusal("cameroncooke/axe/axe")].join("\n"))).toEqual([]);
  });

  it("names a formula Homebrew would still clean up", () => {
    expect(unprotected(["caddy", "node"], refusal("caddy"))).toEqual(["node"]);
    expect(unprotected(["node"], "")).toEqual(["node"]);
  });
});
