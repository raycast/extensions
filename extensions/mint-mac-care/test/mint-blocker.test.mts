import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  appForCLI,
  blockedError,
  blockerFor,
  BLOCKER_WORDS,
  MINT_APP_REFUSALS,
  mintAppStamp,
  onMintBlocked,
  reportMintBlocked,
  stillBlocked,
} from "../src/mint-blocker.ts";

function fakeApp(root: string, name = "Mint.app"): string {
  const app = join(root, name);
  mkdirSync(join(app, "Contents/Resources"), { recursive: true });
  writeFileSync(join(app, "Contents/Info.plist"), "<plist/>");
  return app;
}

test("Yukun's Mac on 11-23: a Direct mint-cli in Homebrew's bin, TestFlight Mint in Applications → Mint Direct", () => {
  const root = mkdtempSync(join(tmpdir(), "mint-blocker-"));
  const app = fakeApp(root);
  const cli = join(root, "mint-cli");
  writeFileSync(cli, "");
  const ids: Record<string, string> = { [app]: "com.mint.appstore" };
  const blocker = blockerFor(MINT_APP_REFUSALS.signature, cli, { paths: [app], bundleID: (path) => ids[path] });
  assert.equal(blocker, "other-edition");
  rmSync(root, { recursive: true, force: true });
});

test("a Mint Direct that fails its check is reinstalled; no app at all is installed", () => {
  const root = mkdtempSync(join(tmpdir(), "mint-blocker-"));
  const app = fakeApp(root);
  const cli = join(root, "mint-cli");
  writeFileSync(cli, "");
  assert.equal(
    blockerFor(MINT_APP_REFUSALS.signature, cli, { paths: [app], bundleID: () => "com.mint.app" }),
    "untrusted",
  );
  assert.equal(
    blockerFor(MINT_APP_REFUSALS.signature, cli, { paths: [join(root, "nowhere/Mint.app")], bundleID: () => "x" }),
    "not-found",
  );
  assert.equal(blockerFor(MINT_APP_REFUSALS.missing, cli, { paths: [app] }), "not-found");
  rmSync(root, { recursive: true, force: true });
});

test("any other error is not a blocker: it keeps its own words", () => {
  for (const message of [
    undefined,
    "",
    "This did not finish. Try again in a moment.",
    "Your Mac is busy right now. Try again in a moment.",
  ]) {
    assert.equal(blockerFor(message, "/nowhere/mint-cli", { paths: [] }), undefined);
  }
});

test("a mint-cli inside an app (or Homebrew's link to it) is judged by that app, as mint-cli itself does", () => {
  const root = mkdtempSync(join(tmpdir(), "mint-blocker-"));
  const inside = fakeApp(root, "Inside.app");
  const other = fakeApp(root, "Other.app");
  const cli = join(inside, "Contents/Resources/mint-cli");
  writeFileSync(cli, "");
  const link = join(root, "linked-mint-cli");
  symlinkSync(cli, link);
  assert.ok(appForCLI(cli, [other])?.endsWith("/Inside.app"));
  assert.ok(appForCLI(link, [other])?.endsWith("/Inside.app"));
  assert.equal(appForCLI(join(root, "loose-mint-cli"), [other]), other);
  rmSync(root, { recursive: true, force: true });
});

test("a blocker is kept until the app in Applications is installed, replaced or removed", () => {
  const root = mkdtempSync(join(tmpdir(), "mint-blocker-"));
  const app = fakeApp(root);
  const paths = [app, join(root, "home/Mint.app")];
  const held = { status: "other-edition" as const, stamp: mintAppStamp(paths) };
  assert.equal(stillBlocked(held, mintAppStamp(paths)), "other-edition");
  // The person drags Mint Direct over it: a new Info.plist.
  rmSync(app, { recursive: true, force: true });
  fakeApp(root);
  assert.equal(stillBlocked(held, mintAppStamp(paths)), undefined);
  rmSync(app, { recursive: true, force: true });
  assert.equal(stillBlocked(held, mintAppStamp(paths)), undefined);
  assert.equal(stillBlocked(undefined, mintAppStamp(paths)), undefined);
  rmSync(root, { recursive: true, force: true });
});

test("with a page open the refusal is quiet (the page says what to do); without one its words say it", () => {
  assert.equal(reportMintBlocked("other-edition"), false);
  const loud = blockedError("other-edition", false);
  assert.notEqual(loud.name, "AbortError");
  assert.equal(loud.message, BLOCKER_WORDS["other-edition"]);

  const seen: string[] = [];
  const stop = onMintBlocked((blocker) => seen.push(blocker));
  assert.equal(reportMintBlocked("untrusted"), true);
  assert.deepEqual(seen, ["untrusted"]);
  stop();
  assert.equal(reportMintBlocked("untrusted"), false);
  // usePromise passes over an AbortError without "Failed to fetch latest data".
  assert.equal(blockedError("untrusted", true).name, "AbortError");
});

test("the words name the one step and never Mint's raw refusal", () => {
  for (const words of Object.values(BLOCKER_WORDS)) {
    assert.ok(words.includes("press ↵"), words);
    assert.ok(!words.includes("signature verification"), words);
  }
});
