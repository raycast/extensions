import { environment } from "@raycast/api";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { lock } from "proper-lockfile";

export async function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  const directory = environment.supportPath;
  await mkdir(directory, { recursive: true });
  // Commands and widgets can run in separate processes. Only one may rotate the shared refresh token.
  const release = await lock(join(directory, "ipfos-auth"), {
    realpath: false,
    stale: 12_000,
    retries: { retries: 28, factor: 1, minTimeout: 450, maxTimeout: 450 },
  });
  try {
    return await operation();
  } finally {
    await release();
  }
}
