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
  try {
    return JSON.parse(readFileSync(join(getDataDir(), file), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}
export function atomicWrite(path: string, text: string | Buffer, mode = 0o600) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, text, { mode });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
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
    deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      mkdirSync(dir);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      try {
        const age = Date.now() - statSync(dir).mtimeMs;
        if (age > staleMs) {
          const owner = read<{ pid: number } | null>(
            join(name, "owner.json"),
            null,
          );
          let alive = !!owner;
          if (owner)
            try {
              process.kill(owner.pid, 0);
            } catch (e) {
              alive = (e as NodeJS.ErrnoException).code !== "ESRCH";
            }
          if (!alive && Date.now() - statSync(dir).mtimeMs > staleMs) {
            const stale = dir + "." + randomUUID();
            renameSync(dir, stale);
            rmSync(stale, { recursive: true });
            continue;
          }
        }
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw e;
      }
      if (Date.now() >= deadline) throw Error("Alarm store busy");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
    }
  }
  try {
    write(join(name, "owner.json"), {
      pid: process.pid,
      timestamp: Date.now(),
    });
    return fn();
  } finally {
    rmSync(dir, { recursive: true, force: true });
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
