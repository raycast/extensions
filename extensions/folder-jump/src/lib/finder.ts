import { execFile } from "child_process";

/**
 * Raycast's open(path, "com.apple.finder") brings Finder forward without the folder for dot-folders
 * (~/.ssh, ~/.config): Finder shows its default window instead. /usr/bin/open passes the folder through.
 */
export function finderOpenArgs(path: string): string[] {
  if (!path.startsWith("/")) throw new Error(`Expected an absolute path, got "${path}"`);
  return ["-b", "com.apple.finder", path];
}

export function openFolderInFinder(path: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile("/usr/bin/open", finderOpenArgs(path), { timeout: 10_000 }, (error, _stdout, stderr) => {
      if (error) reject(new Error(stderr.trim() || error.message));
      else resolve();
    });
  });
}
