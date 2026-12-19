import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

/** A fresh folder under the OS temp folder, deleted by {@link TempDir.dispose}. */
export class TempDir {
  readonly path: string;

  constructor() {
    // Git reports real paths, and the temp folder may not be one: on macOS it is a symlink
    // (/var → /private/var), and on Windows it can contain 8.3 short names (C:\Users\RUNNER~1).
    // Only the native realpath expands short names.
    const base = path.join(fs.realpathSync.native(os.tmpdir()), "grove-tests");
    fs.mkdirSync(base, { recursive: true });
    this.path = path.join(base, randomBytes(6).toString("hex"));
    fs.mkdirSync(this.path);
  }

  /** Full path of a relative path inside the folder ('/' separators are fine). */
  combine(...relative: string[]): string {
    return path.join(this.path, ...relative);
  }

  /** Writes a file (creating its folders) and returns its full path. */
  file(relative: string, content = ""): string {
    const full = this.combine(relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    return full;
  }

  /** Creates a folder (and its parents) and returns its full path. */
  dir(relative: string): string {
    const full = this.combine(relative);
    fs.mkdirSync(full, { recursive: true });
    return full;
  }

  dispose(): void {
    try {
      fs.rmSync(this.path, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // Best effort: a process may still hold a file open.
    }
  }
}

/** An absolute path that is valid on this platform but need not exist ("C:\a" or "/a"). */
export function fakeAbsolute(...segments: string[]): string {
  return process.platform === "win32" ? path.win32.join("C:\\", ...segments) : path.posix.join("/", ...segments);
}
