/** Polls until `check` returns true. Returns false when all attempts are used. */
export async function waitFor(check: () => Promise<boolean>, attempts = 12, intervalMs = 250): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, intervalMs));
    if (await check()) return true;
  }
  return false;
}
