import * as fs from "node:fs";
import * as path from "node:path";

export const LOG_FILE_NAME = "grove.log";
const MAX_BYTES = 512 * 1024;

/**
 * grove.log: one timestamped line per event (scans, launch failures). When it passes 512 KB it
 * becomes grove.log.old and a new file starts. Never throws.
 */
export class GroveLog {
  readonly filePath: string;

  constructor(directory: string) {
    this.filePath = path.join(directory, LOG_FILE_NAME);
  }

  write(message: string, now = new Date()): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      if ((fs.statSync(this.filePath, { throwIfNoEntry: false })?.size ?? 0) > MAX_BYTES) {
        fs.renameSync(this.filePath, `${this.filePath}.old`);
      }
      fs.appendFileSync(this.filePath, `${now.toISOString()} ${message.replace(/\r?\n/g, " | ")}\n`);
    } catch {
      // Logging must never break a command.
    }
  }

  error(message: string, error: unknown): void {
    this.write(`${message}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
  }
}
