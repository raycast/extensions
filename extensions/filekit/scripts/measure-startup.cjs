// Measures how long each built command takes to load (module evaluation) with a stub Raycast API.
// Each bundle loads in a fresh Node process, three times; the median counts, so a cold disk cache
// right after a build doesn't skew the result.
// Usage: npm run build && npm run measure:startup  [bundle folder] [--target=300]
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--")) ?? path.join(os.homedir(), ".config/raycast/extensions/filekit");
const target = Number((args.find((a) => a.startsWith("--target=")) ?? "--target=300").split("=")[1]);

const child = `
const Module = require("module");
const handler = { get: (t, k) => (k === "__esModule" ? false : k in t ? t[k] : new Proxy(function () {}, handler)), apply: () => undefined };
const stub = new Proxy({}, handler);
const load = Module._load;
Module._load = (r, ...rest) => (r === "@raycast/api" || r === "react" || r.startsWith("react/") ? stub : load(r, ...rest));
const start = process.hrtime.bigint();
require(process.argv[1]);
process.stdout.write(String(Number(process.hrtime.bigint() - start) / 1e6));
`;

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const rows = fs
  .readdirSync(dir)
  .filter((f) => f.endsWith(".js"))
  .map((f) => {
    try {
      const runs = [0, 1, 2].map(() =>
        Number(execFileSync(process.execPath, ["-e", child, path.join(dir, f)], { encoding: "utf8" })),
      );
      return [median(runs), f];
    } catch (error) {
      return [Number.NaN, `${f} (${String(error.message).split("\n")[0].slice(0, 60)})`];
    }
  })
  .sort((a, b) => b[0] - a[0]);
for (const [ms, f] of rows.slice(0, 15)) console.log(`${ms.toFixed(1).padStart(7)} ms  ${f}`);
const failed = rows.filter((r) => !Number.isFinite(r[0]));
const worst = Math.max(...rows.map((r) => r[0]).filter(Number.isFinite));
console.log(
  `\n${rows.length} bundles · slowest ${worst.toFixed(1)} ms (target ≤ ${target} ms)${failed.length ? ` · ${failed.length} failed to load` : ""}`,
);
process.exit(worst <= target && failed.length === 0 ? 0 : 1);
