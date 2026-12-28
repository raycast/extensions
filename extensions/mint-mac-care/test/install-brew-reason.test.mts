import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as install from "../src/install-mint.ts";

// VM walk 12-03 V-I1: with Homebrew present, Install Mint showed "Installing Mint…" for about 18 s, then the DMG
// installed Mint; Homebrew had not (no Caskroom/mint), and nothing said why. `installWithBrew` resolves with
// Homebrew's last error, and the page read only `ok` (`installed = result.ok && mintCLIPresent()`): the reason was
// dropped. The same command from a shell installed Mint in 13 s, its output opening with Homebrew's tap-trust warning
// on stderr (`evidence/runs/W10/brew-manual.log`). Here a script stands in for `brew`; the module under test, its
// spawn and its reading of Homebrew's lines are the real ones.

const api = install as Record<string, any>;
const read = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");

const TRUST_WARNING = `Warning: The following taps are not trusted:
  wix-incubator/brew

Homebrew is currently ignoring formulae, casks and commands
from these taps because tap trust is required.`;

/** A `brew` that prints `lines` (stdout) and `errors` (stderr), then exits with `code`, and a support folder. */
function brewThat(t: { after: (fn: () => void) => void }, { lines = "", errors = "", code = 0 }) {
  const root = mkdtempSync(join(tmpdir(), "mint-brew-reason-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bin = join(root, "bin");
  mkdirSync(bin);
  const brew = join(bin, "brew");
  writeFileSync(join(root, "out.txt"), lines);
  writeFileSync(join(root, "err.txt"), errors);
  writeFileSync(brew, `#!/bin/sh\ncat '${root}/err.txt' >&2\ncat '${root}/out.txt'\nexit ${code}\n`);
  chmodSync(brew, 0o755);
  return { brew, support: join(root, "support"), root };
}

const brewLog = (support: string) => readFileSync(join(support, api.BREW_LOG ?? "homebrew-install.log"), "utf8");

test("V-I1: when Homebrew fails, the reason is kept in the extension's support folder and the DMG goes on", async (t) => {
  assert.equal(typeof api.installMintWithBrew, "function", "installMintWithBrew is missing");
  const { brew, support } = brewThat(t, {
    errors: `${TRUST_WARNING}\nError: Download failed on Cask 'mint' with message: Failure while executing curl\n`,
    lines: "==> Fetching downloads for: dzg-studio/mint/mint\n",
    code: 1,
  });
  const stages: string[] = [];
  const result = await api.installMintWithBrew(
    brew,
    support,
    (stage: string) => stages.push(stage),
    () => false,
  );
  assert.deepEqual(result, {
    installed: false,
    reason: "Download failed on Cask 'mint' with message: Failure while executing curl",
    logged: true,
    // Stopped part-way on its own: one more run may finish it (VM walk 8 12-19 I1).
    again: true,
  });
  assert.deepEqual(stages, ["downloading"]);
  const log = brewLog(support);
  assert.match(log, /Homebrew did not install Mint/);
  assert.match(log, /exit 1/);
  assert.match(log, /brew install --cask dzg-studio\/mint\/mint/);
  assert.match(log, /reason: Download failed on Cask 'mint'/);
  assert.match(log, /wix-incubator\/brew/, "Homebrew's own lines, stderr included");
  assert.match(log, /HOME (set|unset)/, "which of Homebrew's variables Raycast passed, not their values");
});

test("V-I1: a warning on stderr is not a failure; Homebrew that installs Mint installs it", async (t) => {
  assert.equal(typeof api.installMintWithBrew, "function", "installMintWithBrew is missing");
  const { brew, support } = brewThat(t, {
    errors: `${TRUST_WARNING}\n`,
    lines:
      "==> Installing Cask mint\n==> Moving App 'Mint.app' to '/Applications/Mint.app'\n🍺  mint was successfully installed!\n",
  });
  const result = await api.installMintWithBrew(
    brew,
    support,
    () => {},
    () => true,
  );
  assert.deepEqual(result, { installed: true, logged: true });
  assert.match(brewLog(support), /Homebrew installed Mint/);
});

test("V-I1: Homebrew that finishes with no mint-cli to be found says so, and the DMG goes on", async (t) => {
  const { brew, support } = brewThat(t, { lines: "🍺  mint was successfully installed!\n" });
  const result = await api.installMintWithBrew(
    brew,
    support,
    () => {},
    () => false,
  );
  assert.equal(result.installed, false);
  assert.match(result.reason, /no mint-cli/);
  assert.match(brewLog(support), /no mint-cli/);
});

test("V-I1: a brew that cannot start, and a log that cannot be written, still end in the DMG", async (t) => {
  const { root } = brewThat(t, {});
  const blocked = join(root, "a file, not a folder");
  writeFileSync(blocked, "");
  const result = await api.installMintWithBrew(
    join(root, "no-brew-here"),
    blocked,
    () => {},
    () => false,
  );
  assert.equal(result.installed, false);
  assert.match(result.reason, /ENOENT|not/i);
  assert.equal(result.logged, false);
  assert.ok(!existsSync(join(blocked, "homebrew-install.log")));
});

test("V-I1: the log keeps Homebrew's last lines only, each cut short, and is replaced on every run", async (t) => {
  const long = Array.from({ length: 5_000 }, (_, index) => `line ${index} ${"x".repeat(2_000)}`).join("\n");
  const { brew, support } = brewThat(t, { lines: `${long}\nError: the last one\n`, code: 1 });
  await api.installMintWithBrew(
    brew,
    support,
    () => {},
    () => false,
  );
  const first = brewLog(support);
  assert.ok(statSync(join(support, api.BREW_LOG)).size < 64 * 1024, "bounded");
  assert.match(first, /Error: the last one/);
  assert.doesNotMatch(first, /line 0 /);
  await api.installMintWithBrew(
    brew,
    support,
    () => {},
    () => false,
  );
  assert.equal(brewLog(support).split("Homebrew did not install Mint").length, 2, "one run per log");
});

test("V-I1: Install Mint runs Homebrew through the step that keeps the reason, then the DMG when it did not install", () => {
  const page = read("missing-mint.tsx");
  assert.match(page, /installMintWithBrew\(\s*\w+,\s*environment\.supportPath,/);
  assert.doesNotMatch(page, /result\.ok && mintCLIPresent\(\)/);
  const body = page.slice(page.indexOf("async function install()"));
  assert.ok(body.indexOf("installMintWithBrew(") < body.indexOf("installFromDMG("), "Homebrew first, then the DMG");
  // The order itself is `runInstall`'s, run in `install-after.test.mts` (Homebrew that failed, then the DMG).
  assert.match(body, /\/\/ Without Homebrew, or when it failed: the DMG, in Raycast\.\s+fromDMG: \(\) =>/);
});
