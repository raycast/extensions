import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { aerenderArgs, claimNotice, getRender, isOurs, listRenders, startRender, stopRender } from "./runner.ts";

// A stand-in for aerender: prints a few progress lines, waits, exits with a given code.
function fakeAerender(dir: string, { seconds, code, say = "" }: { seconds: number; code: number; say?: string }) {
  const path = join(dir, "aerender");
  writeFileSync(
    path,
    `#!/bin/sh
echo "aerender version 25.0x52"
echo "PROGRESS:  Starting composition “Main Comp”."
echo "PROGRESS:  Duration: 0:00:01:00"
echo "PROGRESS:  Frame Rate: 30.00 (comp)"
echo "PROGRESS:  0:00:00:00 (1): 0 Seconds"
echo "args were: $*"
${say ? `echo "${say}"` : ""}
sleep ${seconds}
echo "PROGRESS:  Total Time Elapsed: ${seconds} Seconds"
exit ${code}
`,
  );
  chmodSync(path, 0o755);
  return path;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(check: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("timed out");
    await wait(50);
  }
}

test("a render runs in the background and records its exit code", async () => {
  const base = mkdtempSync(join(tmpdir(), "ae-render-"));
  const aerender = fakeAerender(base, { seconds: 1, code: 0 });
  // A path with spaces and a quote, like real project names.
  const project = join(base, `Client "Spot" final.aep`);
  const meta = startRender(base, { projectPath: project, aerenderPath: aerender, appName: "Fake AE" });

  await until(() => getRender(base, meta.id)?.status === "running");
  await until(() => getRender(base, meta.id)?.status === "done");
  const render = getRender(base, meta.id)!;
  assert.equal(render.exitCode, 0);
  assert.match(render.log, /Total Time Elapsed/);
  assert.match(render.log, /Client "Spot" final\.aep/);
});

test("a non-zero exit is a failure", async () => {
  const base = mkdtempSync(join(tmpdir(), "ae-render-"));
  const aerender = fakeAerender(base, { seconds: 0, code: 3 });
  const meta = startRender(base, { projectPath: "/x.aep", aerenderPath: aerender, appName: "Fake AE" });
  await until(() => getRender(base, meta.id)?.status === "failed");
  assert.equal(getRender(base, meta.id)!.exitCode, 3);
});

test("an exit code of 0 is still a failure when After Effects says the render failed", async () => {
  const base = mkdtempSync(join(tmpdir(), "ae-render-"));
  const aerender = fakeAerender(base, {
    seconds: 0,
    code: 0,
    say: "PROGRESS:  An unexpected error occurred while exporting a composition.",
  });
  const meta = startRender(base, { projectPath: "/x.aep", aerenderPath: aerender, appName: "Fake AE" });
  await until(() => getRender(base, meta.id)?.exitCode === 0);
  assert.equal(getRender(base, meta.id)!.status, "failed");
});

test("stopping kills aerender and marks the render stopped", async () => {
  const base = mkdtempSync(join(tmpdir(), "ae-render-"));
  const aerender = fakeAerender(base, { seconds: 30, code: 0 });
  const meta = startRender(base, { projectPath: "/x.aep", aerenderPath: aerender, appName: "Fake AE" });
  await until(() => getRender(base, meta.id)?.status === "running");

  assert.equal(stopRender(getRender(base, meta.id)!), true);
  await until(() => !isOurs(meta.pid, getRender(base, meta.id)!.dir));
  assert.equal(getRender(base, meta.id)!.status, "stopped");
  assert.equal(listRenders(base).length, 1);
});

test("a process ID that isn't ours is never treated as the render", () => {
  // This test's own process is alive, but its command line doesn't mention the render folder.
  assert.equal(isOurs(process.pid, "/some/render/folder"), false);
  assert.equal(isOurs(999999, "/some/render/folder"), false);
});

test("one comp goes to the output folder, with its name and the module's extension", async () => {
  assert.deepEqual(aerenderArgs({ projectPath: "/p.aep" }), [
    "-project",
    "/p.aep",
    "-sound",
    "OFF",
    "-close",
    "DO_NOT_SAVE_CHANGES",
  ]);
  assert.deepEqual(aerenderArgs({ projectPath: "/p.aep", comp: "00 Main", outputDir: "/Renders/Client A" }), [
    "-project",
    "/p.aep",
    "-sound",
    "OFF",
    "-close",
    "DO_NOT_SAVE_CHANGES",
    "-comp",
    "00 Main",
    "-output",
    "/Renders/Client A/[compName].[fileExtension]",
  ]);

  const base = mkdtempSync(join(tmpdir(), "ae-render-"));
  const aerender = fakeAerender(base, { seconds: 0, code: 0 });
  const meta = startRender(base, {
    projectPath: "/p.aep",
    aerenderPath: aerender,
    appName: "Fake AE",
    comp: `Shot "01"`,
    outputDir: "/Renders",
  });
  await until(() => getRender(base, meta.id)?.status === "done");
  const render = getRender(base, meta.id)!;
  assert.match(render.log, /-comp Shot "01" -output \/Renders\/\[compName\]\.\[fileExtension\]/);
  assert.equal(render.comp, `Shot "01"`);
});

test("a render's ending is announced only once", () => {
  const dir = mkdtempSync(join(tmpdir(), "ae-render-"));
  assert.equal(claimNotice({ dir }), true);
  assert.equal(claimNotice({ dir }), false);
});
