import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  canRevalidateMintCLI,
  cliFileKey,
  KEPT_RESOLUTION_MS,
  keepableResolution,
  keptResolution,
  escapeMarkdown,
  formatBytes,
  formatSignedBytes,
  formatSignedCompact,
  isAtLeastVersion,
  isCompatibleMintCLIVersion,
  MINIMUM_APP_VERSION,
  nameSurfaceCommand,
  parseJSON,
  parseMintCommandJSON,
  shortPath,
  surfacePayload,
  type MintCLIVersion,
} from "../src/mint-cli.ts";

const compatibleVersion: MintCLIVersion = {
  product: "Mint",
  appVersion: "1.0.80",
  appBuild: "95",
  schemaVersion: 2,
  capabilities: ["scan-lite.v1", "scan.native.v1", "cli.native.v1", "status.v1", "why.v1", "surface.v1", "agents.v1"],
};

test("accepts the current Mint CLI compatibility contract", () => {
  assert.equal(isCompatibleMintCLIVersion(compatibleVersion), true);
  assert.equal(isCompatibleMintCLIVersion({ ...compatibleVersion, schemaVersion: 0 }), false);
  assert.equal(isCompatibleMintCLIVersion({ ...compatibleVersion, capabilities: ["status.v1"] }), false);
  assert.equal(
    isCompatibleMintCLIVersion({
      ...compatibleVersion,
      capabilities: compatibleVersion.capabilities?.filter((capability) => capability !== "agents.v1"),
    }),
    false,
  );
  // Before 1.0.72 the surface had no Organize or Optimize actions.
  assert.equal(
    isCompatibleMintCLIVersion({
      ...compatibleVersion,
      capabilities: compatibleVersion.capabilities?.filter((capability) => capability !== "cli.native.v1"),
    }),
    false,
  );
});

test("parses valid JSON and rejects malformed output", () => {
  assert.deepEqual(parseJSON<{ ok: boolean }>('{"ok":true}'), { ok: true });
  assert.equal(parseJSON("not JSON"), undefined);
});

test("accepts only schema-2 output for the expected command capability", () => {
  const scan = JSON.stringify({ schemaVersion: 2, capability: "scan-lite.v1", items: [] });
  const status = JSON.stringify({ schemaVersion: 2, capability: "status.v1", trend: [] });
  const why = JSON.stringify({ schemaVersion: 2, capability: "why.v1", analysis: "growth" });

  assert.deepEqual(parseMintCommandJSON<{ items: unknown[] }>(scan, "scan-lite.v1")?.items, []);
  assert.deepEqual(parseMintCommandJSON<{ trend: unknown[] }>(status, "status.v1")?.trend, []);
  assert.equal(parseMintCommandJSON<{ analysis: string }>(why, "why.v1")?.analysis, "growth");
  assert.equal(parseMintCommandJSON(scan, "status.v1"), undefined);
  assert.equal(parseMintCommandJSON('{"schemaVersion":1,"capability":"status.v1"}', "status.v1"), undefined);
  assert.equal(parseMintCommandJSON('{"schemaVersion":2}', "why.v1"), undefined);
});

test("shortens only the home directory and its descendants", () => {
  assert.equal(shortPath("/Users/tester", "/Users/tester"), "~");
  assert.equal(shortPath("/Users/tester/Documents/a.txt", "/Users/tester"), "~/Documents/a.txt");
  assert.equal(shortPath("/Users/tester2/Documents/a.txt", "/Users/tester"), "/Users/tester2/Documents/a.txt");
});

test("formats signed byte deltas and escapes local labels for markdown", () => {
  assert.equal(formatSignedBytes(1_500_000), "+1.5 MB");
  assert.equal(formatSignedBytes(-1_500_000), "−1.5 MB");
  assert.equal(formatSignedBytes(0), "0 B");
  // Disk Growth's headline: one decimal, as "419.8 GB" beside it.
  assert.equal(formatSignedCompact(-62_490_000_000), "−62.5 GB");
  assert.equal(formatSignedCompact(1_500_000_000), "+1.5 GB");
  assert.equal(escapeMarkdown("Build | cache\nnext"), "Build \\| cache next");
});

test("revalidates only the same freshly trusted CLI path", () => {
  const trusted = {
    status: "ready" as const,
    path: "/Applications/Mint.app/Contents/Resources/mint-cli",
    version: compatibleVersion,
  };
  assert.equal(canRevalidateMintCLI(trusted.path, trusted), true);
  assert.equal(canRevalidateMintCLI(trusted.path, { ...trusted, path: "/opt/homebrew/bin/mint-cli" }), false);
  assert.equal(canRevalidateMintCLI(trusted.path, { status: "untrusted" }), false);
  assert.equal(canRevalidateMintCLI(undefined, trusted), false);
});

test("writes sizes the way Mint does: decimal units", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(999), "999 B");
  assert.equal(formatBytes(64_020_480), "64 MB");
  assert.equal(formatBytes(489_160_704), "489.2 MB");
  assert.equal(formatBytes(1_000_000_000), "1 GB");
  assert.equal(formatBytes(1_368_322_048), "1.37 GB");
  assert.equal(formatBytes(61_248_467_865), "61.25 GB");
  assert.equal(formatBytes(999_960_000), "1 GB");
  assert.equal(formatBytes(494_384_795_648), "494.38 GB");
});

test("Mint older than 1.0.80 is not ready, whatever capabilities it lists", () => {
  assert.equal(isAtLeastVersion("1.0.80", MINIMUM_APP_VERSION), true);
  assert.equal(isAtLeastVersion("1.0.100", MINIMUM_APP_VERSION), true);
  assert.equal(isAtLeastVersion("1.1", MINIMUM_APP_VERSION), true);
  assert.equal(isAtLeastVersion("1.0.79", MINIMUM_APP_VERSION), false);
  assert.equal(isAtLeastVersion("1.0.72", MINIMUM_APP_VERSION), false);
  assert.equal(isAtLeastVersion("beta", MINIMUM_APP_VERSION), false);
  assert.equal(isCompatibleMintCLIVersion({ ...compatibleVersion, appVersion: "1.0.72" }), false);
  assert.equal(isCompatibleMintCLIVersion({ ...compatibleVersion, appVersion: "1.0.81" }), true);
  // The copy in Homebrew's bin cannot say its version; resolveMintCLI judges it by Mint.app.
  assert.equal(isCompatibleMintCLIVersion({ ...compatibleVersion, appVersion: undefined }), true);
});

test("a surface request names Raycast and, once named, the command that sent it", () => {
  nameSurfaceCommand(undefined);
  assert.deepEqual(JSON.parse(surfacePayload({ action: "disk.scan" })), {
    schemaVersion: 2,
    client: "raycast",
    language: "en",
    action: "disk.scan",
  });
  nameSurfaceCommand("mint-scan");
  assert.deepEqual(JSON.parse(surfacePayload({ action: "disk.clean", confirmed: true })), {
    schemaVersion: 2,
    client: "raycast",
    command: "mint-scan",
    language: "en",
    action: "disk.clean",
    confirmed: true,
  });
  nameSurfaceCommand("");
  assert.equal(JSON.parse(surfacePayload({ action: "memory.scan" })).command, undefined);
});

test("a kept ready answer draws the first frame only for the same mint-cli file, for a day", () => {
  const dir = mkdtempSync(join(tmpdir(), "mint-kept-"));
  const cli = join(dir, "mint-cli");
  const other = join(dir, "other-cli");
  writeFileSync(cli, "#!/bin/sh\n");
  writeFileSync(other, "#!/bin/sh\n");
  const now = Date.now();
  const kept = keepableResolution({ status: "ready", path: cli, version: compatibleVersion }, now);
  assert.ok(kept);
  assert.equal(kept.key, cliFileKey(cli));
  // Same file first in line, under a day: ready at once with the kept version.
  assert.deepEqual(keptResolution(kept, now + 1_000, [cli]), {
    status: "ready",
    path: kept.path,
    version: compatibleVersion,
  });
  // A day later: the full check runs first.
  assert.equal(keptResolution(kept, now + KEPT_RESOLUTION_MS, [cli]), undefined);
  // Another file first in line (a Homebrew copy, a moved Mint): the full check runs first.
  assert.equal(keptResolution(kept, now + 1_000, [other, cli]), undefined);
  // The file changed (a Mint update rewrites it): a new key.
  utimesSync(cli, new Date(now + 60_000), new Date(now + 60_000));
  assert.equal(keptResolution(kept, now + 1_000, [cli]), undefined);
  // Nothing is kept but a ready answer.
  assert.equal(keepableResolution({ status: "slow" }), undefined);
  // A kept version the extension no longer accepts is never used.
  assert.equal(
    keptResolution({ ...kept, key: cliFileKey(cli) ?? "", version: { ...compatibleVersion, capabilities: [] } }, now, [
      cli,
    ]),
    undefined,
  );
});
