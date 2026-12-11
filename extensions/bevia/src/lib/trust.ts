// Is it really Bevia listening on this port? Asked before the extension sends its saved key anywhere.
//
// A port number alone proves nothing: after Bevia stops, any other program could start listening on the same port and
// answer like Bevia does. So the extension asks the computer itself, not the program on the port:
//   1. While Bevia runs a World, it writes the process number of its engine in `engine-pid`, beside that World's
//      `engine-port`, and removes it when it stops cleanly. Both live in the person's own data folder.
//   2. The operating system says which process is listening on the port (`lsof` on macOS, `netstat` on Windows).
//   3. The key is sent only when that process is the one Bevia recorded, and it is Bevia's engine program.
// Anything that can't be checked counts as "not Bevia": the key stays where it is and nothing is sent.

import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const ENGINE = "bevia-local-engine";

function run(file: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: 3000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) =>
      resolve(err && !stdout ? "" : String(stdout)),
    );
  });
}

function recordedPid(dir: string): number | null {
  try {
    const n = parseInt(fs.readFileSync(path.join(dir, "engine-pid"), "utf8").trim(), 10);
    return Number.isInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** The process listening on this port of 127.0.0.1, as the operating system reports it. */
async function listenerPid(port: number): Promise<number | null> {
  if (process.platform === "win32") {
    const root = process.env.SystemRoot || "C:\\Windows";
    const out = await run(path.join(root, "System32", "netstat.exe"), ["-ano", "-p", "TCP"]);
    for (const line of out.split(/\r?\n/)) {
      const cols = line.trim().split(/\s+/);
      // TCP  127.0.0.1:60070  0.0.0.0:0  LISTENING  49402
      if (cols.length >= 5 && cols[0] === "TCP" && cols[1] === `127.0.0.1:${port}` && cols[3] === "LISTENING") {
        const n = parseInt(cols[4], 10);
        if (Number.isInteger(n) && n > 0) return n;
      }
    }
    return null;
  }
  const out = await run("/usr/sbin/lsof", ["-nP", "-a", `-iTCP@127.0.0.1:${port}`, "-sTCP:LISTEN", "-Fp"]);
  const pids = out
    .split("\n")
    .filter((l) => l.startsWith("p"))
    .map((l) => parseInt(l.slice(1), 10));
  return pids.length === 1 && Number.isInteger(pids[0]) ? pids[0] : null;
}

/** True when this process is Bevia's engine for this data folder. */
async function isBeviaEngine(pid: number, dir: string): Promise<boolean> {
  if (process.platform === "win32") {
    const root = process.env.SystemRoot || "C:\\Windows";
    const out = await run(path.join(root, "System32", "tasklist.exe"), ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"]);
    return out.toLowerCase().includes(`"${ENGINE}.exe"`);
  }
  const args = await run("/bin/ps", ["-ww", "-p", String(pid), "-o", "args="]);
  return args.includes(ENGINE) && args.includes(dir);
}

/** True only when the computer confirms Bevia's own engine, started for this data folder, is listening on the port. */
export async function beviaOwnsPort(port: number, dir: string): Promise<boolean> {
  const recorded = recordedPid(dir);
  if (recorded === null) return false;
  const listening = await listenerPid(port);
  if (listening !== recorded) return false;
  return isBeviaEngine(listening, dir);
}
