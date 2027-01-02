import { spawn } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";

export type RelicErrorKind =
  | "not_installed"
  | "not_logged_in"
  // Logged in, but the CLI has no password or keys to decrypt with.
  | "no_password"
  | "outdated"
  | "timeout"
  | "failed";

export class RelicError extends Error {
  override name = "RelicError";

  constructor(
    readonly kind: RelicErrorKind,
    message: string,
  ) {
    super(message);
  }
}

export interface CliResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface RunOptions {
  /** Written to stdin. Values travel only here, never in the arguments. */
  input?: string;
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 45_000;
const MAX_OUTPUT_BYTES = 10 * 1024 * 1024;
const SYSTEM_PATH = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"];

export function cliCandidates(home: string): string[] {
  return [
    "/opt/homebrew/bin/relic",
    "/usr/local/bin/relic",
    join(home, ".relic/bin/relic"),
    join(home, ".bun/bin/relic"),
    join(home, ".local/bin/relic"),
    join(home, ".npm-global/bin/relic"),
  ];
}

function isExecutableFile(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function resolveCliPath(
  configured: string | undefined,
  home: string = homedir(),
  isExecutable: (path: string) => boolean = isExecutableFile,
): string {
  const custom = configured?.trim().replace(/^~(?=\/)/, home);
  if (custom) {
    if (!isAbsolute(custom)) {
      throw new RelicError("not_installed", "The Relic CLI path in Settings must be absolute.");
    }
    if (!isExecutable(custom)) {
      throw new RelicError("not_installed", `There is no executable at ${custom}.`);
    }
    return custom;
  }

  const found = cliCandidates(home).find(isExecutable);
  if (!found) {
    throw new RelicError("not_installed", "Install the Relic CLI, or set its path in the extension settings.");
  }
  return found;
}

/**
 * Built from scratch, so a RELIC_API_KEY or RELIC_SERVICE_TOKEN in Raycast's own
 * environment never replaces the signed-in user.
 */
export function cliEnvironment(cliPath: string): Record<string, string> {
  const { username, homedir: home } = userInfo();
  return {
    HOME: home,
    USER: username,
    LOGNAME: username,
    // npm and Bun installs are scripts whose interpreter sits next to them.
    PATH: [...new Set([dirname(cliPath), join(home, ".bun/bin"), ...SYSTEM_PATH])].join(delimiter),
    LANG: "en_US.UTF-8",
    TERM: "dumb",
    NO_COLOR: "1",
    FORCE_COLOR: "0",
    ...(process.env.TMPDIR ? { TMPDIR: process.env.TMPDIR } : {}),
  };
}

export function runCli(cliPath: string, args: string[], options: RunOptions = {}): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(cliPath, args, {
      cwd: homedir(),
      env: cliEnvironment(cliPath),
      stdio: "pipe",
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let size = 0;

    const stop = (error: RelicError) => {
      clearTimeout(timer);
      child.kill("SIGKILL");
      reject(error);
    };
    const timer = setTimeout(
      () => stop(new RelicError("timeout", "Relic took too long to answer. Try again.")),
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    const collect = (chunks: Buffer[]) => (chunk: Buffer) => {
      size += chunk.byteLength;
      if (size > MAX_OUTPUT_BYTES) {
        stop(new RelicError("failed", "Relic returned more data than expected."));
        return;
      }
      chunks.push(chunk);
    };

    child.stdout.on("data", collect(stdout));
    child.stderr.on("data", collect(stderr));
    child.on("error", () => stop(new RelicError("not_installed", `The Relic CLI at ${cliPath} could not start.`)));
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        exitCode: code ?? 1,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      });
    });
    // The CLI can exit before it reads stdin. Its exit code carries the reason.
    child.stdin.on("error", () => {});
    child.stdin.end(options.input ?? "");
  });
}

const KINDS_BY_CODE: Record<string, RelicErrorKind> = {
  not_logged_in: "not_logged_in",
  password_required: "no_password",
  password_incorrect: "no_password",
  no_keys: "no_password",
};

const MESSAGES_BY_CODE: Record<string, string> = {
  network: "Relic could not reach the server. Check your connection.",
  rate_limited: "Too many requests. Wait a moment, then try again.",
  plan_required: "Your Relic plan does not include this.",
  limit_reached: "You reached a limit of your Relic account.",
  permission_denied: "Your role does not allow this.",
  grant_required: "This environment is protected. Request access in Relic first.",
  project_not_found: "This project no longer exists.",
  project_inaccessible: "This project is archived or not shared with you.",
  environment_not_found: "This environment no longer exists.",
  folder_not_found: "This folder no longer exists.",
  secret_not_found: "This secret no longer exists.",
  secret_exists: "This secret already exists.",
  item_not_found: "This vault item no longer exists.",
  item_changed: "This vault item changed. Refresh, then try again.",
  invalid_option: "Relic did not accept this input.",
};

const MESSAGES_BY_KIND: Partial<Record<RelicErrorKind, string>> = {
  not_logged_in: "You are not logged in to Relic.",
  no_password: "Relic needs your password.",
  outdated: "This extension needs a newer Relic CLI.",
};

function classify(message: string, code: string): RelicErrorKind {
  const known = KINDS_BY_CODE[code];
  if (known) return known;
  if (/not logged in|session expired/i.test(message)) return "not_logged_in";
  if (/no password set|no encryption keys|password may be incorrect/i.test(message)) {
    return "no_password";
  }
  if (/unknown (option|command)|too many arguments/i.test(message)) return "outdated";
  return "failed";
}

/**
 * Raycast's "Report Error" puts an error and its stack in the link of a public issue. The CLI's
 * text could hold a value in a form that no filter knows, so it only helps to pick one of the
 * messages above and never becomes part of the error.
 */
function toError(message: string, code = ""): RelicError {
  const kind = classify(message, code);
  return new RelicError(
    kind,
    MESSAGES_BY_KIND[kind] ?? MESSAGES_BY_CODE[code] ?? "Relic could not finish the command.",
  );
}

export function assertSuccess(result: CliResult): void {
  if (result.exitCode !== 0) throw toError(result.stderr);
}

export function parseJson<T>(result: CliResult): T {
  let data: unknown;
  try {
    // The first run of a new CLI install prints a welcome text above the JSON.
    data = JSON.parse(result.stdout.slice(Math.max(0, result.stdout.search(/^[[{]/m))));
  } catch {
    assertSuccess(result);
    throw new RelicError("failed", "Relic returned an unexpected response.");
  }
  if (typeof data === "object" && data !== null && "error" in data) {
    const { code, message } = data.error as { code?: string; message?: string };
    throw toError(message ?? "", code);
  }
  assertSuccess(result);
  return data as T;
}
