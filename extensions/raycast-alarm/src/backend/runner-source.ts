import { readFileSync } from "node:fs";
import { join } from "node:path";
export const RUNNER_VERSION = "1.1.0";
export function buildRunnerScript(assetsPath = join(process.cwd(), "assets")) {
  return (
    "// Raycast Alarm " +
    RUNNER_VERSION +
    "\n" +
    readFileSync(join(assetsPath, "alarm-runner.mjs"), "utf8")
  );
}
