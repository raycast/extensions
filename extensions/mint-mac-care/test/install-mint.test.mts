import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  INSTALL_DMG_IN_RAYCAST,
  INSTALL_WORDS,
  MINT_BREW_INSTALL,
  MINT_DMG_URL,
  downloadedBytes,
  downloadedMintDMG,
  installPrimary,
  installSteps,
  lastBrewError,
  mountPointOf,
  notarized,
  progressFigure,
  releaseHash,
  stageOf,
} from "../src/install-mint.ts";
import { refusedHere } from "../src/mint-panes.ts";
import { mintSetupFinished } from "../src/mint-saved.ts";

// Installing Mint from Raycast and opening Mint where a step needs its window (Yukun, 2026-11-13).

const src = new URL("../src/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, src), "utf8");
const folder = () => mkdtempSync(join(tmpdir(), "mint-install-"));

test("Homebrew's own lines become the page's stages, in order", () => {
  // Homebrew 4 and 5 lines, as `brew install --cask` prints them without a terminal.
  const lines = [
    "==> Auto-updating Homebrew...",
    "==> Fetching newest version of Homebrew...",
    "==> Tapping dzg-studio/mint",
    "Cloning into '/opt/homebrew/Library/Taps/dzg-studio/homebrew-mint'...",
    "==> Fetching downloads for: mint",
    "==> Downloading https://github.com/dzg-studio/mint-releases/releases/download/v1.2.2/Mint-1.2.2-macOS.dmg",
    "==> Installing Cask mint",
    "==> Moving App 'Mint.app' to '/Applications/Mint.app'",
    "==> Linking Binary 'mint-cli' to '/opt/homebrew/bin/mint-cli'",
    "🍺  mint was successfully installed!",
  ];
  assert.deepEqual(lines.map(stageOf), [
    "updating",
    "updating",
    "tapping",
    undefined,
    "downloading",
    "downloading",
    "installing",
    "installing",
    "installing",
    "done",
  ]);
  assert.equal(stageOf("Warning: Not upgrading mint, the latest version is already installed"), undefined);
});

test("a failure toast says Homebrew's last error, without its prefix", () => {
  assert.equal(
    lastBrewError([
      "==> Installing Cask mint",
      "Error: It seems there is already an App at '/Applications/Mint.app'.",
      "",
    ]),
    "It seems there is already an App at '/Applications/Mint.app'.",
  );
  assert.equal(lastBrewError(["==> Downloading", "curl: (6) Could not resolve host"]), undefined);
});

test("one ↵ installs; after a fallback ↵ opens the installer left for the person; nothing while it installs", () => {
  assert.equal(installPrimary({ otherEdition: false }), "install");
  assert.equal(installPrimary({ otherEdition: true }), "install");
  assert.equal(installPrimary({ otherEdition: false, progress: "working" }), "none");
  assert.equal(installPrimary({ otherEdition: false, progress: { bytes: 5, total: 10 } }), "none");
  assert.equal(installPrimary({ otherEdition: false, dmg: "/x/Mint.dmg", why: "permission" }), "open-dmg");
});

test("one progress row: a percentage when the size is known, what arrived when not", () => {
  assert.equal(progressFigure({ bytes: 45_677_693, total: 91_355_386 }), "50%");
  assert.equal(progressFigure({ bytes: 91_355_386, total: 91_355_386 }), "99%");
  assert.equal(progressFigure({ bytes: 42_000_000 }), "42 MB");
  assert.equal(progressFigure("working"), "");
  assert.match(
    installSteps({ otherEdition: false, progress: { bytes: 1, total: 2 } }),
    /^\*\*Installing Mint…\*\* 50%/,
  );
  assert.match(
    installSteps({ otherEdition: false }),
    /^Press ↵ to install Mint\. This command opens as soon as Mint is ready\.$/,
  );
  const left = installSteps({ otherEdition: false, dmg: "/x/Mint.dmg", why: "permission" });
  assert.ok(left.startsWith(INSTALL_WORDS.finish) && left.includes(INSTALL_WORDS.why.permission), left);
});

test("the DMG comes through the Raycast link and is checked before anything is copied", () => {
  assert.equal(new URL(MINT_DMG_URL).searchParams.get("src"), "raycast-download");
  // The website's ETag is the release's sha256 (website/functions/Mint.dmg.js, RELEASE_ETAG).
  const sha = "1f343fa0b00eba246c6238ff3fec93460b980e2d37dcb233e3f316c440f30834";
  assert.equal(releaseHash(`"${sha}"`), sha);
  assert.equal(releaseHash('W/"abc"'), undefined);
  assert.equal(releaseHash(null), undefined);
  const plist = `<dict><key>dev-entry</key><string>/dev/disk9s1</string><key>mount-point</key><string>/Volumes/Mint 1</string></dict>`;
  assert.equal(mountPointOf(plist), "/Volumes/Mint 1");
  assert.equal(mountPointOf("<dict></dict>"), undefined);
  // spctl's words for Mint 1.2.2 as copied on 2026-11-14 (accepted, Notarized Developer ID, DZG Studio).
  assert.equal(
    notarized(
      "Mint.app: accepted\nsource=Notarized Developer ID\norigin=Developer ID Application: DZG Studio LLC (DRV5ZMT5U8)",
      "Mint.app",
    ),
    true,
  );
  assert.equal(notarized("Mint.app: accepted\nsource=Developer ID\n", "Mint.app"), false);
  assert.equal(notarized("Mint.app: rejected\nsource=Notarized Developer ID", "Mint.app"), false);
  const install = read("install-mint.ts");
  // The copy lands under a hidden name and is renamed into place; another app named Mint is replaced only when
  // asked (the update: Mint signed by DZG Studio; the reinstall: after the person's yes).
  assert.match(install, /if \(present && !options\.replace\) \{[\s\S]*?why: "other-edition"/);
  assert.match(install, /rename\(staging, appPath\)/);
});

test("the page finds the DMG the browser saved today, not an older one or another app's", () => {
  const downloads = folder();
  const now = Date.now();
  for (const name of ["Mint.dmg", "Mint (1).dmg", "Minty Fresh.zip", "Spearmint.dmg", "Old Mint.dmg"]) {
    writeFileSync(join(downloads, name), "x");
  }
  const at = (name: string, ago: number) => utimesSync(join(downloads, name), (now - ago) / 1000, (now - ago) / 1000);
  at("Mint.dmg", 60_000);
  at("Mint (1).dmg", 30_000);
  at("Spearmint.dmg", 1_000);
  assert.equal(downloadedMintDMG(now, downloads), join(downloads, "Mint (1).dmg"));
  at("Mint (1).dmg", 2 * 24 * 60 * 60_000);
  at("Mint.dmg", 2 * 24 * 60 * 60_000);
  assert.equal(downloadedMintDMG(now, downloads), undefined);
  assert.equal(downloadedMintDMG(now, join(downloads, "missing")), undefined);
});

test("the download size is read from Homebrew's partial file, only from this install", () => {
  const cache = folder();
  const started = Date.now() - 5_000;
  writeFileSync(join(cache, "abc--Mint-1.2.2-macOS.dmg.incomplete"), Buffer.alloc(2048));
  writeFileSync(join(cache, "def--Other-1.0.dmg.incomplete"), Buffer.alloc(9999));
  assert.equal(downloadedBytes(started, cache), 2048);
  assert.equal(downloadedBytes(Date.now() + 60_000, cache), undefined);
});

test("Homebrew never runs with sudo or asks for a password", () => {
  const install = read("install-mint.ts");
  assert.equal(MINT_BREW_INSTALL, "brew install --cask dzg-studio/mint/mint");
  assert.match(install, /stdio: \["ignore", "pipe", "pipe"\]/);
  assert.match(install, /SUDO_ASKPASS: "\/usr\/bin\/false"/);
  assert.doesNotMatch(install.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), /["'`]sudo["'`]/);
  // The page checks again on its own, with no codesign until a mint-cli is there.
  assert.match(read("missing-mint.tsx"), /if \(mintCLIPresent\(\)\) \{[\s\S]*?\}\s*onRetry\(\);/);
});

test("Mac Status offers Open Mint until Mint's first run has finished", () => {
  const dir = folder();
  const config = join(dir, "config.json");
  assert.equal(mintSetupFinished(config), false, "never opened: no config");
  writeFileSync(config, JSON.stringify({ preferences: { hasCompletedOnboarding: false } }));
  assert.equal(mintSetupFinished(config), false);
  writeFileSync(config, JSON.stringify({ preferences: { hasCompletedOnboarding: true } }));
  assert.equal(mintSetupFinished(config), true);
  writeFileSync(config, JSON.stringify({ preferences: {} }));
  assert.equal(mintSetupFinished(config), true, "a config from before the flag");
  writeFileSync(config, "{not json");
  assert.equal(mintSetupFinished(config), true, "unreadable: no nagging");
  assert.match(read("mint-status.tsx"), /title="Finish Setting Up Mint"/);
});

test("a put-back macOS refused to Raycast offers Mint's own window", () => {
  assert.equal(refusedHere({ restoredCount: 1, failures: [{ why: "macos_refused" }] }), true);
  assert.equal(refusedHere({ restoredCount: 1, failures: [{ why: "not_in_trash" }] }), false);
  assert.equal(
    refusedHere(new Error("Put back 0 of 3. macOS did not allow the rest from here: undo it in Mint's Log.")),
    true,
  );
  assert.equal(refusedHere(new Error("Mint.app did not return a surface response.")), false);
  for (const file of ["mint-history.tsx", "mint-uninstall.tsx"]) {
    assert.match(read(file), /refusedHere\(/, file);
  }
});

test("the Store's other way is one constant: the browser download, then the installer it saved", () => {
  // Yukun, 2026-12-19: "Switch to Homebrew" (11-14 had been "Submit, explain checks"). Off: Raycast downloads no Mint.
  assert.equal(INSTALL_DMG_IN_RAYCAST, false);
  assert.equal(installPrimary({ otherEdition: false, browser: true }), "none");
  assert.equal(installPrimary({ otherEdition: false, browser: true, dmg: "/Users/a/Downloads/Mint.dmg" }), "open-dmg");
  assert.match(installSteps({ otherEdition: false, browser: true }), new RegExp(`^${INSTALL_WORDS.browser}`));
  const page = read("missing-mint.tsx");
  assert.match(page, /if \(result\.outcome === "browser"\) \{[\s\S]*?open\(MINT_DOWNLOAD_URL\)/);
  // `runInstall` takes the browser way when the constant is off (run in `install-after.test.mts`).
  assert.match(
    read("install-mint.ts"),
    /if \(!\(run\.inRaycast \?\? INSTALL_DMG_IN_RAYCAST\)\)\s*return viaBrew \? \{ outcome: "browser", brewStopped: true \} : \{ outcome: "browser" \};/,
  );
  assert.match(page, /else if \(browser && !left\) \{/);
});
