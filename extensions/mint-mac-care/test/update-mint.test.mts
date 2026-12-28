import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fetchRetrying, installPrimary, installSteps, INSTALL_WORDS, trashName } from "../src/install-mint.ts";
import { UPDATE_WORDS, latestFromAppcast, latestMintVersion } from "../src/update-mint.ts";

// One proposal, one yes, then Raycast does it (Yukun, 2026-11-14: "版本太旧，你就直接 propose 用户就是要不要升级").

const src = new URL("../src/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, src), "utf8");

test("the row names the newest version the public feed has", () => {
  // The paid appcast's items, as published on 2026-11-14 (1.2.2 build 122 first, 1.2.1 build 121 next).
  const xml = `<rss><channel>
    <item><sparkle:version>122</sparkle:version><sparkle:shortVersionString>1.2.2</sparkle:shortVersionString></item>
    <item><sparkle:version>121</sparkle:version><sparkle:shortVersionString>1.2.1</sparkle:shortVersionString></item>
    <item><sparkle:shortVersionString>1.0.100</sparkle:shortVersionString></item>
  </channel></rss>`;
  assert.equal(latestFromAppcast(xml), "1.2.2");
  assert.equal(latestFromAppcast("<rss></rss>"), undefined);
  assert.equal(UPDATE_WORDS.title("1.2.2"), "Mint 1.2.2 is ready");
  assert.equal(UPDATE_WORDS.title(undefined), "A new Mint is ready");
});

test("a network failure is tried again quietly twice, then answered", async () => {
  let calls = 0;
  const flaky = (async () => {
    calls++;
    if (calls < 3) throw new Error("offline");
    return new Response("<sparkle:shortVersionString>1.2.2</sparkle:shortVersionString>");
  }) as typeof fetch;
  assert.equal((await fetchRetrying("https://x", {}, [0, 0], flaky)).status, 200);
  assert.equal(calls, 3);
  calls = 0;
  const down = (async () => {
    calls++;
    throw new Error("offline");
  }) as typeof fetch;
  await assert.rejects(fetchRetrying("https://x", {}, [0, 0], down), /offline/);
  assert.equal(calls, 3);
  calls = 0;
  const missing = (async () => {
    calls++;
    return new Response("", { status: 404 });
  }) as typeof fetch;
  assert.equal((await fetchRetrying("https://x", {}, [0, 0], missing)).status, 404);
  assert.equal(calls, 1, "a 404 is an answer, not a network failure");
  assert.equal(await latestMintVersion(down), undefined);
});

test("the old Mint goes to the Trash under a name of its own, never deleted", () => {
  const taken = new Set(["/T/Mint 1.0.79.app", "/T/Mint 1.0.79 2.app"]);
  assert.equal(
    trashName("/T", "Mint 1.0.79", (path) => taken.has(path)),
    "/T/Mint 1.0.79 3.app",
  );
  assert.equal(
    trashName("/T", "Mint 1.2.1", (path) => taken.has(path)),
    "/T/Mint 1.2.1.app",
  );
  const install = read("install-mint.ts");
  // Behaviour: install-rollback.test.mts ("Mint 1.2.6.app" in the Trash once the new copy is in place).
  assert.match(install, /trashName\(options\.trash[\s\S]*?placeApp\(staging, appPath, old/);
  assert.doesNotMatch(install, /rmSync\(appPath/);
});

test("a stopped copy is Raycast's to try again; a missing permission is the person's drag", () => {
  assert.equal(installPrimary({ otherEdition: false, dmg: "/s/Mint.dmg", why: "copy-failed" }), "install");
  assert.equal(installSteps({ otherEdition: false, dmg: "/s/Mint.dmg", why: "copy-failed" }), INSTALL_WORDS.retryCopy);
  assert.equal(installPrimary({ otherEdition: false, dmg: "/s/Mint.dmg", why: "permission" }), "open-dmg");
});

test("every blocker is one proposal: too old → Update Mint, unverified → Reinstall Mint, busy → quiet rechecks", () => {
  const page = read("missing-mint.tsx");
  assert.match(page, /resolution\.status === "incompatible"\) return <UpdateMint onDone=\{onRetry\} \/>/);
  assert.match(page, /resolution\.status === "untrusted"\) return <InstallMint onRetry=\{onRetry\} reinstall \/>/);
  assert.match(page, /const QUIET_RECHECKS = 2;/);
  assert.doesNotMatch(page + read("confirm-in-mint.tsx"), /Check for Updates/);
  assert.match(read("confirm-in-mint.tsx"), /<UpdateMint command=\{command\} onDone=\{onRetry\} \/>/);
  const view = read("update-mint.ts");
  // Asks only when Mint is open (it restarts), Homebrew's cask when Homebrew installed Mint, else the verified DMG.
  assert.match(view, /running && !\(await options\.confirm\(\)\)/);
  assert.match(view, /brewInstalledMint\(brewFirst\)[\s\S]*?upgradeWithBrew/);
  assert.match(view, /replace: "mint-direct"/);
  // Quit by bundle id, never by path: the copy in Applications is the one asked, helpers are never touched.
  const update = read("update-mint.ts");
  assert.match(update, /runningApplicationsWithBundleIdentifier\("\$\{MINT_BUNDLE_ID\}"\)/);
  assert.doesNotMatch(update, /pkill|killall|kill -9|forceTerminate/);
  assert.match(read("install-mint.ts"), /\["upgrade", "--cask", "--greedy", MINT_CASK\]/);
});
