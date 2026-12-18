import { execFile } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

/** The Muse CLI keeps its login here unless MUSE_AUTH_PATH points elsewhere. */
export function getMuseAuthPath(env: NodeJS.ProcessEnv = process.env, home = os.homedir()): string {
  return env.MUSE_AUTH_PATH?.trim() || path.join(home, ".config", "muse", "auth.json");
}

const KEYCHAIN_SERVICE = "ai.meta.dev.credentials";
const KEYCHAIN_ACCOUNT = "meta";

/** Only a device-code (`dca:`) login token can read the subscription; dashboard API keys get a 401. */
export function isMuseLoginToken(token: string): boolean {
  return token.startsWith("dca:");
}

/** `providers.meta.access_token` from auth.json, or null when the CLI keeps it in the Keychain instead. */
export function parseMuseAuthFile(text: string): string | null {
  try {
    const parsed = JSON.parse(text) as { providers?: { meta?: { access_token?: unknown } } };
    const token = parsed.providers?.meta?.access_token;
    return typeof token === "string" && token.trim() ? token.trim() : null;
  } catch {
    return null;
  }
}

/** The Keychain item's value is JSON `{"access_token": "dca:..."}`. */
export function parseMuseKeychainValue(text: string): string | null {
  try {
    const token = (JSON.parse(text) as { access_token?: unknown }).access_token;
    return typeof token === "string" && token.trim() ? token.trim() : null;
  } catch {
    const trimmed = text.trim();
    return isMuseLoginToken(trimmed) ? trimmed : null;
  }
}

const execFileAsync = promisify(execFile);

/** Asynchronous, so a slow Keychain doesn't freeze the view while it answers. */
async function readKeychainToken(): Promise<string | null> {
  if (process.platform !== "darwin") return null;
  try {
    const { stdout } = await execFileAsync(
      "security",
      ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-a", KEYCHAIN_ACCOUNT, "-w"],
      { encoding: "utf-8", timeout: 5000 },
    );
    return parseMuseKeychainValue(stdout);
  } catch {
    return null;
  }
}

/**
 * Resolves the Muse Code login token: the extension preference first, then the CLI's auth.json,
 * then the macOS Keychain item the CLI writes by default.
 */
export async function resolveMuseToken(preferenceToken: string): Promise<string | null> {
  const preference = preferenceToken.trim();
  if (preference) return preference;

  try {
    const fromFile = parseMuseAuthFile(fs.readFileSync(getMuseAuthPath(), "utf-8"));
    if (fromFile) return fromFile;
  } catch {
    // No auth.json: fall through to the Keychain.
  }
  return readKeychainToken();
}
