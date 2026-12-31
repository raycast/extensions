import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { closeSync, existsSync, fstatSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { control, type Action, type Controller, type Preview, type Snapshot } from "./lens.mts";

// Raycast runs this worker in the extension's support directory under macOS lockf.
const config = join(homedir(), "Library/Application Support/Bazecor/config.json");
const executable = "Bazecor.app/Contents/MacOS/Bazecor";
const binary = ["/Applications", join(homedir(), "Applications")]
  .map((dir) => join(dir, executable))
  .find((path) => existsSync(path));
const file = "preview.json";

function runningPid() {
  if (!binary) throw new Error("Install Bazecor 1.14 or later in Applications.");
  try {
    const pid = execFileSync("/usr/bin/pgrep", ["-x", "-u", String(process.getuid!()), "Bazecor"], {
      encoding: "utf8",
    }).trim();
    if (/^\d+$/.test(pid)) return pid;
  } catch {
    // pgrep exits with code 1 when no process matches.
  }
  throw new Error("Open Bazecor and let it finish starting, then try again.");
}

function readConfig(pid: string): Snapshot {
  if (!existsSync(config)) throw new Error("Set up Layer Lens in Bazecor first.");
  const fd = openSync(config, "r");
  try {
    const { lens } = JSON.parse(readFileSync(fd, "utf8"));
    if (!lens?.enabled) throw new Error("Enable Layer Lens in Bazecor Settings first.");
    if (typeof lens.overlayShown !== "boolean") {
      throw new Error("Toggle Layer Lens once from the Bazecor menu bar first.");
    }
    const { ino, mtimeNs } = fstatSync(fd, { bigint: true });
    return {
      revision: `${pid}/${ino}/${mtimeNs}`,
      pinned: lens.overlayShown,
      autoShow: lens.overlayAutoShow ?? true,
      durationMs: lens.overlayAutoShowDuration ?? 3000,
    };
  } finally {
    closeSync(fd);
  }
}

const controller: Controller = {
  read() {
    return readConfig(runningPid());
  },

  async send(flags, confirmed) {
    const pid = runningPid();
    try {
      execFileSync(binary!, flags, { stdio: "ignore", timeout: 5000 });
    } catch {
      throw new Error("Bazecor did not respond. Open Bazecor 1.14 or later and try again.");
    }
    // A second instance hands the flags off asynchronously. Never retry a toggle.
    for (let i = 0; i < 40; ++i) {
      const state = readConfig(pid);
      if (confirmed(state)) return state;
      await wait(50);
    }
    throw new Error("Could not confirm the change. Check Layer Lens in Bazecor.");
  },

  pending() {
    if (!existsSync(file)) return undefined;
    try {
      return JSON.parse(readFileSync(file, "utf8")) as Preview;
    } catch {
      return undefined;
    }
  },

  save(preview) {
    if (!preview) return rmSync(file, { force: true });
    writeFileSync(file + ".tmp", JSON.stringify(preview), { mode: 0o600 });
    renameSync(file + ".tmp", file);
  },

  async schedule(id, duration) {
    // Sleep outside Raycast without holding the command lock or keeping Node alive.
    // Only validated seconds and a generated UUID are passed. No shell interpolation.
    const child = spawn(
      "/bin/sh",
      [
        "-c",
        '/bin/sleep "$1" && shift && exec "$@"',
        "layer-lens",
        String(duration),
        "/usr/bin/lockf",
        "-k",
        "-t",
        "8",
        "lens.lock",
        process.execPath,
        process.argv[1],
        "expire",
        id,
      ],
      { detached: true, stdio: "ignore" }
    );
    await once(child, "spawn");
    child.unref();
  },
};

try {
  const [, , action, value] = process.argv;
  const result = await control(controller, action as Action | "expire", value);
  if (result) console.log(result);
} catch (error) {
  console.log(error instanceof Error ? error.message : "Could not read the Layer Lens settings.");
  process.exitCode = 1;
}
