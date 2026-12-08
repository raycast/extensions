// Find the Bevia app running on this computer, so nobody types a port.
//
// The Bevia app writes each World's port in a small file, `engine-port`, inside its own data folder. This reads those
// files and asks each port's /health whether Bevia answers there. Only a running one answers. It reads nothing else,
// and talks only to this computer.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { call } from "./http";

/** The Bevia desktop builds' app identifiers. */
const APP_IDS = ["com.bevia.capture", "com.bevia.capture.acceptance"];

/** Where the OS keeps each build's data folder. */
function dataRoots(): string[] {
  const home = os.homedir();
  if (process.platform === "darwin") return APP_IDS.map((id) => path.join(home, "Library", "Application Support", id));
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    return APP_IDS.map((id) => path.join(appData, id));
  }
  const share = process.env.XDG_DATA_HOME || path.join(home, ".local", "share");
  return APP_IDS.map((id) => path.join(share, id));
}

/** Every port written on disk: the open World's first, then the app's own and one per World. */
function pinnedPorts(): number[] {
  const files: string[] = [];
  for (const root of dataRoots()) {
    if (!fs.existsSync(root)) continue;
    try {
      const active = (JSON.parse(fs.readFileSync(path.join(root, "worlds.json"), "utf8")) as { active?: unknown })
        ?.active;
      if (typeof active === "string" && active && !active.includes("..") && !path.isAbsolute(active)) {
        files.push(path.join(root, active, "engine-port"));
      }
    } catch {
      /* no list of Worlds */
    }
    files.push(path.join(root, "engine-port"), path.join(root, "local-engine", "engine-port"));
    try {
      for (const w of fs.readdirSync(path.join(root, "worlds")))
        files.push(path.join(root, "worlds", w, "engine-port"));
    } catch {
      /* no worlds folder */
    }
  }
  const ports: number[] = [];
  for (const f of files) {
    try {
      const n = parseInt(fs.readFileSync(f, "utf8").trim(), 10);
      if (Number.isFinite(n) && n >= 1024 && n <= 65535 && !ports.includes(n)) ports.push(n);
    } catch {
      /* not there */
    }
  }
  return ports;
}

/** True when Bevia answers /health on this port of this computer. */
async function beviaAnswers(port: number): Promise<boolean> {
  try {
    const res = await call(port, "GET", "/health", undefined, undefined, 1500);
    return res.status === 200 && (res.json as { service?: string } | null)?.service === "bevia-local";
  } catch {
    return false;
  }
}

/** The ports where Bevia is running on this computer right now. */
export async function findRunningBevia(): Promise<number[]> {
  const ports = pinnedPorts();
  const live = await Promise.all(ports.map(async (p) => ((await beviaAnswers(p)) ? p : 0)));
  return live.filter((p) => p > 0);
}
