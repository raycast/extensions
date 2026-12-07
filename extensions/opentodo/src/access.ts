import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { access, constants } from "node:fs/promises";
import { serverOrigin } from "./client";

const run = promisify(execFile);
async function binary() {
  for (const candidate of [
    "/opt/homebrew/bin/cloudflared",
    "/usr/local/bin/cloudflared",
    "/opt/local/bin/cloudflared",
  ]) {
    if (
      await access(candidate, constants.X_OK).then(
        () => true,
        () => false,
      )
    )
      return candidate;
  }
  throw new Error(
    "Install cloudflared with Homebrew or MacPorts to use browser sign-in.",
  );
}

export async function cachedAccess(server: string): Promise<string> {
  const origin = serverOrigin(server);
  const file = await binary();
  try {
    const { stdout } = await run(file, ["access", "token", "--app", origin], {
      timeout: 6000,
    });
    const jwt = stdout.trim();
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jwt))
      return jwt;
  } catch {
    /* Never include subprocess output, which can contain a credential. */
  }
  throw new Error(
    "Check your connection, then sign in to Cloudflare Access in Check Connection.",
  );
}

export async function signIn(server: string) {
  const origin = serverOrigin(server);
  const file = await binary();
  try {
    await run(file, ["access", "login", "--quiet", origin], {
      timeout: 120000,
    });
  } catch {
    throw new Error(
      "Cloudflare sign-in did not finish. Check your connection and Access policy, then try again.",
    );
  }
}
