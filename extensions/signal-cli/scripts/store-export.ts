// npm run store:export [target] — writes the Raycast Store copy of the extension to a separate git repo
// (default: ../raycast-signal-store next to this repository) and commits it there. Publish from that folder.
//
// raycast/extensions takes only the extension: no tests, test tooling, dev scripts or CI. The export is the
// committed HEAD of this repository without them. See DEVELOPMENT.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

/** Paths that stay in this repository only. */
const EXCLUDE = ["test", "scripts", ".forgejo", "DEVELOPMENT.md", "src/signal/demo.ts"];
/** package.json scripts and devDependencies that only the excluded files use. */
const DEV_SCRIPTS = ["test", "test:coverage", "test:contract", "demo:on", "demo:off", "store:export"];
const DEV_DEPENDENCIES = ["ajv"];

const run = (cmd: string, args: string[], cwd: string) =>
  execFileSync(cmd, args, { cwd, stdio: ["ignore", "pipe", "inherit"] });

const here = process.cwd();
// The main checkout, also when this runs in a linked worktree.
const repo = dirname(run("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], here).toString().trim());
const target = resolve(process.argv[2] ?? join(repo, "..", "raycast-signal-store"));

if (run("git", ["status", "--porcelain"], here).toString().trim()) {
  console.error("Commit or stash your changes first: the export is made from HEAD.");
  process.exit(1);
}
const head = run("git", ["rev-parse", "--short", "HEAD"], here).toString().trim();

if (!existsSync(join(target, ".git"))) run("git", ["init", "-q", "-b", "main", target], here);
// Replace everything but the export's own git data and installed packages.
for (const entry of readdirSync(target)) {
  if (entry !== ".git" && entry !== "node_modules") rmSync(join(target, entry), { recursive: true, force: true });
}
const scratch = mkdtempSync(join(tmpdir(), "store-export-"));
try {
  const archive = join(scratch, "head.tar");
  run("git", ["archive", "--format=tar", "-o", archive, "HEAD"], here);
  run("tar", ["-x", "-f", archive, "-C", target], here);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
for (const path of EXCLUDE) rmSync(join(target, path), { recursive: true, force: true });

const pkgPath = join(target, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
for (const s of DEV_SCRIPTS) delete pkg.scripts?.[s];
for (const d of DEV_DEPENDENCIES) delete pkg.devDependencies?.[d];
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

// Regenerates the lockfile without the removed dependencies and installs what `ray lint` and publish need.
run("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund"], target);

run("git", ["add", "-A"], target);
if (run("git", ["status", "--porcelain"], target).toString().trim()) {
  run("git", ["commit", "-q", "-m", `Store export of ${head}`], target);
  console.log(`Exported ${head} to ${target}.`);
} else {
  console.log(`Nothing changed since the last export (${target}).`);
}
console.log(`Publish with: cd ${JSON.stringify(target)} && npm run publish`);
