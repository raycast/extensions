import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/** The Muse CLI keeps its login here unless MUSE_AUTH_PATH points elsewhere. */
export function getMuseAuthPath(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): string {
  return env.MUSE_AUTH_PATH?.trim() || path.join(home, ".config", "muse", "auth.json");
}

/** Only a device-code (`dca:`) login token can read the subscription; dashboard API keys get a 401. */
export function isMuseLoginToken(token: string): boolean {
  return token.startsWith("dca:");
}

/** `providers.meta.access_token` from auth.json, or null when no token is present. */
export function parseMuseAuthFile(text: string): string | null {
  try {
    const parsed = JSON.parse(text) as { providers?: { meta?: { access_token?: unknown } } };
    const token = parsed.providers?.meta?.access_token;
    return typeof token === "string" && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

export async function resolveMuseToken(preferenceToken: string): Promise<string | null> {
  if (preferenceToken.trim()) return preferenceToken.trim();
  try {
    return parseMuseAuthFile(await fs.promises.readFile(getMuseAuthPath(), "utf8"));
  } catch {
    return null;
  }
}
