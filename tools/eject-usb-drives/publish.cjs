const { execFileSync, spawnSync } = require("node:child_process");
const { mkdirSync, mkdtempSync, rmSync } = require("node:fs");
const { join, resolve } = require("node:path");

if (execFileSync("git", ["status", "--porcelain"]).length) {
  console.error("Commit or stash your changes before publishing.");
  process.exit(1);
}

const prefix = execFileSync("git", ["rev-parse", "--show-prefix"], {
  encoding: "utf8",
}).trimEnd();
mkdirSync("dist", { recursive: true });
const staging = mkdtempSync(resolve("dist", "raycast-publish-"));
try {
  execFileSync("git", [
    "-c",
    "core.autocrlf=false",
    "checkout-index",
    "--all",
    `--prefix=${staging}/`,
  ]);
  const result = spawnSync(
    process.execPath,
    [
      process.env.npm_execpath,
      "exec",
      "--",
      "@raycast/api@latest",
      "publish",
      ...process.argv.slice(2),
    ],
    { cwd: join(staging, prefix), stdio: "inherit" },
  );
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(staging, { recursive: true, force: true });
}
