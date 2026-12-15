import { getPreferenceValues } from "@raycast/api";
import { execFile, spawn } from "child_process";
import { createHash } from "crypto";
import { existsSync } from "fs";
import { dirname } from "path";
import { createInterface } from "readline";
import { promisify } from "util";
import { platform } from "~/utils/platform";

/**
 * Integration with [pinentry-touchid](https://github.com/jorgelbg/pinentry-touchid).
 *
 * pinentry-touchid is a pinentry program (Assuan protocol) that stores a secret in the macOS Keychain and
 * guards every later read of it with Touch ID. The first time, it falls back to pinentry-mac to ask for the
 * secret and saves it. We talk to it exactly like gpg-agent would, so the master password never touches
 * the extension's storage: it lives only in the user's Keychain.
 *
 * pinentry-touchid only uses the Keychain when it receives `OPTION allow-external-password-cache`, a
 * `SETKEYINFO x/<id>`, and a description containing `"Name <email>"` and `ID <8 or 16 chars>,`.
 */

const DEFAULT_BINARY_PATHS = ["/opt/homebrew/bin/pinentry-touchid", "/usr/local/bin/pinentry-touchid"];
const EXTRA_PATH_DIRS = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"];
const KEYCHAIN_NAME = "Bitwarden Vault";
const PINENTRY_TIMEOUT_MS = 2 * 60 * 1000;
/** Exit code of `security` when no matching item is in the Keychain (errSecItemNotFound) */
const SECURITY_ITEM_NOT_FOUND_EXIT_CODE = 44;

export class PinentryCancelledError extends Error {
  constructor(message = "Touch ID unlock was cancelled") {
    super(message);
    this.name = "PinentryCancelledError";
  }
}

export class PinentryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PinentryError";
  }
}

export type PinentryIdentity = {
  email: string;
  serverUrl?: string | null;
};

/** Returns the pinentry-touchid binary to use, or `undefined` if it can't be found. */
export function getPinentryTouchIdPath(): string | undefined {
  const { pinentryTouchIdPath } = getPreferenceValues<Preferences>();
  const customPath = pinentryTouchIdPath?.trim();
  if (customPath) return existsSync(customPath) ? customPath : undefined;
  return DEFAULT_BINARY_PATHS.find((path) => existsSync(path));
}

/** Whether the user turned on the Touch ID unlock preference (macOS only). */
export function isPinentryTouchIdEnabled(): boolean {
  return platform === "macos" && !!getPreferenceValues<Preferences>().unlockWithPinentryTouchId;
}

/** Builds the stable Keychain entry details for a Bitwarden account. Exported for testing. */
export function getPinentryEntry({ email, serverUrl }: PinentryIdentity) {
  const normalizedEmail = email.trim().toLowerCase();
  const server = (serverUrl || "https://bitwarden.com").trim().toLowerCase();
  // pinentry-touchid only accepts key IDs of 8 or 16 characters, so derive a stable 16-char one per account/server.
  const keyId = createHash("sha256").update(`${server}\n${normalizedEmail}`).digest("hex").slice(0, 16).toUpperCase();

  return {
    keyId,
    keyInfo: `n/raycast-bitwarden-${keyId}`,
    // pinentry-touchid builds the label as `${name} <${email}> (${keyId})`
    keychainLabel: `${KEYCHAIN_NAME} <${normalizedEmail}> (${keyId})`,
    description: [
      `Enter the Bitwarden master password for "${KEYCHAIN_NAME} <${normalizedEmail}>"`,
      `ID ${keyId}, server ${server}`,
      "It will be stored in your Keychain and unlocked with Touch ID from now on.",
    ].join("\n"),
  };
}

/**
 * Asks pinentry-touchid for the master password. Shows a Touch ID prompt if the password is already in the
 * Keychain, or a pinentry-mac password dialog (which then saves it) if not.
 * @throws {PinentryCancelledError} if the user cancels or Touch ID fails.
 */
export async function getMasterPasswordFromPinentry(identity: PinentryIdentity): Promise<string> {
  const binaryPath = getPinentryTouchIdPath();
  if (!binaryPath) {
    throw new PinentryError("pinentry-touchid was not found. Install it or set its path in the extension settings.");
  }

  const entry = getPinentryEntry(identity);
  const client = new AssuanClient(binaryPath);
  try {
    await client.waitForGreeting();
    await client.send("OPTION allow-external-password-cache");
    await client.send(`SETTITLE ${escapeAssuan("Bitwarden Vault")}`);
    await client.send(`SETKEYINFO ${entry.keyInfo}`);
    await client.send(`SETDESC ${escapeAssuan(entry.description)}`);
    await client.send(`SETPROMPT ${escapeAssuan("Master Password")}`);
    const password = await client.send("GETPIN");
    // pinentry-touchid answers a failed/cancelled Touch ID with an empty OK
    if (!password) throw new PinentryCancelledError();
    return password;
  } finally {
    client.close();
  }
}

/**
 * Removes the stored master password from the Keychain, e.g. after it turned out to be wrong (changed password),
 * so the next unlock asks for it again.
 * @throws {PinentryError} if an item couldn't be deleted (e.g. Keychain access was denied).
 */
export async function forgetPinentryMasterPassword(identity: PinentryIdentity): Promise<void> {
  if (platform !== "macos") return;
  const { keychainLabel } = getPinentryEntry(identity);
  // Deletes every matching item; pinentry-mac may have created one too if "Save in Keychain" was ticked.
  for (let i = 0; i < 5; i++) {
    try {
      await promisify(execFile)("/usr/bin/security", ["delete-generic-password", "-l", keychainLabel]);
    } catch (error) {
      if ((error as { code?: unknown }).code === SECURITY_ITEM_NOT_FOUND_EXIT_CODE) return; // no more matching items
      throw new PinentryError(`Couldn't remove it from the Keychain, delete "${keychainLabel}" in Keychain Access`);
    }
  }
  throw new PinentryError(`Couldn't remove every copy from the Keychain, delete "${keychainLabel}" in Keychain Access`);
}

export function escapeAssuan(value: string): string {
  return value.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export function unescapeAssuan(value: string): string {
  return value.replace(/%([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

/** Minimal client for the Assuan protocol, enough to drive a pinentry program. */
class AssuanClient {
  private process;
  private lines: string[] = [];
  private waiting?: () => void;
  private exited = false;
  private stderr = "";

  constructor(binaryPath: string) {
    // Raycast runs extensions with a minimal PATH, but pinentry-touchid needs gpgconf/pinentry-mac for its fallback.
    const pathDirs = [dirname(binaryPath), ...EXTRA_PATH_DIRS, ...(process.env.PATH?.split(":") ?? [])];
    this.process = spawn(binaryPath, [], {
      env: { ...process.env, PATH: [...new Set(pathDirs)].join(":") },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.process.stderr.on("data", (chunk) => (this.stderr += chunk.toString()));
    this.process.on("error", (error) => {
      this.stderr += error.message;
      this.markExited();
    });
    this.process.on("exit", () => this.markExited());
    createInterface({ input: this.process.stdout }).on("line", (line) => {
      this.lines.push(line);
      this.notify();
    });
  }

  async waitForGreeting(): Promise<void> {
    await this.readResponse();
  }

  /** Sends a command and returns the decoded data lines (`D ...`) of its response. */
  send(command: string): Promise<string> {
    if (this.exited) return Promise.reject(new PinentryError(this.exitMessage()));
    this.process.stdin.write(`${command}\n`);
    return this.readResponse();
  }

  close() {
    if (this.exited) return;
    try {
      this.process.stdin.write("BYE\n");
      this.process.stdin.end();
    } catch {
      // ignore, the process is going away anyway
    }
    setTimeout(() => !this.exited && this.process.kill(), 1000);
  }

  private async readResponse(): Promise<string> {
    const deadline = Date.now() + PINENTRY_TIMEOUT_MS;
    let data = "";
    for (;;) {
      const line = await this.nextLine(deadline);
      if (line.startsWith("D ")) {
        data += unescapeAssuan(line.slice(2));
      } else if (line === "OK" || line.startsWith("OK ")) {
        return data;
      } else if (line.startsWith("ERR")) {
        if (/cancel/i.test(line)) throw new PinentryCancelledError();
        throw new PinentryError(`pinentry-touchid failed: ${line}`);
      }
      // ignore status (S), comments (#) and anything else
    }
  }

  private async nextLine(deadline: number): Promise<string> {
    while (this.lines.length === 0) {
      if (this.exited) throw new PinentryError(this.exitMessage());
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        this.process.kill();
        throw new PinentryCancelledError("Timed out waiting for pinentry-touchid");
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, remaining);
        this.waiting = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    return this.lines.shift() as string;
  }

  private notify() {
    const waiting = this.waiting;
    this.waiting = undefined;
    waiting?.();
  }

  private markExited() {
    this.exited = true;
    this.notify();
  }

  private exitMessage() {
    const details = this.stderr.trim();
    return `pinentry-touchid exited unexpectedly${details ? `: ${details}` : ""}`;
  }
}
