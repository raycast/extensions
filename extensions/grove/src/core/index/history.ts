import * as fs from "node:fs";
import * as path from "node:path";
import { pathKey } from "../paths";

const HISTORY_FILE = "history.json";

/**
 * When each item was last launched through Grove (history.json:
 * `{"lastLaunchedUtc": {"<path>": "<ISO time>"}}`, the same format as the C# version's).
 */
export class LaunchHistory {
  readonly filePath: string;
  private entries = new Map<string, { path: string; ms: number }>();

  constructor(readonly directory: string) {
    this.filePath = path.join(directory, HISTORY_FILE);
  }

  load(): this {
    this.entries = new Map();
    try {
      const data = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      for (const [p, when] of Object.entries(data?.lastLaunchedUtc ?? {})) {
        const ms = typeof when === "string" ? Date.parse(when) : NaN;
        if (!Number.isNaN(ms)) {
          this.entries.set(pathKey(p), { path: p, ms });
        }
      }
    } catch {
      // missing or corrupt: start empty
    }
    return this;
  }

  /** Last launch in ms since the epoch, or undefined if never launched. */
  lastLaunched(p: string): number | undefined {
    return this.entries.get(pathKey(p))?.ms;
  }

  record(p: string, when = Date.now()): void {
    this.entries.set(pathKey(p), { path: p, ms: when });
    const lastLaunchedUtc: Record<string, string> = {};
    for (const entry of this.entries.values()) {
      lastLaunchedUtc[entry.path] = new Date(entry.ms).toISOString();
    }
    try {
      fs.mkdirSync(this.directory, { recursive: true });
      const temp = `${this.filePath}.${process.pid}.tmp`;
      fs.writeFileSync(temp, JSON.stringify({ lastLaunchedUtc }));
      fs.renameSync(temp, this.filePath);
    } catch {
      // History is a nicety; never fail a launch over it.
    }
  }
}
