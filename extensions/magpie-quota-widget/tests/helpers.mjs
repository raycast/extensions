import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { compileFunction } from "node:vm";

// Load a fresh compiled module with local substitutes for the Raycast host,
// filesystem or clock. No changes to global module caches or user profiles.
export function load(file, mocks = {}, globals = {}) {
  const filename = path.join(
    import.meta.dirname,
    "../.raycast/test-build",
    file + ".js",
  );
  const local = createRequire(filename);
  const run = compileFunction(
    fs.readFileSync(filename, "utf8"),
    ["require", "exports", ...Object.keys(globals)],
    { filename },
  );
  const result = {};
  run((name) => mocks[name] ?? local(name), result, ...Object.values(globals));
  return result;
}
