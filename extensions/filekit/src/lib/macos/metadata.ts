import { chmod, lstat, symlink, utimes } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { FileKitError } from "../errors";
import { type ConflictHandlers, type CreateResult, createExclusive } from "../filesystem/create";
import { runAppleScript, runFile } from "../shell/run";

/** Extended attribute names and sizes (`xattr -l` would print values; names are enough and safe). */
export async function listXattrs(path: string): Promise<{ name: string; bytes: number }[]> {
  try {
    const { stdout } = await runFile("/usr/bin/xattr", [path], { timeoutMs: 5000 });
    const names = stdout.split("\n").filter(Boolean);
    const out: { name: string; bytes: number }[] = [];
    for (const name of names) {
      const v = await runFile("/usr/bin/xattr", ["-px", name, path], { timeoutMs: 5000 }).catch(() => ({ stdout: "" }));
      out.push({ name, bytes: v.stdout.replace(/\s+/g, "").length / 2 });
    }
    return out;
  } catch {
    return [];
  }
}

/** POSIX permissions and ACL entries, as `ls -le` prints them. */
export async function permissionDetails(path: string): Promise<{ owner: string; group: string; acl: string[] }> {
  const { stdout } = await runFile("/bin/ls", ["-lde", path], { timeoutMs: 5000 });
  const [first, ...rest] = stdout.split("\n").filter(Boolean);
  const parts = first.trim().split(/\s+/);
  return { owner: parts[2] ?? "", group: parts[3] ?? "", acl: rest.map((l) => l.trim()) };
}

const CREATION_SCRIPT = `ObjC.import("Foundation");
function run(argv) {
  const date = $.NSDate.dateWithTimeIntervalSince1970(Number(argv[1]));
  const ok = $.NSFileManager.defaultManager.setAttributesOfItemAtPathError($({ NSFileCreationDate: date }), argv[0], Ref());
  return ok ? "ok" : "fail";
}`;

/** Sets the modification and/or creation date. The access time is kept. */
export async function setDates(path: string, dates: { modifiedMs?: number; createdMs?: number }): Promise<void> {
  const s = await lstat(path);
  if (dates.modifiedMs !== undefined) await utimes(path, s.atime, new Date(dates.modifiedMs));
  if (dates.createdMs !== undefined) {
    const r = await runFile(
      "/usr/bin/osascript",
      ["-l", "JavaScript", "-e", CREATION_SCRIPT, path, String(dates.createdMs / 1000)],
      { timeoutMs: 10_000 },
    );
    if (r.stdout.trim() !== "ok")
      throw new FileKitError("command-failed", `Couldn't change the creation date of ${basename(path)}`);
  }
}

export async function readComment(path: string): Promise<string> {
  const { stdout } = await runFile("/usr/bin/mdls", ["-raw", "-name", "kMDItemFinderComment", path], {
    timeoutMs: 5000,
  }).catch(() => ({ stdout: "" }));
  const v = stdout.trim();
  return v === "(null)" ? "" : v;
}

const COMMENT_SCRIPT = `on run argv
  set theItem to (POSIX file (item 1 of argv)) as alias
  tell application "Finder" to set comment of theItem to (item 2 of argv)
  return "ok"
end run`;

/** Sets the Finder comment (Get Info → Comments). Needs Finder automation permission. */
export async function writeComment(path: string, comment: string): Promise<void> {
  await runAppleScript(COMMENT_SCRIPT, [path, comment.slice(0, 750)]);
}

/** Creates a symbolic link next to the target, named "<name> link" (free name). */
export function makeSymlink(target: string, handlers: ConflictHandlers): Promise<CreateResult> {
  return createExclusive(
    dirname(target),
    `${basename(target)} link`,
    (path) => symlink(target, path),
    { ...handlers, policy: "keep-both" },
    false,
  );
}

const ALIAS_SCRIPT = `on run argv
  set theItem to (POSIX file (item 1 of argv)) as alias
  tell application "Finder"
    set theAlias to make new alias file at (container of theItem) to theItem
    return POSIX path of (theAlias as alias)
  end tell
end run`;

/** A Finder alias (follows the item when it moves). Finder names it; returns its path. */
export async function makeAlias(target: string): Promise<string> {
  const out = await runAppleScript(ALIAS_SCRIPT, [target], { timeoutMs: 15_000 });
  return out.replace(/\/$/, "");
}

/** Opens the AirDrop window and reveals the items, ready to drag. macOS offers no scriptable AirDrop send. */
export async function revealForAirDrop(paths: string[]): Promise<void> {
  await runFile("/usr/bin/open", ["-a", "AirDrop"], { timeoutMs: 10_000 }).catch(() =>
    runFile("/usr/bin/open", ["/System/Library/CoreServices/Finder.app/Contents/Applications/AirDrop.app"]),
  );
  await runFile("/usr/bin/open", ["-R", ...paths.slice(0, 50)]);
}

/** Sets permission bits (never on a symlink's target). */
export async function setMode(path: string, mode: number): Promise<void> {
  const info = await lstat(path);
  if (info.isSymbolicLink()) throw new FileKitError("not-supported", "Symbolic links' permissions can't be changed");
  await chmod(path, mode & 0o7777);
}
