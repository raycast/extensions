import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, realpathSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

test("AI tools preserve arguments and Ask run states", async (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "ask-test-")));
  const home = process.env.HOME;
  t.after(() => {
    process.env.HOME = home;
    rmSync(dir, { recursive: true, force: true });
  });
  mkdirSync(join(dir, ".local/bin"), { recursive: true });
  writeFileSync(join(dir, ".local/bin/ask"), `#!/usr/bin/env node
require("node:fs").writeFileSync(process.env.HOME+"/args", JSON.stringify(process.argv.slice(2)))
if (process.argv[2] === "tabs") console.log(JSON.stringify({result:{tabs:[{id:"1",title:"Example",active:true,url:"private"}]}}))
else console.log(JSON.stringify({status:"needs_approval",runId:"abc",next:"untrusted",diagnostics:"private"}))
process.exitCode=12
`, { mode: 0o755 });
  execFileSync("node_modules/.bin/tsc", ["--outDir", dir, "--rootDir", "src", "--skipLibCheck", "--target", "es2022", "--module", "commonjs", ...["browser","command","direct"].map(name => "src/tools/ask-"+name+".ts")]);
  const args = () => JSON.parse(readFileSync(join(dir, "args"), "utf8"));
  process.env.HOME = dir;
  const [browser, command, direct] = await Promise.all(["browser","command","direct"].map(async name => (await import(join(dir,"tools/ask-"+name+".js"))).default));
  const read = { prompt: "Read $(date)" };
  const attach = { command: "attach", value: "active", session: "task1" };
  assert.ok(await browser.confirmation(read));
  assert.deepEqual(await browser.default(read), { status: "needs_approval", runId: "abc" });
  assert.deepEqual(args(), ["run", read.prompt, "--wait", "10", "--read"]);
  assert.ok(await command.confirmation({ command: "tabs" }));
  assert.deepEqual(await command.default({ command: "tabs" }), { tabs: [{ id: "1", title: "Example", active: true, spaceId: undefined }] });
  for (const options of [{context:"@secret"}, {urls:["file:///private"]}, {schema:"[]"}, {timeoutSeconds:-1}, {allowChanges:"false"}]) {
    await assert.rejects(browser.default({ ...read, ...options }));
  }
  await assert.rejects(command.default({ command: "approve" }));
  await assert.rejects(command.default({ command: "tabs", space: "--other" }));
  const resume = { command: "resume", runId: "abc", text: "Continue" };
  assert.ok(await browser.confirmation({ ...read, tabs: ["active"] }));
  assert.ok(await browser.confirmation({ ...read, allowChanges: true }));
  assert.ok(await command.confirmation({ ...resume, allowChanges: true }));
  assert.ok(await command.confirmation({ ...resume, command: "steer" }));
  await command.default(resume);
  assert.ok(args().includes("--read"));
  await assert.rejects(browser.default({ ...read, files: [dir] }), /regular files/);
  assert.ok(await browser.confirmation({ ...read, files: [join(dir, "args")] }));
  assert.ok(await direct.confirmation(attach));
  await direct.default(attach);
  assert.deepEqual(args(), ["attach", "active", "--session", "raycast-task1"]);
  await assert.rejects(direct.default({ ...attach, session: undefined }));
  const script = { ...attach, command: "repl", value: "return 1" };
  assert.ok(await direct.confirmation(script));
});
