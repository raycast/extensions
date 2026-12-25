import * as fs from "node:fs";
import * as path from "node:path";
import { IndexSnapshot } from "./snapshot";

const INDEX_FILE = "index.json";
const LOCK_FILE = "scan.lock";
const FORMAT_VERSION = 1;
/** How often a running scan touches its lock file. */
const LOCK_HEARTBEAT_MS = 5_000;
/** A lock file not touched for this long was left by a scan that was stopped. */
const LOCK_STALE_MS = 30_000;

/** Reads and writes the index snapshot (index.json) in Grove's data folder. */
export class IndexStore {
  readonly filePath: string;
  private readonly lockPath: string;

  constructor(readonly directory: string) {
    this.filePath = path.join(directory, INDEX_FILE);
    this.lockPath = path.join(directory, LOCK_FILE);
  }

  /** The saved snapshot, or null when it is missing, unreadable or from another format version. */
  load(): IndexSnapshot | null {
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (data?.version !== FORMAT_VERSION || !Array.isArray(data.items) || typeof data.locations !== "object") {
        return null;
      }
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { version, ...snapshot } = data;
      return snapshot as IndexSnapshot;
    } catch {
      return null;
    }
  }

  /** Saves compact JSON: written to a temp file, then renamed over index.json. */
  save(snapshot: IndexSnapshot): void {
    fs.mkdirSync(this.directory, { recursive: true });
    const temp = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ version: FORMAT_VERSION, ...snapshot }));
    fs.renameSync(temp, this.filePath);
  }

  /**
   * Takes the scan lock so two commands (a view's refresh and the background refresh) don't
   * both run a full scan. While held, the lock file is touched every `heartbeatMs`. A lock not
   * touched for `staleMs` belonged to a scan that was stopped (Raycast unloads a command
   * without warning) and is taken over. The process id can't tell: every Raycast command runs
   * in the same long-lived process. Returns a release function, or null when another scan
   * holds the lock.
   */
  tryLock(staleMs = LOCK_STALE_MS, heartbeatMs = LOCK_HEARTBEAT_MS): (() => void) | null {
    fs.mkdirSync(this.directory, { recursive: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = fs.openSync(this.lockPath, "wx");
        fs.writeSync(fd, JSON.stringify({ pid: process.pid, since: new Date().toISOString() }));
        fs.closeSync(fd);
        const heartbeat = setInterval(() => {
          try {
            const now = new Date();
            fs.utimesSync(this.lockPath, now, now);
          } catch {
            // Gone or unreadable: the next tryLock elsewhere decides.
          }
        }, heartbeatMs);
        heartbeat.unref();
        return () => {
          clearInterval(heartbeat);
          fs.rmSync(this.lockPath, { force: true });
        };
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") {
          throw e;
        }
        if (this.isLocked(staleMs)) {
          return null;
        }
        fs.rmSync(this.lockPath, { force: true });
      }
    }
    return null;
  }

  /** Whether a scan that is still running holds the lock. */
  isLocked(staleMs = LOCK_STALE_MS): boolean {
    const touched = fs.statSync(this.lockPath, { throwIfNoEntry: false })?.mtimeMs;
    return touched !== undefined && Date.now() - touched < staleMs;
  }

  /** When index.json was last written (ms since the epoch), or 0 when there is none. */
  savedMs(): number {
    return fs.statSync(this.filePath, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  }
}
