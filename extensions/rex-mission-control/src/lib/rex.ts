import { environment, getPreferenceValues } from "@raycast/api";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

// The Rex app, under the names its releases have used
export const APPS = ["/Applications", join(homedir(), "Applications")].flatMap((dir) =>
  ["Rex.app", "Rex Beta.app"].map((app) => join(dir, app)),
);

// The CLI: the server Rex installs (also on the PATH of Rex terminals as REX_BIN_DIR), the copy
// inside the app, or one installed by hand
export const CANDIDATES = [
  join(
    homedir(),
    "Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex",
  ),
  ...APPS.map((app) => join(app, "Contents/Helpers/Rex Server.rex/Contents/MacOS/rex")),
  "/opt/homebrew/bin/rex",
  "/usr/local/bin/rex",
  join(homedir(), ".local/bin/rex"),
];

export const REX_BUNDLE_ID = "com.superlogical.rex";

/** Launches Rex, or brings it to the front */
export async function openRexApp() {
  const app = APPS.find((path) => existsSync(path));
  try {
    await promisify(execFile)("/usr/bin/open", app ? [app] : ["-b", REX_BUNDLE_ID]);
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

/**
 * Runs rex against this Mac's server, or the host's when one is given, and stops it after the timeout.
 * maxBuffer is for output larger than Node's 1 MiB default.
 */
export async function rex(host: string, args: string[], timeout = 20000, maxBuffer?: number) {
  try {
    const { stdout } = await promisify(execFile)(rexPath(), [...flags(host), ...args], { timeout, maxBuffer });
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

export async function script<T>(host: string, name: string, args: object, maxBuffer?: number) {
  const path = join(environment.assetsPath, name);
  return JSON.parse(await rex(host, ["do", path, "--json", "--args", JSON.stringify(args)], undefined, maxBuffer)) as T;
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
  return (await thisMacsAppClient())?.info;
}

async function thisMacsAppClient() {
  const { clients } = JSON.parse(await rex("", ["client", "ls", "--json"])) as {
    clients?: { client_id: string; info?: { kind?: string; label?: string }; principal?: { transport?: string } }[];
  };
  return clients?.find((c) => c.info?.kind === "app" && c.principal?.transport === "unix");
}

/** Runs one of the actions this Mac's Rex app offers, such as a setting */
export async function appAction(action: string, args: Record<string, string>) {
  const app = await thisMacsAppClient();
  if (!app) throw new Error("Rex isn't open on this Mac. Open Rex and try again.");
  try {
    await rex("", [
      "-C",
      app.client_id,
      "do",
      action,
      ...Object.entries(args).map(([key, value]) => `${key}=${value}`),
    ]);
  } catch (error) {
    // The server answered a moment ago, so it is the app that didn't
    if (error instanceof Error && error.message.startsWith("Rex isn't running"))
      throw new Error("Rex didn't answer. Check that Remote Control is on in Rex › Settings › General.");
    throw error;
  }
}

// How much of the end of a pane's output to read: enough for the lines shown, without fetching
// the whole scrollback, which can be 64 MiB
const TAIL_BYTES = 32 * 1024;
// blob_read's own limit, counted after JSON escaping, so the whole tail always fits in one read
const READ_LIMIT = 983040;

// The pane's name, to say which one the output is from when the tab has several. Without it the
// output still shows, so a failure here leaves it out.
async function paneLabel(host: string, session: string, block: string) {
  try {
    const list = await rex(host, ["block", "ls", "-s", session, "--json"]);
    const { blocks } = JSON.parse(list) as { blocks?: { block_id: string; label?: string }[] };
    return blocks?.find((b) => b.block_id === block)?.label;
  } catch {
    return undefined;
  }
}

/** The last lines a pane shows, without the wrapping the terminal adds */
export async function capture(host: string, session: string, block: string, lines: number) {
  const [output, label] = await Promise.all([tail(host, session, block), paneLabel(host, session, block)]);
  return { text: output.trimEnd().split("\n").slice(-lines).join("\n"), label };
}

// The end of a pane's output. format renders it on the server and returns only its first byte and
// the whole size; blob_read then returns that result from TAIL_BYTES before its end.
async function tail(host: string, session: string, block: string) {
  const terminal = (action: string, args: string[]) =>
    rex(host, ["do", `com.superlogical.terminal.${action}`, "-s", session, "-b", block, ...args, "--json"]);
  const { id, total, content } = JSON.parse(
    await terminal("format", ["format=text", "trim=true", "unwrap=true", "max_bytes=1"]),
  ) as { id: number; total: number; content: string };
  if (total <= content.length) return content;
  const offset = Math.max(0, total - TAIL_BYTES);
  const { data } = JSON.parse(
    await terminal("blob_read", [`id=${id}`, `offset=${offset}`, `max_bytes=${READ_LIMIT}`]),
  ) as { data: string };
  // Reading from the middle starts partway through a line, so that line is left out, unless the
  // whole tail is one line. Lines longer than the tail leave fewer than the lines asked for.
  return offset > 0 ? data.slice(data.indexOf("\n") + 1) : data;
}

/** Presses a key in a pane, such as enter, escape or ctrl+c */
export async function pressKey(host: string, session: string, block: string, key: string) {
  await rex(host, ["send-key", "-s", session, "-b", block, key]);
}

/** Types text into a pane, and presses Return after it when submit is set */
export async function send(host: string, session: string, block: string, text: string, submit: boolean) {
  // After --, text that starts with a dash isn't read as a flag
  await rex(host, ["send", "-s", session, "-b", block, "--", text]);
  if (submit) await pressKey(host, session, block, "enter");
}

/** The labels of the hosts in `rex hosts` */
export async function hostLabels() {
  const { hosts } = JSON.parse(await rex("", ["hosts", "list", "--json"])) as {
    hosts?: { host?: { label?: string } }[];
  };
  return (hosts ?? []).flatMap((h) => h.host?.label ?? []);
}

/** Adds a host to `rex hosts`, which saves it in the Rex home */
export async function addHost(label: string, endpoints: string[]) {
  await rex("", ["hosts", "add", label, ...endpoints]);
}

/** Whether Rex answers at the host now: reachable, or why not */
export async function checkHost(label: string) {
  const { hosts } = JSON.parse(await rex("", ["hosts", "check", label, "--json"])) as {
    hosts?: { label?: string; status?: string; detail?: string }[];
  };
  return hosts?.find((h) => h.label?.toLowerCase() === label.toLowerCase());
}

/** Every host's reachability from here, as `rex hosts check` reports it */
export async function checkHosts() {
  const { hosts } = JSON.parse(await rex("", ["hosts", "check", "--json"])) as {
    hosts?: { label?: string; status?: string; endpoint?: string; detail?: string }[];
  };
  return hosts ?? [];
}
