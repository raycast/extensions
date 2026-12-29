import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHROMIUM_BROWSERS, detectBrowser, findProfile, getUserDataDirectory } from "../src/chromium.ts";

const createHome = () => mkdtempSync(join(tmpdir(), "browser-history-"));

function createHistory(profile: string, writtenAt: number) {
  mkdirSync(profile, { recursive: true });
  writeFileSync(join(profile, "History"), "");
  utimesSync(join(profile, "History"), writtenAt, writtenAt);
}

function userDataDirectory(home: string, browserId: string): string {
  const browser = CHROMIUM_BROWSERS.find(({ id }) => id === browserId);
  assert.ok(browser);
  return getUserDataDirectory(browser, home) ?? assert.fail(`${browserId} has no directory on this platform`);
}

test("the browser with the most recently written history wins, whatever the order in the list", () => {
  const home = createHome();
  createHistory(join(userDataDirectory(home, "Chrome"), "Default"), 100);
  createHistory(join(userDataDirectory(home, "Vivaldi"), "Default"), 200);

  const detected = detectBrowser(home);

  assert.equal(detected?.browser.id, "Vivaldi");
  assert.equal(detected?.profile, join(userDataDirectory(home, "Vivaldi"), "Default"));
});

test("a folder without access is skipped", () => {
  const home = createHome();
  const directory = userDataDirectory(home, "Chrome");
  createHistory(join(directory, "Default"), 100);
  mkdirSync(join(directory, "Locked"), { mode: 0 });
  try {
    assert.equal(detectBrowser(home)?.profile, join(directory, "Default"));
  } finally {
    chmodSync(join(directory, "Locked"), 0o700);
  }
});

test("no browser is detected without a history", () => {
  assert.equal(detectBrowser(createHome()), undefined);
});

test("the last used profile wins over the most recently written one, if it has a history", () => {
  const directory = createHome();
  createHistory(join(directory, "Default"), 100);
  createHistory(join(directory, "Profile 1"), 200);
  const profileWithLocalState = (localState: string) => {
    writeFileSync(join(directory, "Local State"), localState);
    return findProfile(directory);
  };

  assert.equal(findProfile(directory), join(directory, "Profile 1"));
  assert.equal(profileWithLocalState('{"profile":{"last_used":"Default"}}'), join(directory, "Default"));
  assert.equal(profileWithLocalState('{"profile":{"last_used":"Profile 9"}}'), join(directory, "Profile 1"));
  assert.equal(profileWithLocalState("not json"), join(directory, "Profile 1"));
});

test("a history kept directly in the user data directory is found", () => {
  const directory = createHome();
  createHistory(directory, 100);
  assert.equal(findProfile(directory), directory);
});
