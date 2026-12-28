import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
} from "node:fs";

import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { Alarm, StoreData, RunnerLock } from "./types";

const sleepSync = (ms: number) => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

const isTransientFsError = (error: unknown) => {
  const code = (error as NodeJS.ErrnoException)?.code;
  return code === "EPERM" || code === "EACCES" || code === "EBUSY";
};

let supportPath: string | undefined;
export function setDataDir(path: string) {
  supportPath = path;
}
export function getDataDir() {
  const dir = process.env.RAYCAST_ALARM_DATA_DIR || supportPath;
  if (!dir) throw Error("Alarm storage has not been initialized");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
function read<T>(file: string, fallback: T): T {
  const fullPath = join(getDataDir(), file);
  for (let attempt = 0; ; attempt++) {
    try {
      return JSON.parse(readFileSync(fullPath, "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
      if (isTransientFsError(error) && attempt < 10) {
        sleepSync(10);
        continue;
      }
      throw error;
    }
  }
}
export function atomicWrite(path: string, text: string | Buffer, mode = 0o600) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, text, { mode });
    for (let attempt = 0; ; attempt++) {
      try {
        renameSync(tmp, path);
        break;
      } catch (error) {
        if (isTransientFsError(error) && attempt < 12) {
          sleepSync(12);
          continue;
        }
        throw error;
      }
    }
  } finally {
    try {
      rmSync(tmp, { force: true });
    } catch {
      // Best-effort temp cleanup.
    }
  }
}
const write = (file: string, data: unknown) =>
  atomicWrite(join(getDataDir(), file), JSON.stringify(data));
export function withLock<T>(
  fn: () => T,
  name = "store.lock",
  timeoutMs = 2000,
  staleMs = 10000,
): T {
  const dir = join(getDataDir(), name),
    deadline = Date.now() + timeoutMs,
    hardStaleMs = Math.max(staleMs * 6, 60000);
  for (;;) {
    try {
      mkdirSync(dir);
      break;
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code !== "EEXIST" && !isTransientFsError(e)) throw e;
      if (code === "EEXIST") {
        try {
          const age = Date.now() - statSync(dir).mtimeMs;
          if (age > staleMs) {
            const owner = read<{ pid: number; timestamp?: number } | null>(
              join(name, "owner.json"),
              null,
            );
            const ownerAge =
              owner?.timestamp && Number.isFinite(owner.timestamp)
                ? Date.now() - owner.timestamp
                : age;
            let alive =
              !!owner && age <= hardStaleMs && ownerAge <= hardStaleMs;
            if (alive && owner) {
              try {
                process.kill(owner.pid, 0);
              } catch (killErr) {
                alive = (killErr as NodeJS.ErrnoException).code !== "ESRCH";
              }
            }
            if (!alive && Date.now() - statSync(dir).mtimeMs > staleMs) {
              const stale = dir + "." + randomUUID();
              renameSync(dir, stale);
              rmSync(stale, { recursive: true, force: true });
              continue;
            }
          }
        } catch (evictErr) {
          if (
            (evictErr as NodeJS.ErrnoException).code === "ENOENT" ||
            isTransientFsError(evictErr)
          ) {
            if (Date.now() < deadline) {
              sleepSync(15);
              continue;
            }
          } else {
            throw evictErr;
          }
        }
      }
      if (Date.now() >= deadline) throw Error("Alarm store busy");
      sleepSync(15);
    }
  }
  try {
    write(join(name, "owner.json"), {
      pid: process.pid,
      timestamp: Date.now(),
    });
    return fn();
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // Lock directory will expire cleanly if momentarily held by AV scanner.
    }
  }
}
export function readStore() {
  const data = read<StoreData>("alarms.json", {
    version: 1,
    revision: 0,
    alarms: [],
    updatedAt: new Date().toISOString(),
  });
  if (
    data?.version !== 1 ||
    !Array.isArray(data.alarms) ||
    !Number.isInteger(data.revision)
  )
    throw Error("Invalid alarm data. The saved file has been left unchanged.");
  return data;
}
export function updateStore(
  change: (rows: Alarm[]) => Alarm[],
  guard?: Pick<Alarm, "id" | "triggerToken">,
) {
  return withLock(() => {
    const data = readStore();
    if (
      guard &&
      !data.alarms.some(
        (a) => a.id === guard.id && a.triggerToken === guard.triggerToken,
      )
    )
      return data;
    const before = JSON.stringify(data.alarms);
    data.alarms = change(data.alarms);
    if (before !== JSON.stringify(data.alarms)) {
      data.revision++;
      data.updatedAt = new Date().toISOString();
      write("alarms.json", data);
    }
    return data;
  });
}
export const readRunnerLock = () =>
  read<RunnerLock | null>("runner.lock.json", null);
export const writeRunnerLock = (r: RunnerLock) => write("runner.lock.json", r);
export const clearRunnerLock = () =>
  rmSync(join(getDataDir(), "runner.lock.json"), { force: true });
