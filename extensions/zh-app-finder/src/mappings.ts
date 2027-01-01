import { lockSync } from "proper-lockfile";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { App } from "./scan";

export type Mapping = Pick<App, "name" | "path" | "bundleId"> & {
  keyword: string;
};
const key = (s: string) => s.trim().normalize("NFC").toLowerCase();
export const lookup = (entries: Mapping[], query: string) =>
  entries.find((m) => key(m.keyword) === key(query));
export const matchesTarget = (mapping: Mapping, app: App) =>
  mapping.path === app.path &&
  (mapping.bundleId
    ? mapping.bundleId === app.bundleId
    : mapping.name === app.name);

const file = (dir: string) => join(dir, "user-mappings.json");
function validate(entries: Mapping[]) {
  const seen = new Set<string>();
  if (!Array.isArray(entries)) throw Error("映射格式错误");
  for (const m of entries) {
    if (
      !m ||
      typeof m.keyword !== "string" ||
      !key(m.keyword) ||
      typeof m.path !== "string" ||
      !m.path ||
      typeof m.name !== "string" ||
      (m.bundleId !== undefined && typeof m.bundleId !== "string")
    )
      throw Error("映射格式错误");
    if (seen.has(key(m.keyword))) throw Error("该关键词已被使用");
    seen.add(key(m.keyword));
  }
  return entries;
}

export function readMappings(dir: string): Mapping[] {
  try {
    return validate(JSON.parse(readFileSync(file(dir), "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw Error("自定义映射读取失败，已禁止覆盖");
  }
}

// Only the manual editor and confirmed delete action may write this file.
export function saveMappings(
  dir: string,
  previous: Mapping[],
  next: Mapping[],
) {
  validate(next);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // The lock is independent of the staging file. Only its current owner
  // can discard a partial save left by a crash. Never promote it on startup.
  const release = lockSync(file(dir), { realpath: false, stale: 10000 });
  const tmp = file(dir) + ".tmp";
  try {
    if (JSON.stringify(readMappings(dir)) !== JSON.stringify(previous))
      throw Error("映射已更改，请重新打开 zhapp");
    rmSync(tmp, { force: true });
    writeFileSync(tmp, JSON.stringify(next), { flag: "wx", mode: 0o600 });
    renameSync(tmp, file(dir));
  } finally {
    release();
  }
}
