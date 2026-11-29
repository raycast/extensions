import * as fs from "fs";
import * as path from "path";

/**
 * On-disk pidfile registry — the ONLY mutation path (F4 fix, single owner).
 *
 * Cross-process problem this solves: every caller used to do its own
 * read-modify-write (readPidRegistry → mutate → writePidRegistry). When two
 * extension processes (menu-bar relaunch every 30s, setup command) write from
 * a stale base, the second write silently clobbers the first's entries
 * (lost update) → new tunnels orphaned / stale entries resurrected.
 *
 * Design: mutations are expressed as OPS applied onto a FRESH read performed
 * inside a lockfile critical section, then written with the existing
 * tmp+rename atomic write. LocalStorage-style merge is not needed here —
 * the filesystem gives us a real mutex (O_EXCL create), so disjoint
 * concurrent mutations (e.g. spawn-write vs delete-write) both land.
 */

export interface PidRecord {
  pid: number;
  startedAt: string;
  /** keyPath of the tunnel at spawn time — used to verify identity when config was deleted/edited */
  keyPath: string;
}

export type PidRegistry = Record<string, PidRecord>;

export type RegistryOp =
  | { kind: "set"; id: string; record: PidRecord }
  | { kind: "delete"; id: string }
  /**
   * Delete only if the on-disk entry still has this pid — a concurrently
   * respawned entry (new pid) must not be removed by a stale delete.
   */
  | { kind: "deleteIf"; id: string; expect: { pid: number } };

/** Critical sections are ~1ms (one read + one rename); a lock held for seconds = holder died mid-mutation. */
export const LOCK_STALE_MS = 2_000;
/** Bound on waiting for a fresh lock; after this we proceed unlocked (merge-read still applies ops onto fresh state). */
export const LOCK_MAX_WAIT_MS = 5_000;
const LOCK_POLL_MS = 10;

function isPidRecord(value: unknown): value is PidRecord {
  if (typeof value !== "object" || value === null) return false;
  const o = value as Record<string, unknown>;
  // pid must be a positive int — pid 0/-pid would make kill(-0)/isAlive(0) hit our own process group
  return (
    Number.isInteger(o.pid) &&
    (o.pid as number) > 0 &&
    typeof o.startedAt === "string" &&
    typeof o.keyPath === "string"
  );
}

export function readRegistry(file: string): PidRegistry {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return {};
    // drop malformed entries (self-healing on the next write) — a half-written
    // record must never reach isAlive/killTree
    const registry: PidRegistry = {};
    for (const [id, rec] of Object.entries(parsed)) {
      if (isPidRecord(rec)) registry[id] = rec;
    }
    return registry;
  } catch {
    /* no file yet or corrupt JSON — treat as empty */
    return {};
  }
}

export function writeRegistryAtomic(file: string, registry: PidRegistry): void {
  // atomic write (tmp + rename) — avoid corrupt JSON if the extension is killed mid-write
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(registry, null, 2));
  fs.renameSync(tmp, file);
}

function applyOps(registry: PidRegistry, ops: RegistryOp[]): PidRegistry {
  const next = { ...registry };
  for (const op of ops) {
    switch (op.kind) {
      case "set":
        next[op.id] = op.record;
        break;
      case "delete":
        delete next[op.id];
        break;
      case "deleteIf": {
        const cur = next[op.id];
        if (cur && cur.pid === op.expect.pid) delete next[op.id];
        break;
      }
    }
  }
  return next;
}

/** A lockfile older than staleMs is assumed orphaned (holder died between create & unlink) — remove it. */
function tryBreakStaleLock(lockPath: string, staleMs: number): void {
  try {
    const st = fs.statSync(lockPath);
    if (Date.now() - st.mtimeMs > staleMs) {
      // best-effort: the holder may have just released and a new acquirer may
      // have created it between stat & unlink — losing that race is acceptable
      // (worst case we serialize anyway via the retry loop).
      fs.unlinkSync(lockPath);
    }
  } catch {
    /* stat failed (released between create & stat) — retry loop handles it */
  }
}

function waitSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, ms);
}

/**
 * Apply `ops` onto a FRESH read of `file` inside a lockfile critical section,
 * then write atomically. This is the shared mutation path — per-caller
 * read-modify-write snapshots are the bug this replaces.
 */
export function mutateRegistry(
  file: string,
  ops: RegistryOp[],
  /**
   * Lock-timing overrides — sanctioned testability seam for the deterministic
   * lockfile tests (stale-break / contended-holder paths without real waits).
   * Production callers pass nothing.
   */
  opts?: { lockStaleMs?: number; lockMaxWaitMs?: number },
): void {
  const lockPath = `${file}.lock`;
  const staleMs = opts?.lockStaleMs ?? LOCK_STALE_MS;
  const deadline = Date.now() + (opts?.lockMaxWaitMs ?? LOCK_MAX_WAIT_MS);
  let locked = false;
  for (;;) {
    try {
      // O_EXCL create = atomic cross-process mutex acquisition
      fs.writeFileSync(lockPath, String(process.pid), { flag: "wx" });
      locked = true;
      break;
    } catch {
      tryBreakStaleLock(lockPath, staleMs);
      if (Date.now() >= deadline) break; // wedged holder — proceed unlocked; ops still merge onto fresh state
      waitSync(LOCK_POLL_MS);
    }
  }
  try {
    // Re-read INSIDE the critical section: ops apply onto the newest state so a
    // concurrent writer's entries are preserved, not clobbered by a stale snapshot.
    writeRegistryAtomic(file, applyOps(readRegistry(file), ops));
  } catch {
    /* supportPath unwritable — don't block the caller (same contract as before) */
  } finally {
    if (locked) {
      try {
        fs.unlinkSync(lockPath);
      } catch {
        /* already removed */
      }
    }
  }
}
