import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Judge, readMintCLIVersion } from "../src/mint-cli.ts";

// Review 12-03, C-F4 (the synchronous read): resolveMintCLI, the first frame when nothing is kept and Raycast AI's
// tools, judged a version read that ran out of time as "too old", as readVersionAsync did before 48a58c426.

function script(body: string): string {
  const path = join(mkdtempSync(join(tmpdir(), "mint-cli-")), "mint-cli");
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return path;
}

function judged(path: string, timeout: number) {
  const judge = new Judge();
  judge.signature("valid");
  assert.equal(judge.version(path, readMintCLIVersion(path, timeout)), undefined);
  return judge.answer();
}

test("a synchronous mint-cli version read that runs out of time, or is killed, is slow, not too old", () => {
  assert.deepEqual(judged(script("sleep 5"), 300), { status: "slow" });
  assert.deepEqual(judged(script("kill -9 $$"), 5_000), { status: "slow" });
  // A read that answered, but not as this extension needs, is still too old.
  assert.deepEqual(judged(script("exit 1"), 5_000), { status: "incompatible" });
  assert.deepEqual(judged(script(`echo '{"product":"Mint","schemaVersion":1}'`), 5_000), { status: "incompatible" });
});
