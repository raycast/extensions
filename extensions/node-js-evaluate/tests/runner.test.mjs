import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate } from "../src/runner.ts";

const assets = fileURLToPath(new URL("../assets", import.meta.url));
function run(language, code, mode = "expression", signal = new AbortController().signal, timeout) {
  return evaluate({ language, code, mode }, assets, signal, timeout);
}

for (const language of ["javascript", "typescript", "python", "go"]) {
  test(`${language}: evaluate without boilerplate`, async () => {
    const result = await run(language, "6 * 7");
    assert.equal(result.error, false, result.output);
    assert.equal(result.output, "42");
  });
  test(`${language}: syntax errors are visible`, async () => {
    const result = await run(language, "6 + )");
    assert.equal(result.error, true);
    assert.match(result.output, /syntax|unexpected|expression/i);
  });
}

for (const [language, code, expected] of [
  ["javascript", "const x = 21;\nconsole.log(x * 2)", "42"],
  ["typescript", "type Pair = [number, number];\nconst p: Pair = [6, 7];\nconsole.log(p[0] * p[1])", "42"],
  ["python", "for i in range(3):\n    print(i ** 2)", "0\n1\n4"],
  ["go", "for i := 1; i <= 4; i++ {\nfmt.Println(i*i)\n}", "1\n4\n9\n16"],
  ["go", 'package main\nimport ("fmt"; "strings")\nfunc main() {fmt.Println(strings.ToUpper("hello"))}', "HELLO"],
]) {
  test(`${language}: ${code.split("\n")[0]}`, async () => {
    const result = await run(language, code, "snippet");
    assert.equal(result.output, expected);
    assert.equal(result.error, false);
  });
}

for (const [code, output, type] of [
  ["null", "null", "null"],
  ["undefined", "undefined", "undefined"],
  ["false", "false", "boolean"],
  ['""', "", "string"],
  ["0", "0", "number"],
  ["Promise.resolve(42)", "42", "number"],
  ["const n = 21; n * 2", "42", "number"],
  ['require("node:path").basename("a/b")', "b", "string"],
]) {
  test(`JavaScript: ${code}`, async () => {
    assert.deepEqual(await run("javascript", code), { output, type, error: false });
  });
}

test("objects, BigInt, non-finite numbers and cycles", async () => {
  const result = await run("javascript", "{ n: 1n, v: NaN, none: null }");
  assert.deepEqual(JSON.parse(result.output), { n: "1n", v: "NaN", none: null });
  assert.match((await run("javascript", "const x = {}; x.x = x; x")).output, /Circular/);
});

test("TypeScript expression with annotations", async () => {
  assert.equal((await run("typescript", "[1, 2, 3].map((n: number) => n * 2).join(',')")).output, "2,4,6");
});

test("preserve Unicode and literal shell punctuation", async () => {
  const text = "שלום 🧊 $HOME `date` $(echo hi)";
  assert.equal((await run("python", JSON.stringify(text))).output, text);
});

test("throwing expressions are not retried", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "run-once-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "count");
  const result = await run(
    "javascript",
    `(() => {require('node:fs').appendFileSync(${JSON.stringify(file)}, 'x'); throw new Error('stop')})()`,
  );
  assert.equal(result.error, true);
  assert.equal(await readFile(file, "utf8"), "x");
});

test("working directory removed after evaluation", async () => {
  const result = await run("javascript", "process.cwd()");
  assert.match(result.output, /evaluate-/);
  await assert.rejects(stat(result.output), { code: "ENOENT" });
});

test("limits output and execution time", async () => {
  assert.match((await run("javascript", "'x'.repeat(70000)")).output, /64 KiB/);
  assert.match((await run("python", "while True: pass", "snippet", undefined, 150)).output, /Timed out/);
});

test("stop a running child", async () => {
  const controller = new AbortController();
  const result = run("javascript", "while(true){}", "snippet", controller.signal);
  setTimeout(() => controller.abort(), 100);
  assert.equal((await result).output, "Cancelled");
});
for (const [source, expected] of [
  ['new Map([["answer", 42]])', /Map\(1\).*answer.*=> 42/],
  ["new Set([1, 2, 3])", /Set\(3\).*1, 2, 3/],
  ["/raycast/i", /\/raycast\/i/],
  ["({ original: undefined, nested: new Set([2]) })", /original: undefined, nested: Set\(1\) \{ 2 \}/],
]) {
  test(`JavaScript preserves ${source}`, async () => {
    const result = await run("javascript", source);
    assert.equal(result.error, false);
    assert.match(result.output, expected);
  });
}

for (const [language, code] of [
  ["javascript", "console.log(42)"],
  ["typescript", "console.log(42 as number)"],
  ["python", "print(42)"],
]) {
  test(`${language}: printing does not append an empty return value`, async () => {
    assert.deepEqual(await run(language, code), { output: "42", type: "Output", error: false });
  });
}

test("keep both printed output and a meaningful return value", async () => {
  assert.equal((await run("javascript", 'console.log("count"); 0')).output, "count\n0");
  assert.equal((await run("python", '(print("count"), 0)[1]')).output, "count\n0");
  assert.equal((await run("python", "None")).output, "None");
});

test("preserve plain JSON and trailing newlines in string results", async () => {
  assert.deepEqual(JSON.parse((await run("javascript", "({ ok: true, n: [null, 2] })")).output), {
    ok: true,
    n: [null, 2],
  });
  for (const language of ["javascript", "python"]) assert.equal((await run(language, '"abc\\n"')).output, "abc\n");
});
