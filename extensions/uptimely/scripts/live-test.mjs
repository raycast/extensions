// Bundles scripts/live-test-entry.ts with esbuild (what `ray build` uses) and runs it.
// Usage: UPTIMELY_API_KEY=... node scripts/live-test.mjs   (SKIP_WRITES=1 for reads only)
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = mkdtempSync(join(tmpdir(), "uptimely-raycast-live-"));
const outfile = join(dir, "live-test.mjs");
try {
  await build({
    entryPoints: [new URL("./live-test-entry.ts", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")],
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outfile,
    logLevel: "warning",
  });
  await import(pathToFileURL(outfile).href);
} finally {
  // Give the imported module's async work time to settle before cleanup.
  process.on("beforeExit", () => rmSync(dir, { recursive: true, force: true }));
}
