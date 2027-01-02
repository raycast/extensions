import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { chmod, copyFile, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const executeFile = promisify(execFile);
const companions = ["", "-wal", "-journal"];

async function fingerprint(filename: string) {
  try {
    const value = await stat(filename, { bigint: true });
    return `${value.ino}:${value.size}:${value.mtimeNs}:${value.ctimeNs}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function execute(database: string, queries: string[], readonly: boolean) {
  const { stdout } = await executeFile(
    "/usr/bin/sqlite3",
    [
      ...(readonly ? ["-readonly"] : []),
      "-json",
      "-cmd",
      // 直连只读遇到浏览器持锁时快速转入 APFS CoW 快照，避免空等。
      readonly ? ".timeout 30" : ".timeout 150",
      database,
      ...queries,
    ],
    {
      encoding: "buffer",
      timeout: 10000,
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return stdout;
}

/** Chrome 使用独占锁时，读取含 WAL/回滚日志且复制期间未变化的私有临时快照。 */
async function querySnapshotBytes(database: string, query: string) {
  const directory = await mkdtemp(path.join(tmpdir(), "blazwitcher-history-"));
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const target = path.join(directory, `history-${attempt}`);
      const before = await Promise.all(
        companions.map((suffix) => fingerprint(database + suffix)),
      );
      if (!before[0]) throw new Error("ENOENT: history");
      try {
        for (let i = 0; i < companions.length; i++) {
          if (!before[i]) continue;
          await copyFile(
            database + companions[i],
            target + companions[i],
            constants.COPYFILE_FICLONE,
          );
          await chmod(target + companions[i], 0o600);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw error;
      }
      const after = await Promise.all(
        companions.map((suffix) => fingerprint(database + suffix)),
      );
      if (before.some((value, i) => value !== after[i])) continue;
      // 仅临时副本允许恢复 WAL/回滚日志。源数据库始终只读。
      // 单次 sqlite3 进程同时完成完整性校验与查询，减少一半子进程启动开销。
      const combined = await execute(
        target,
        ["PRAGMA quick_check(1);", query],
        false,
      );
      const newline = combined.indexOf(10);
      const integrityRaw = combined.toString(
        "utf8",
        0,
        newline === -1 ? combined.length : newline,
      );
      const integrity = JSON.parse(integrityRaw || "[]");
      if (integrity[0]?.quick_check !== "ok")
        throw new Error(
          "The history snapshot failed its integrity check. Reopen the command later.",
        );
      return newline === -1 ? Buffer.alloc(0) : combined.subarray(newline + 1);
    }
    throw new Error(
      "Chrome history is being updated. A stable snapshot is unavailable. Reopen the command later.",
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function queryReadonlyBytes(database: string, query: string) {
  try {
    return await execute(database, [query], true);
  } catch (error) {
    if (!/database is locked|database is busy|SQLITE_BUSY/.test(String(error)))
      throw error;
    return querySnapshotBytes(database, query);
  }
}

export async function querySnapshot(database: string, query: string) {
  return (await querySnapshotBytes(database, query)).toString("utf8").trim();
}

export async function queryReadonly(database: string, query: string) {
  return (await queryReadonlyBytes(database, query)).toString("utf8");
}
