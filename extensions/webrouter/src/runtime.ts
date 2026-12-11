import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { environment, getPreferenceValues } from "@raycast/api";
import { REQUIREMENTS } from "./requirements";

const INSTALL_TIMEOUT_MS = 300_000;
const LOCK_POLL_MS = 500;
const PYPI = "https://pypi.org/simple";

// Options for every uv call: ignore uv config files, never download a Python interpreter,
// and take packages only from PyPI.
const UV_OPTIONS = ["--quiet", "--no-config", "--no-python-downloads", "--default-index", PYPI];

// Variables passed through to uv so it can download packages behind a proxy or a custom CA.
// Nothing else from Raycast's environment reaches WebRouter, so no API key is ever read or billed.
const PASS_THROUGH = [
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy",
  "SSL_CERT_FILE",
];

const NO_PYTHON =
  "WebRouter needs Python 3.11 or newer, and none was found. Install it with `brew install python` (see the README).";

export class WebRouterError extends Error {}

export function findUv(configured?: string, home = homedir()): string {
  const custom = configured?.trim();
  if (custom) {
    if (existsSync(custom)) return custom;
    throw new WebRouterError(`uv was not found at ${custom}. Check the path in the extension preferences.`);
  }
  const candidates = [
    join(home, ".local", "bin", "uv"),
    "/opt/homebrew/bin/uv",
    "/usr/local/bin/uv",
    join(home, ".cargo", "bin", "uv"),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (!found) {
    throw new WebRouterError(
      "uv is not installed. Install it with `brew install uv` (see the README) or set its path in the extension preferences.",
    );
  }
  return found;
}

export function keylessEnvironment(uv: string, source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: [dirname(uv), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"),
    HOME: homedir(),
    TMPDIR: tmpdir(),
    LANG: "en_US.UTF-8",
  };
  for (const name of PASS_THROUGH) {
    if (source[name]) env[name] = source[name];
  }
  return env;
}

export function errorMessage(stderr: string, fallback: string): string {
  for (const line of stderr.trim().split("\n").reverse()) {
    try {
      const parsed = JSON.parse(line) as { error?: { message?: string } };
      if (parsed.error?.message) return parsed.error.message;
    } catch {
      // Not the CLI's JSON error line.
    }
  }
  return stderr.trim().split("\n").pop() || fallback;
}

export function exec(file: string, args: string[], env: NodeJS.ProcessEnv, timeout: number, signal?: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    execFile(file, args, { env, timeout, maxBuffer: 32 * 1024 * 1024, signal }, (error, stdout, stderr) => {
      if (error) reject(new WebRouterError(errorMessage(stderr, error.message)));
      else resolve(stdout);
    });
  });
}

export interface Runtime {
  executable: string;
  env: NodeJS.ProcessEnv;
}

// Installs the WebRouter release pinned in src/requirements.ts into the extension's support folder.
// Every file is checked against its SHA-256 hash and must be a prebuilt wheel; a changed pinned list
// gets a fresh environment. A lock folder keeps two commands from installing into it at once.
export async function prepareRuntime(
  uv: string,
  requirements: string,
  supportPath: string,
  source: NodeJS.ProcessEnv = process.env,
): Promise<Runtime> {
  const env = keylessEnvironment(uv, source);
  const lockHash = createHash("sha256").update(requirements).digest("hex").slice(0, 16);
  const venv = join(supportPath, `webrouter-${lockHash}`);
  const executable = join(venv, "bin", "webrouter");
  const marker = join(venv, ".installed");
  const ready = () => existsSync(marker) && existsSync(executable);
  if (ready()) return { executable, env };

  mkdirSync(supportPath, { recursive: true });
  await withLock(`${venv}.lock`, async () => {
    if (ready()) return;
    await install(uv, env, venv, requirements);
    writeFileSync(marker, lockHash);
  });
  return { executable, env };
}

async function install(uv: string, env: NodeJS.ProcessEnv, venv: string, requirements: string) {
  rmSync(venv, { recursive: true, force: true });
  try {
    await exec(uv, ["venv", ...UV_OPTIONS, "--python", ">=3.11", venv], env, INSTALL_TIMEOUT_MS);
  } catch (error) {
    rmSync(venv, { recursive: true, force: true });
    const message = (error as Error).message;
    throw new WebRouterError(
      /no interpreter found|python downloads are set to .never./i.test(message)
        ? NO_PYTHON
        : `Could not set up Python: ${message}`,
    );
  }
  try {
    const lockFile = join(venv, "requirements.txt");
    writeFileSync(lockFile, requirements);
    const python = join(venv, "bin", "python");
    const args = ["pip", "install", ...UV_OPTIONS, "--python", python, "--require-hashes", "--no-deps"];
    await exec(uv, [...args, "--only-binary", ":all:", "-r", lockFile], env, INSTALL_TIMEOUT_MS);
  } catch (error) {
    rmSync(venv, { recursive: true, force: true });
    throw new WebRouterError(`Could not install WebRouter: ${(error as Error).message}`);
  }
}

// Runs task while holding a lock folder. A lock older than two install timeouts is left over
// from a crashed install and is removed.
export async function withLock(lock: string, task: () => Promise<void>) {
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 2 * INSTALL_TIMEOUT_MS) rmSync(lock, { recursive: true, force: true });
      else await new Promise((resolve) => setTimeout(resolve, LOCK_POLL_MS));
    }
  }
  try {
    await task();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

let pending: Promise<Runtime> | undefined;

export function runtime(): Promise<Runtime> {
  if (!pending) {
    const { uvPath } = getPreferenceValues<Preferences>();
    pending = Promise.resolve()
      .then(() => prepareRuntime(findUv(uvPath), REQUIREMENTS, environment.supportPath))
      .catch((error) => {
        pending = undefined;
        throw error;
      });
  }
  return pending;
}
