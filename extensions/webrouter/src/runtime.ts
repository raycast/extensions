import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { environment, getPreferenceValues } from "@raycast/api";
import { REQUIREMENTS } from "./requirements";

const INSTALL_TIMEOUT_MS = 300_000;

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
  "UV_INDEX_URL",
  "UV_DEFAULT_INDEX",
];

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
    PATH: [dirname(uv), "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(":"),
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
// Every file is checked against its SHA-256 hash; a changed pinned list gets a fresh environment.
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
  if (existsSync(marker) && existsSync(executable)) return { executable, env };

  rmSync(venv, { recursive: true, force: true });
  try {
    await exec(uv, ["venv", "--quiet", "--python", ">=3.11", venv], env, INSTALL_TIMEOUT_MS);
    const python = join(venv, "bin", "python");
    const lockFile = join(venv, "requirements.txt");
    writeFileSync(lockFile, requirements);
    const install = ["pip", "install", "--quiet", "--python", python, "--require-hashes", "--no-deps", "-r", lockFile];
    await exec(uv, install, env, INSTALL_TIMEOUT_MS);
  } catch (error) {
    rmSync(venv, { recursive: true, force: true });
    throw new WebRouterError(`Could not install WebRouter: ${(error as Error).message}`);
  }
  writeFileSync(marker, lockHash);
  return { executable, env };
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
