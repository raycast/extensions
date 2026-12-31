import { randomUUID } from "crypto";
import { renameSync, unlinkSync, writeFileSync } from "fs";

export function writeFileAtomically(path: string, contents: string): void {
  // Concurrent writes within one process share a PID.
  const temporaryPath = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporaryPath, contents, { encoding: "utf8", mode: 0o600 });
    renameSync(temporaryPath, path);
  } catch (error) {
    try {
      unlinkSync(temporaryPath);
    } catch {
      // The temporary file may not have been created before the write failed.
    }
    throw error;
  }
}
