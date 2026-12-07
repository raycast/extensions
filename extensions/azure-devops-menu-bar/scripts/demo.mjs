import { spawn } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { mkdtemp } from "node:fs/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const demo = await mkdtemp(join(tmpdir(), "azure-devops-raycast-demo-"));
await Promise.all(
  ["src", "assets", "tsconfig.json", "package-lock.json", ".npmrc"].map((path) =>
    cp(join(root, path), join(demo, path), { recursive: true }),
  ),
);
await mkdir(join(demo, "metadata"));
await cp(join(root, "fixtures/demo.ts"), join(demo, "src/demo.ts"));
const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
manifest.name += "-demo";
manifest.preferences = [];
await writeFile(join(demo, "package.json"), JSON.stringify(manifest, null, 2));
process.stdout.write(`Isolated demo and screenshot metadata: ${demo}\n`);
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (args) =>
  new Promise((resolve, reject) => {
    const child = spawn(npm, args, { cwd: demo, stdio: "inherit" });
    child.once("error", reject);
    child.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`npm ${args[0]} exited: ${code}`))));
  });
await run(["ci"]);
await run(["run", "dev"]);
