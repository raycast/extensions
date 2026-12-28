import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { installFromDMG } from "../src/install-mint.ts";
import { quitScript } from "../src/uninstall-rules.ts";
import { UPDATE_WORDS, runUpdate } from "../src/update-mint.ts";

// The fixes the 2026-12-19 audit of the Store PR asked for, each checked where it lives.

const src = new URL("../src/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, src), "utf8");

/** A local server that answers every request with `body` and the given headers. */
async function serve(body: Buffer, headers: Record<string, string> = {}): Promise<{ url: string; close: () => void }> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Length": String(body.length), ...headers });
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/Mint.dmg`, close: () => server.close() };
}

test("a download that fails leaves no Mint.dmg in Raycast's support folder", async () => {
  // Too short to be Mint: a cut-off download.
  const short = await serve(Buffer.alloc(4_096));
  // Whole, but without the release's sha256: never copied, and not kept either.
  const unhashed = await serve(Buffer.alloc(1_200_000));
  try {
    for (const server of [short, unhashed]) {
      const folder = mkdtempSync(join(tmpdir(), "mint-dmg-"));
      const result = await installFromDMG(folder, () => undefined, {
        url: server.url,
        retryDelays: [],
        appPath: join(folder, "Applications", "Mint.app"),
      });
      assert.equal(result.outcome, "failed");
      assert.equal(existsSync(join(folder, "Mint.dmg")), false, server.url);
    }
  } finally {
    short.close();
    unhashed.close();
  }
});

test("a mismatched sha256 is refused and its download removed", async () => {
  const server = await serve(Buffer.alloc(1_200_000, 1), { ETag: `"${"0".repeat(64)}"` });
  try {
    const folder = mkdtempSync(join(tmpdir(), "mint-dmg-"));
    const result = await installFromDMG(folder, () => undefined, {
      url: server.url,
      retryDelays: [],
      appPath: join(folder, "Applications", "Mint.app"),
    });
    assert.deepEqual(result.outcome === "failed" ? result.why : result.outcome, "signature");
    assert.equal(existsSync(join(folder, "Mint.dmg")), false);
  } finally {
    server.close();
  }
});

test("Update Mint follows the installer switch: off, Raycast downloads no Mint and quits nothing", async () => {
  const events: string[] = [];
  const base = {
    appPath: "/Applications/Mint.app",
    running: async () => {
      events.push("running?");
      return true;
    },
    quit: async () => {
      events.push("quit");
      return true;
    },
    openMint: () => events.push("reopen"),
    installFromDMG: async () => {
      events.push("dmg");
      return { outcome: "failed" as const, why: "download" as const, detail: "" };
    },
    bundleVersion: async () => "1.2.6",
    dmgInRaycast: false,
  };
  const options = {
    wanted: "1.2.9",
    folder: tmpdir(),
    confirm: async () => {
      events.push("asked");
      return true;
    },
    started: () => undefined,
    onProgress: () => undefined,
  };
  // A Mint Homebrew did not install: Mint's own updater, nothing asked, nothing quit.
  const direct = await runUpdate(options, { ...base, findBrew: () => undefined });
  assert.deepEqual(direct, { outcome: "stopped", line: UPDATE_WORDS.inMint, next: "open-mint" });
  assert.deepEqual(events, []);
  // Homebrew's Mint whose upgrade failed: the Mint it quit opens again, and no DMG is downloaded.
  const viaBrew = await runUpdate(options, {
    ...base,
    findBrew: () => "/opt/homebrew/bin/brew",
    brewInstalledMint: () => true,
    upgradeWithBrew: async () => {
      events.push("brew");
      return { ok: false, why: "failed", lines: [] } as never;
    },
  });
  assert.deepEqual(viaBrew, { outcome: "stopped", line: UPDATE_WORDS.inMint, next: "open-mint", dmg: undefined });
  assert.deepEqual(events, ["running?", "asked", "quit", "brew", "reopen"]);
});

test("⌘⇧A on a plan without Auto Care opens the plan page on every Mac Status row", () => {
  const care = read("care-actions.tsx");
  assert.match(care, /export function LockedCareAction[\s\S]*?shortcut=\{SHORTCUT\}[\s\S]*?<PlanWall cli=\{cli\}/);
  const status = read("mint-status.tsx");
  assert.match(status, /const lockedCare = locked \? <LockedCareAction cli=\{cli\} version=\{version\} \/> : null;/);
  // Disk, Memory and each folder: the same key the detail pane names.
  assert.equal(status.match(/\{lockedCare\}/g)?.length, 3);
});

test("an app's bundle id can only name an app in the quit script", () => {
  assert.equal(quitScript("com.apple.Safari"), 'tell application id "com.apple.Safari" to quit');
  assert.equal(quitScript(undefined), undefined);
  assert.equal(quitScript(""), undefined);
  // A quote is escaped, and a trailing backslash can no longer swallow the closing quote.
  const hostile = quitScript('x" to quit\ndo shell script "touch /tmp/p\\');
  assert.equal(hostile, 'tell application id "x\\" to quitdo shell script \\"touch /tmp/p\\\\" to quit');
  // Inside the string literal, every quote is escaped: exactly two unescaped quotes remain.
  assert.equal(hostile!.replace(/\\\\/g, "").replace(/\\"/g, "").split('"').length - 1, 2);
});
