import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as install from "../src/install-mint.ts";

// VM walk 2 12-03 W2-Q1: "Install Mint" ran `brew install --cask dzg-studio/mint/mint`, which installed Mint in 24.4 s
// and then, in the same command, ran Homebrew's own cleanup: other apps' cached installers (Claude Code, Codex,
// Discord, Figma, Notion, Slack, Spotify, VS Code, Zoom…), old formula versions, and an autoremove of `openssl@3` and
// `icu4c@78` (`evidence/walk/R7/homebrew-install.log`). `man brew`: "Unless $HOMEBREW_NO_INSTALL_CLEANUP is set, brew
// cleanup will then be run for the installed formulae and casks or, every 30 days, for all packages";
// "HOMEBREW_NO_AUTOREMOVE: If set, calls to brew cleanup and brew uninstall will not automatically remove unused
// formula dependents". Here a script stands in for `brew` and writes down the variables and arguments it was started
// with; the module's own spawn starts it, for the install (Install Mint) and the upgrade (Update Mint).

const api = install as Record<string, any>;

/** A `brew` that records what it was started with into `seen.txt`, prints Homebrew's success line and exits 0. */
function recordingBrew(t: { after: (fn: () => void) => void }) {
  const root = mkdtempSync(join(tmpdir(), "mint-brew-only-mint-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  mkdirSync(bin);
  const brew = join(bin, "brew");
  const seen = join(root, "seen.txt");
  writeFileSync(
    brew,
    [
      "#!/bin/sh",
      `{`,
      `  echo "args=$*"`,
      `  echo "HOMEBREW_NO_INSTALL_CLEANUP=\${HOMEBREW_NO_INSTALL_CLEANUP-<unset>}"`,
      `  echo "HOMEBREW_NO_AUTOREMOVE=\${HOMEBREW_NO_AUTOREMOVE-<unset>}"`,
      `  echo "HOMEBREW_NO_ENV_HINTS=\${HOMEBREW_NO_ENV_HINTS-<unset>}"`,
      `  echo "SUDO_ASKPASS=\${SUDO_ASKPASS-<unset>}"`,
      `  echo "HOME=\${HOME-<unset>}"`,
      `} > '${seen}'`,
      "echo '🍺  mint was successfully installed!'",
      "exit 0",
      "",
    ].join("\n"),
  );
  chmodSync(brew, 0o755);
  const read = () =>
    Object.fromEntries(
      readFileSync(seen, "utf8")
        .trim()
        .split("\n")
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
    );
  return { brew, read };
}

test("W2-Q1: Install Mint's Homebrew run cleans nothing and autoremoves nothing", async (t) => {
  const { brew, read } = recordingBrew(t);
  const result = await install.installWithBrew(brew, () => {});
  assert.equal(result.ok, true);
  const seen = read();
  assert.equal(seen.args, "install --cask dzg-studio/mint/mint");
  assert.equal(seen.HOMEBREW_NO_INSTALL_CLEANUP, "1", "Homebrew's cleanup after an install must be off");
  assert.equal(seen.HOMEBREW_NO_AUTOREMOVE, "1", "Homebrew's autoremove of unused formulae must be off");
  assert.equal(seen.HOMEBREW_NO_ENV_HINTS, "1");
  assert.equal(seen.SUDO_ASKPASS, "/usr/bin/false", "never a password");
  assert.equal(seen.HOME, process.env.HOME, "Homebrew still gets the caller's own variables");
});

test("W2-Q1: Update Mint's Homebrew upgrade cleans nothing and autoremoves nothing", async (t) => {
  const { brew, read } = recordingBrew(t);
  const result = await install.upgradeWithBrew(brew, () => {});
  assert.equal(result.ok, true);
  const seen = read();
  assert.equal(seen.args, "upgrade --cask --greedy dzg-studio/mint/mint");
  assert.equal(seen.HOMEBREW_NO_INSTALL_CLEANUP, "1");
  assert.equal(seen.HOMEBREW_NO_AUTOREMOVE, "1");
});

test("W2-Q1: the environment the spawn gets overrides a caller's empty or opposite setting", () => {
  assert.equal(typeof api.brewEnvironment, "function", "brewEnvironment is missing");
  const env = api.brewEnvironment("/opt/homebrew/bin/brew", {
    HOME: "/Users/someone",
    HOMEBREW_NO_INSTALL_CLEANUP: "",
    HOMEBREW_NO_AUTOREMOVE: "",
    HOMEBREW_CACHE: "/tmp/cache",
  });
  assert.equal(env.HOMEBREW_NO_INSTALL_CLEANUP, "1");
  assert.equal(env.HOMEBREW_NO_AUTOREMOVE, "1");
  assert.equal(env.HOME, "/Users/someone");
  assert.equal(env.HOMEBREW_CACHE, "/tmp/cache", "the person's own Homebrew settings stay");
  assert.equal(env.PATH, "/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin");
});
