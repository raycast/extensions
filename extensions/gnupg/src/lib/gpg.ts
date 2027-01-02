import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type GpgConfig = {
  /** User preference: explicit path to the gpg executable. */
  binaryPath?: string;
  /** User preference: custom GNUPGHOME. */
  home?: string;
};

export type RunOptions = {
  input?: string | Buffer;
  /** Passed to pinentry in loopback mode through an extra file descriptor. */
  passphrase?: string;
  timeoutMs?: number;
};

const MAC_CANDIDATES = [
  "/opt/homebrew/bin/gpg",
  "/usr/local/bin/gpg",
  "/usr/local/MacGPG2/bin/gpg",
  "/opt/local/bin/gpg",
  "/usr/bin/gpg",
];

const WINDOWS_CANDIDATES = ["C:\\Program Files (x86)\\GnuPG\\bin\\gpg.exe", "C:\\Program Files\\GnuPG\\bin\\gpg.exe"];

function expand(path: string): string {
  return path.startsWith("~") ? join(homedir(), path.slice(1)) : path;
}

let cachedBinary: string | undefined;

/**
 * Raycast does not inherit the login shell PATH, so `gpg` from Homebrew is not
 * necessarily resolvable. Look in the usual install locations before falling
 * back to PATH.
 */
export function resolveGpgBinary(preference?: string): string {
  if (preference?.trim()) {
    const explicit = expand(preference.trim());
    if (existsSync(explicit)) return explicit;
    throw new GpgError(`GnuPG not found at ${explicit}`, `The configured binary does not exist: ${explicit}`, 127);
  }

  if (cachedBinary) return cachedBinary;

  const candidates = process.platform === "win32" ? WINDOWS_CANDIDATES : MAC_CANDIDATES;
  const found = candidates.find((candidate) => existsSync(candidate));
  cachedBinary = found ?? "gpg";
  return cachedBinary;
}

export function gpgEnvironment(config: GpgConfig, binary: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    // Force English diagnostics so error mapping works on localized systems.
    LC_ALL: "C",
    LANG: "C",
  };

  if (config.home?.trim()) {
    env.GNUPGHOME = expand(config.home.trim());
  }

  if (process.platform === "darwin") {
    // GPG_TTY is needed by pinentry-curses; harmless in loopback mode.
    env.GPG_TTY = process.env.GPG_TTY ?? "";
  }

  const binaryDir = binary.includes("/") ? binary.slice(0, binary.lastIndexOf("/")) : undefined;
  if (binaryDir) {
    env.PATH = `${binaryDir}:${env.PATH ?? "/usr/bin:/bin"}`;
  }

  return env;
}

export class GpgError extends Error {
  readonly stderr: string;
  readonly code: number | null;

  constructor(message: string, stderr: string, code: number | null) {
    super(message);
    this.name = "GpgError";
    this.stderr = stderr;
    this.code = code;
  }

  get isUntrustedKey(): boolean {
    return /no assurance this key belongs|there is no assurance/i.test(this.stderr);
  }

  get isMissingSecretKey(): boolean {
    return /no secret key|secret key not available/i.test(this.stderr);
  }

  get isBadPassphrase(): boolean {
    return /bad passphrase|inv[áa]lid passphrase/i.test(this.stderr);
  }
}

/** Turns gpg's stderr into a sentence a human can act on. */
export function explainFailure(stderr: string): string {
  const rules: Array<[RegExp, string]> = [
    [/no assurance this key belongs/i, "This key is not certified with a trusted signature."],
    [/no secret key/i, "No secret key available. Import the private key or unlock your smartcard."],
    [/bad passphrase/i, "Wrong passphrase."],
    [/no passphrase given/i, "A passphrase is required."],
    [/inappropriate ioctl for device/i, "GnuPG tried to open a terminal prompt. Add your passphrase."],
    [/no pinentry/i, "No pinentry program available. Add your passphrase."],
    [/no public key/i, "Public key not found for this recipient."],
    [/decryption failed/i, "Decryption failed. Check the message and your secret key."],
    [/unsupported algorithm|invalid packet/i, "The input is not a valid OpenPGP message."],
    [/file exists/i, "The output file already exists."],
    [/no such file or directory/i, "A file could not be found."],
    [/permission denied/i, "Permission denied while reading or writing a file."],
  ];

  for (const [pattern, message] of rules) {
    if (pattern.test(stderr)) return message;
  }

  const line = stderr
    .split("\n")
    .map((entry) => entry.trim())
    .filter((entry) => entry.startsWith("gpg:"))
    .pop();

  return (line ?? stderr.trim().split("\n").pop() ?? "GnuPG failed.").replace(/^gpg:\s*/, "");
}

/**
 * Runs gpg with no TTY. Passphrases go through file descriptor 3 so they never
 * hit disk or the process argument list.
 */
export function runGpg(
  config: GpgConfig,
  args: string[],
  { input, passphrase, timeoutMs = 30_000 }: RunOptions = {},
): Promise<string> {
  const binary = resolveGpgBinary(config.binaryPath);
  const finalArgs = ["--batch", "--no-tty", "--yes"];

  if (passphrase !== undefined) {
    finalArgs.push("--pinentry-mode", "loopback", "--passphrase-fd", "3");
  }

  finalArgs.push(...args);

  return new Promise((resolve, reject) => {
    const child = spawn(binary, finalArgs, {
      env: gpgEnvironment(config, binary),
      stdio: ["pipe", "pipe", "pipe", "pipe"],
    });

    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      reject(new GpgError("GnuPG stopped responding.", "timeout", null));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));

    child.on("error", (error: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const message =
        error.code === "ENOENT"
          ? "GnuPG is not installed. Install it with `brew install gnupg` and try again."
          : error.message;
      reject(new GpgError(message, error.message, null));
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const err = Buffer.concat(stderr).toString("utf8");
      if (code === 0) {
        resolve(Buffer.concat(stdout).toString("utf8"));
      } else {
        reject(new GpgError(explainFailure(err), err, code));
      }
    });

    const passphraseStream = child.stdio[3] as NodeJS.WritableStream | null;
    if (passphrase !== undefined && passphraseStream) {
      passphraseStream.end(`${passphrase}\n`);
    }

    child.stdin.on("error", () => {
      /* gpg may close stdin early; the exit code remains authoritative. */
    });
    child.stdin.end(input ?? "");
  });
}

export function armorBlock(text: string): string {
  const longestRun = Math.max(3, ...Array.from(text.matchAll(/`+/g), (match) => match[0].length + 1));
  const fence = "`".repeat(longestRun);
  return `${fence}text\n${text}\n${fence}`;
}

export function formatFingerprint(fingerprint: string): string {
  return (fingerprint.match(/.{1,4}/g) ?? []).join(" ");
}

export function shortKeyId(fingerprint: string): string {
  return fingerprint.slice(-16);
}
