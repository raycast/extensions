import * as fs from "node:fs";
import * as path from "node:path";
import { IndexSnapshot } from "./snapshot";

const INDEX_FILE = "index.json";
const LOCK_FILE = "scan.lock";
const FORMAT_VERSION = 1;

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
   * Takes the scan lock so two commands (the open view and the background refresh) don't both
   * run a full scan. A lock older than `staleMs` is taken over. Returns a release function, or
   * null when another scan holds the lock.
   */
  tryLock(staleMs = 10 * 60_000): (() => void) | null {
    fs.mkdirSync(this.directory, { recursive: true });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = fs.openSync(this.lockPath, "wx");
        fs.writeSync(fd, JSON.stringify({ pid: process.pid, since: new Date().toISOString() }));
        fs.closeSync(fd);
        return () => fs.rmSync(this.lockPath, { force: true });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") {
          throw e;
        }
        const age = Date.now() - (fs.statSync(this.lockPath, { throwIfNoEntry: false })?.mtimeMs ?? 0);
        if (age < staleMs) {
          return null;
        }
        fs.rmSync(this.lockPath, { force: true });
      }
    }
    return null;
  }
}
