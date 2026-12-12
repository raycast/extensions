import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, open } from "node:fs/promises";
import path from "node:path";

/** lockf takes a BSD lock on the shared open file description. Closing our
 * descriptor releases it even if the Raycast process is terminated. */
export async function withNotificationLock<T>(
  directory: string,
  work: () => Promise<T>,
): Promise<T> {
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = await open(
    path.join(directory, "clear-notifications.lock"),
    "a+",
    0o600,
  );
  try {
    const child = spawn("/usr/bin/lockf", ["-s", "-t", "0", "3"], {
      stdio: ["ignore", "ignore", "ignore", file.fd],
      timeout: 2000,
    });
    const [code] = await once(child, "close");
    if (code === 75)
      throw new Error(
        "Another notification action is already running. Try again shortly.",
      );
    if (code !== 0)
      throw new Error("Could not lock notification actions on this Mac.");
    return await work();
  } finally {
    await file.close();
  }
}
