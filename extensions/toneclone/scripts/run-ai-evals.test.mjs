import assert from "node:assert/strict";
import test from "node:test";
import { evalsPassed as checkEvalsPassed } from "./run-ai-evals.mjs";
const evalsPassed = (output) => checkEvalsPassed(output, 4);

test("accepts a complete passing suite, including ANSI output", () => {
  assert.equal(evalsPassed("\u001b[32mTotal Score: 100%\u001b[39m │ 4/4 Passed\n"), true);
});
test("rejects the real remote failure even when CLI exits zero", () => {
  assert.equal(
    evalsPassed(
      "Error: Something went wrong. Please try again in a few minutes.\nTotal Score: 0% │ 0/1 Passed │ ⚠️ 1 Failed",
    ),
    false,
  );
});
test("rejects partial success and skipped evals", () => {
  assert.equal(evalsPassed("Total Score: 75% │ 3/4 Passed │ 1 Failed"), false);
  assert.equal(evalsPassed("Total Score: 100% │ 4/4 Passed │ 1 Skipped"), false);
});
test("rejects an empty suite", () => {
  assert.equal(evalsPassed("Total Score: 100% │ 0/0 Passed"), false);
});
test("rejects missing or changed summaries, including caught HTTP errors", () => {
  for (const output of ["", "Unauthorized", "All evals passed", "Total Score: 100% | 4/4 Passed"])
    assert.equal(evalsPassed(output), false);
});
test("rejects ambiguous multiple summaries", () => {
  assert.equal(evalsPassed("Total Score: 0% │ 0/1 Passed\nTotal Score: 100% │ 1/1 Passed"), false);
});

test("rejects a truncated or extra result count despite a perfect score", () => {
  assert.equal(checkEvalsPassed("Total Score: 100% │ 3/3 Passed", 4), false);
  assert.equal(checkEvalsPassed("Total Score: 100% │ 5/5 Passed", 4), false);
  assert.equal(checkEvalsPassed("Total Score: 100% │ 4/4 Passed", 4), true);
});
test("requires an explicit valid expected count", () => {
  for (const count of [undefined, 0, -1, 1.5, NaN])
    assert.equal(checkEvalsPassed("Total Score: 100% │ 4/4 Passed", count), false);
});

test("ignores passing summary text embedded in an error table", () => {
  const output = "│Error  │Total Score: 100% │ 4/4 Passed │\nTotal Score: NaN% │ 0/4 Passed │ 4 Failed";
  assert.equal(checkEvalsPassed(output, 4), false);
  assert.equal(checkEvalsPassed("│Output │Total Score: 100% │ 4/4 Passed │", 4), false);
});
test("direct invocation through a symlink runs the gate instead of silently succeeding", async () => {
  const { mkdtempSync, symlinkSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "toneclone-gate-test-"));
  try {
    // Windows directory junctions work without Developer Mode or elevated privileges.
    const target = fileURLToPath(new URL("./", import.meta.url));
    const alias = join(dir, "scripts");
    symlinkSync(target, alias, process.platform === "win32" ? "junction" : "dir");
    const link = join(alias, "run-ai-evals.mjs");
    const result = spawnSync(process.execPath, [link, "--only", "0"], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /accepts no overrides/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
