import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { openLink, resolveAddress, resolveChannel } from "../src/lib/voyager/address.ts";

const HOME = "/Users/tester";

test("prod address", () => {
  const address = resolveAddress("prod", HOME);
  assert.equal(address.scheme, "voyager");
  assert.equal(address.bundleId, "fm.voyager.Voyager");
  assert.equal(address.socketPath, "/Users/tester/Library/Application Support/Voyager/Plugins/voyager.sock");
});

test("proddebug differs from prod only in the socket name", () => {
  const address = resolveAddress("proddebug", HOME);
  assert.equal(address.scheme, "voyager-proddebug");
  assert.equal(address.bundleId, "fm.voyager.Voyager-proddebug");
  assert.equal(address.socketPath, "/Users/tester/Library/Application Support/Voyager/Plugins/voyager-proddebug.sock");
});

test("dev address", () => {
  const address = resolveAddress("dev", HOME);
  assert.equal(address.scheme, "voyager-dev");
  assert.equal(address.bundleId, "fm.voyager.Voyager.dev");
  assert.equal(address.socketPath, "/Users/tester/Library/Application Support/Voyager-Dev/Plugins/voyager-dev.sock");
});

test("store builds always use prod and ignore the override", () => {
  assert.equal(resolveChannel(false, undefined), "prod");
  assert.equal(resolveChannel(false, "dev"), "prod");
});

test("development builds use dev unless the override names another channel", () => {
  assert.equal(resolveChannel(true, undefined), "dev");
  assert.equal(resolveChannel(true, "prod\n"), "prod");
  assert.equal(resolveChannel(true, "proddebug"), "proddebug");
  assert.equal(resolveChannel(true, "nope"), "dev");
});

test("open link encodes a file URL and reveal appends the mode", () => {
  const address = resolveAddress("prod", HOME);
  assert.equal(
    openLink(address, "/Users/tester/My Docs", false),
    "voyager://open?url=file%3A%2F%2F%2FUsers%2Ftester%2FMy%2520Docs",
  );
  assert.equal(openLink(address, "/a/b.txt", true), "voyager://open?url=file%3A%2F%2F%2Fa%2Fb.txt&mode=reveal");
});

test("open link preserves literal percent escapes in file names", () => {
  const address = resolveAddress("prod", HOME);
  const filePath = "/Users/tester/report%20copy 100% #1.txt";
  const link = new URL(openLink(address, filePath, true));
  assert.equal(fileURLToPath(link.searchParams.get("url")!), filePath);
});
