import { environment, getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Starting mitmproxy also rewrites the system proxy on the active network
 * service, which can take a few seconds on a machine with many services.
 */
const PROMPT_TIMEOUT_MILLISECONDS = 120_000;

interface CommandError extends Error {
  stderr?: string;
}

function resolveScript(): string {
  const { mitmPath } = getPreferenceValues<Preferences>();
  const candidates = [
    mitmPath,
    join(environment.assetsPath, "mitm"),
    `${homedir()}/scripts/mitm`,
    "/opt/homebrew/bin/mitm",
    "/usr/local/bin/mitm",
  ].filter((candidate): candidate is string =>
    Boolean(candidate && candidate.trim()),
  );

  const script = candidates.find((candidate) => existsSync(candidate));
  if (!script) {
    throw new Error(
      "mitm script not found. Reinstall the extension, or set a custom path in the extension preferences.",
    );
  }
  return script;
}

// The script explains every failure on stderr, so that is what the user needs to
// see: execFile's own message is just "Command failed".
function describeError(error: unknown): string {
  if (error instanceof Error) {
    const stderr = (error as CommandError).stderr?.trim();
    return stderr || error.message;
  }
  return String(error);
}

export async function runMitm(
  arguments_: string[],
  timeoutMilliseconds = 30_000,
): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      "/bin/zsh",
      [resolveScript(), ...arguments_],
      {
        timeout: timeoutMilliseconds,
        // Starting the proxy must not take over the browser: the commands that
        // need the UI offer it as an explicit action instead.
        env: { ...process.env, MITM_NO_OPEN: "1" },
      },
    );
    return stdout.trim();
  } catch (error) {
    throw new Error(describeError(error));
  }
}

async function runMitmJson<Result>(arguments_: string[]): Promise<Result> {
  const output = await runMitm([...arguments_, "--json"]);
  return JSON.parse(output) as Result;
}

export interface ProxyStatus {
  running: boolean;
  pid: number | null;
  ui: string;
  password: string | null;
  service: string | null;
  interface: string | null;
  /** The process holding the proxy port while mitmproxy is not running. */
  listener: string | null;
  /** The proxy port the script is configured to listen on. */
  port: number;
  proxy: boolean;
  https: boolean;
  bypass: string[];
  /** mitmweb has written its root CA; macOS trust is set by the user. */
  ca: boolean;
}

export interface Flow {
  id: string;
  method: string;
  scheme: string;
  host: string;
  port: number;
  path: string;
  status: number;
  size: number;
  started: number;
  duration: number;
}

export function getStatus(): Promise<ProxyStatus> {
  return runMitmJson<ProxyStatus>(["status"]);
}

export function getFlows(count = 200): Promise<Flow[]> {
  return runMitmJson<Flow[]>(["flows", String(count)]);
}

/**
 * Trusting the root CA is a Keychain write, which Raycast extensions may not
 * perform, so the extension only opens the generated bundle: Keychain Access
 * asks the user to add it and mark it as trusted.
 */
export function installRootCertificate(): Promise<string> {
  return runMitm(["install-ca"]);
}

/**
 * Starts or stops the proxy and the system proxy that points at it.
 */
export async function toggleProxy(): Promise<void> {
  await runMitm(["toggle"], PROMPT_TIMEOUT_MILLISECONDS);
}

export function flowUrl(flow: Flow): string {
  const defaultPort = flow.scheme === "https" ? 443 : 80;
  const port = flow.port && flow.port !== defaultPort ? `:${flow.port}` : "";
  return `${flow.scheme}://${flow.host}${port}${flow.path}`;
}
