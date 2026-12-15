// Benchmark on the real home folder: index build time (fd and Node) and per-query search time.
// Usage: npm run bench [-- --node-only] [-- --queries "ssh,gate,devenv"]
import { mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_IGNORE } from "../src/lib/defaults";
import { buildIndex, findBinary, toEntry } from "../src/lib/indexer";
import { searchFolders } from "../src/lib/search";
import { emptyUsage } from "../src/lib/store";

async function main() {
  const dir = mkdtempSync(join(tmpdir(), "folder-jump-bench-"));
  const ignoreFile = join(dir, "ignore");
  writeFileSync(ignoreFile, DEFAULT_IGNORE);
  const home = homedir();
  const base = {
    roots: [home],
    maxDepth: 8,
    includeHidden: true,
    respectGitignore: false,
    useZoxide: true,
    ignoreFile,
  };
  const nodeOnly = process.argv.includes("--node-only");
  const qArg = process.argv.indexOf("--queries");
  const queries =
    qArg > 0
      ? process.argv[qArg + 1].split(",")
      : [".ssh", "ssh", "raycast scripts", "gate", "devenv", "sas", "work/devenv", "zzqqxx"];

  const runs: { label: string; forceNode: boolean }[] = [];
  if (!nodeOnly && findBinary("fd")) runs.push({ label: "fd", forceNode: false });
  runs.push({ label: "node", forceNode: true });

  let last;
  for (const r of runs) {
    const t0 = Date.now();
    last = await buildIndex({ ...base, forceNode: r.forceNode });
    console.log(
      `index[${r.label}]: ${last.paths.length} folders, ${Object.keys(last.meta.projects).length} projects, ${Date.now() - t0} ms`,
    );
  }
  if (!last) return;
  const entries = last.paths.map((p, i) => toEntry(p, last!.projectFlags[i], home));
  const ctx = { home, meta: last.meta, keywords: new Map<string, string[]>(), usage: emptyUsage(), now: Date.now() };
  for (const q of queries) {
    searchFolders(entries, q, ctx); // warm-up
    const t0 = process.hrtime.bigint();
    const N = 20;
    let res = searchFolders(entries, q, ctx);
    for (let i = 1; i < N; i++) res = searchFolders(entries, q, ctx);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6 / N;
    console.log(
      `query "${q}": ${ms.toFixed(1)} ms/search, top: ${
        res
          .slice(0, 3)
          .map((x) => x.entry.display)
          .join(" | ") || "(none)"
      }`,
    );
  }
}

main();
