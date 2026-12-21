// Recursive, shell-independent discovery; reject empty and entirely skipped suites.
import { readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
const [root, suffix, loader = "tsx"] = process.argv.slice(2);
if (!root || !suffix) throw new Error("Usage: run-node-tests.mjs ROOT SUFFIX [tsx|node]");
function discover(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? discover(join(dir, e.name)) : e.isFile() && e.name.endsWith(suffix) ? [resolve(dir, e.name)] : [],
  );
}
const files = discover(root).sort();
if (!files.length) throw new Error(`No ${suffix} tests found under ${root}`);
console.log(`Discovered ${files.length} test files`);
const result = spawnSync(
  process.execPath,
  [...(loader === "node" ? [] : ["--import", "tsx"]), "--test", "--test-reporter=tap", ...files],
  {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  },
);
process.stdout.write(result.stdout || "");
process.stderr.write(result.stderr || "");
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
// The TAP summary is an explicit contract; a changed/missing format fails closed.
const passed = (result.stdout || "").match(/^# pass (\d+)$/m);
if (!passed || Number(passed[1]) === 0) throw new Error("Runner reported no passing tests");
