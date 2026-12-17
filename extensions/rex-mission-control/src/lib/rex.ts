import { environment, getPreferenceValues } from "@raycast/api";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

// The Rex app, under the names its releases have used
const APPS = ["/Applications", join(homedir(), "Applications")].flatMap((dir) =>
  ["Rex.app", "Rex Beta.app"].map((app) => join(dir, app)),
);

// The CLI: the server Rex installs (also on the PATH of Rex terminals as REX_BIN_DIR), the copy
// inside the app, or one installed by hand
const CANDIDATES = [
  join(
    homedir(),
    "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex",
  ),
  ...APPS.map((app) => join(app, "Contents/Helpers/Rex Server.rex/Contents/MacOS/rex")),
  "/opt/homebrew/bin/rex",
  "/usr/local/bin/rex",
  join(homedir(), ".local/bin/rex"),
];

/** Launches Rex, or brings it to the front */
export async function openRexApp() {
  const app = APPS.find((path) => existsSync(path));
  try {
    await promisify(execFile)("/usr/bin/open", app ? [app] : ["-b", "com.superlogical.rex"]);
  } catch {
    throw new Error("Couldn't find the Rex app. Is Rex installed?");
  }
}

function rexPath() {
  const { cliPath } = getPreferenceValues<Preferences>();
  if (cliPath && !existsSync(cliPath))
    throw new Error(`The Rex CLI Path preference points to ${cliPath}, which doesn't exist.`);
  const found = [cliPath, ...CANDIDATES].find((path) => path && existsSync(path));
  if (!found)
    throw new Error(
      "Couldn't find the rex command. Is Rex installed? You can set its location in the Rex CLI Path preference.",
    );
  return found;
}

// Never start a Rex server in the background when Rex isn't running
const flags = (host: string) => ["--autostart=false", ...(host ? ["-S", host] : [])];

// rex exits with 4 when it can't reach the server
function failure(host: string, code: unknown, stderr: string, fallback: string) {
  if (code === 4) return host ? `Couldn't reach ${host}.` : "Rex isn't running. Open Rex and try again.";
  const message = [...stderr.matchAll(/^Error: (.+)$/gm)].pop()?.[1] ?? fallback;
  // The server's own words, without the wrapping the CLI adds
  return message.replace(/^stream response "[^"]*" failed: /, "").replace(/ \(status=\d+ code=\w+\)$/, "");
}

/** Runs rex against this Mac's server, or the host's when one is given, and stops it after the timeout */
export async function rex(host: string, args: string[], timeout = 20000) {
  try {
    const { stdout } = await promisify(execFile)(rexPath(), [...flags(host), ...args], { timeout });
    return stdout;
  } catch (error) {
    const { code, killed, stderr, message } = error as {
      code?: unknown;
      killed?: boolean;
      stderr?: string;
      message: string;
    };
    throw new Error(killed ? `${host || "Rex"} didn't answer.` : failure(host, code, stderr ?? "", message));
  }
}

export async function script<T>(host: string, name: string, args: object) {
  const path = join(environment.assetsPath, name);
  return JSON.parse(await rex(host, ["do", path, "--json", "--args", JSON.stringify(args)])) as T;
}

/** Calls a method of the server API on a session */
export async function call(host: string, session: string, method: string, args: object = {}) {
  await rex(host, ["api", "call", "-s", session, method, JSON.stringify(args)]);
}

/**
 * Runs a script that keeps printing lines, until the returned function is called.
 * onExit gets the reason when the script ends by itself: Rex quit, or the host went away.
 */
export function follow(host: string, name: string, onLine: (line: string) => void, onExit: (reason: string) => void) {
  let stderr = "";
  let stopped = false;
  const exit = (fallback: string, code?: number | null) => {
    if (!stopped) onExit(failure(host, code, stderr, fallback));
    stopped = true;
  };
  try {
    const child = spawn(rexPath(), [...flags(host), "do", join(environment.assetsPath, name), "--all"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    createInterface({ input: child.stdout }).on("line", (line) => stopped || onLine(line));
    child.stderr.on("data", (chunk) => (stderr = (stderr + chunk).slice(-4000)));
    child.on("error", (error) => exit(error.message));
    child.on("close", (code) => exit("Lost the connection to Rex.", code));
    return () => {
      stopped = true;
      child.kill();
    };
  } catch (error) {
    exit((error as Error).message);
    return () => undefined;
  }
}

/** This Mac's Rex app as its own server knows it, if it is running. It has the same label on every host. */
export async function thisMacsApp() {
  const { clients } = JSON.parse(await rex("", ["client", "ls", "--json"])) as {
    clients?: { info?: { kind?: string; label?: string }; principal?: { transport?: string } }[];
  };
  return clients?.find((c) => c.info?.kind === "app" && c.principal?.transport === "unix")?.info;
}
