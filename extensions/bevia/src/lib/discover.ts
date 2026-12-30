// Find the Bevia app running on this computer, so nobody types a port.
//
// The Bevia app writes each World's port in a small file, `engine-port`, inside its own data folder. This reads those
// files and asks each port's /health whether Bevia answers there, then asks the computer whether the program listening
// on that port is really Bevia (see trust.ts). It reads nothing else, and talks only to this computer.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { call } from "./http";
import { beviaOwnsPort } from "./trust";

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

/** A port written on disk, and the folder it was written in. */
interface Pin {
  port: number;
  dir: string;
}

/** Every port written on disk: the open World's first, then the app's own and one per World. */
function pins(): Pin[] {
  const dirs: string[] = [];
  for (const root of dataRoots()) {
    if (!fs.existsSync(root)) continue;
    try {
      const active = (JSON.parse(fs.readFileSync(path.join(root, "worlds.json"), "utf8")) as { active?: unknown })
        ?.active;
      if (typeof active === "string" && active && !active.includes("..") && !path.isAbsolute(active)) {
        dirs.push(path.join(root, active));
      }
    } catch {
      /* no list of Worlds */
    }
    dirs.push(root, path.join(root, "local-engine"));
    try {
      for (const w of fs.readdirSync(path.join(root, "worlds"))) dirs.push(path.join(root, "worlds", w));
    } catch {
      /* no worlds folder */
    }
  }
  const found: Pin[] = [];
  for (const dir of dirs) {
    try {
      const n = parseInt(fs.readFileSync(path.join(dir, "engine-port"), "utf8").trim(), 10);
      if (Number.isFinite(n) && n >= 1024 && n <= 65535 && !found.some((p) => p.dir === dir))
        found.push({ port: n, dir });
    } catch {
      /* not there */
    }
  }
  return found;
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

/** True when the computer confirms Bevia's own engine is the one listening on this port. Checked again before every
 *  call that carries the saved key, because another program could take the port over once Bevia stops. */
export async function trusted(port: number): Promise<boolean> {
  for (const pin of pins()) if (pin.port === port && (await beviaOwnsPort(port, pin.dir))) return true;
  return false;
}

/** The ports where Bevia is running on this computer right now. */
export async function findRunningBevia(): Promise<number[]> {
  const ports = [...new Set(pins().map((p) => p.port))];
  const live = await Promise.all(ports.map(async (p) => ((await beviaAnswers(p)) && (await trusted(p)) ? p : 0)));
  return live.filter((p) => p > 0);
}
