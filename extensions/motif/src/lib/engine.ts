import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Finds the motif engine. Raycast does not inherit your shell's PATH, so this
 * looks in the places motif can be, cheapest first. No Raycast imports, so
 * the tests can run it.
 */

/** How to start motif: run `file` with `args` before motif's own arguments. */
export interface Engine {
  file: string;
  args: string[];
}

/** Thrown when there is no motif to run. Views show setup help for it. */
export class EngineNotFoundError extends Error {
  override name = "EngineNotFoundError";

  constructor(
    message: string,
    /** The Motif Command preference is wrong, so the fix is there and not in the install guide. */
    readonly misconfigured = false,
  ) {
    super(message);
  }
}

export interface EngineSearch {
  /** The Motif Command preference. When set, it is the only place looked at. */
  configured?: string;
  /** motif's data directory, where the engine records itself in `engine.json`. */
  home: string;
  /** Remembers the shell's answer, which takes a second or more to get. */
  memory: {
    get(): Promise<string | undefined>;
    set(command: string): Promise<void>;
  };
  /** Asks the machine where the `motif` command is. */
  locate?: () => Promise<string | null>;
}

export const DEFAULT_HOME = path.join(os.homedir(), "Library", "Application Support", "motif");

export const expandHome = (file: string) => (file.startsWith("~/") ? path.join(os.homedir(), file.slice(2)) : file);

export async function findEngine({ configured, home, memory, locate = locateCommand }: EngineSearch): Promise<Engine> {
  if (configured) {
    // A wrong preference is reported, not skipped: silently running another motif would hide the mistake.
    const command = expandHome(configured);
    if (!isExecutable(command) && !isNodeScript(command)) {
      throw new EngineNotFoundError(`Motif Command in the extension's preferences is not a command: ${command}`, true);
    }
    return engineFor(command);
  }

  const recorded = recordedEngine(home);
  if (recorded) return recorded;

  const remembered = await memory.get();
  if (remembered && isExecutable(remembered)) return engineFor(remembered);

  const located = await locate();
  if (!located) throw new EngineNotFoundError("Cannot find the motif command.");
  await memory.set(located);
  return engineFor(located);
}

/** The engine that last ran `motif init` or `motif gallery` with this data directory. */
function recordedEngine(home: string): Engine | null {
  try {
    const { node, bin } = JSON.parse(fs.readFileSync(path.join(home, "engine.json"), "utf8"));
    if (typeof bin !== "string" || !isFile(bin)) return null;
    // Node may have been upgraded or removed since. Raycast's own can run motif too.
    return { file: typeof node === "string" && isExecutable(node) ? node : process.execPath, args: [bin] };
  } catch {
    return null;
  }
}

/**
 * npm installs motif as a script that starts with `#!/usr/bin/env node`, and
 * `env` would look for node on Raycast's PATH. Run scripts with Raycast's Node.
 */
function engineFor(command: string): Engine {
  const file = fs.realpathSync(command);
  return isNodeScript(file) ? { file: process.execPath, args: [file] } : { file, args: [] };
}

function isNodeScript(file: string): boolean {
  if (!isFile(file)) return false;
  if (/\.[cm]?js$/.test(file)) return true;
  const firstLine = readStart(file, 128).split("\n")[0];
  return firstLine.startsWith("#!") && firstLine.includes("node");
}

function readStart(file: string, bytes: number): string {
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(bytes);
    return buffer.toString("utf8", 0, fs.readSync(fd, buffer, 0, bytes, 0));
  } finally {
    fs.closeSync(fd);
  }
}

function isFile(file: string): boolean {
  return fs.statSync(file, { throwIfNoEntry: false })?.isFile() ?? false;
}

function isExecutable(file: string): boolean {
  try {
    fs.accessSync(file, fs.constants.X_OK);
    return isFile(file);
  } catch {
    return false;
  }
}

/** Global bin folders to try when the shell does not know motif. */
const BIN_FOLDERS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  "~/.local/bin",
  "~/.npm-global/bin",
  "~/.volta/bin",
  "~/.bun/bin",
  "~/.local/share/pnpm",
];

/** Version managers such as nvm can keep npm's global bin off PATH, so npm is asked as well. */
const LOOKUP_SCRIPT =
  'command -v motif 2>/dev/null || { p="$(npm prefix -g 2>/dev/null)" && [ -x "$p/bin/motif" ] && echo "$p/bin/motif"; }';

async function locateCommand(): Promise<string | null> {
  const candidates = BIN_FOLDERS.map((folder) => path.join(expandHome(folder), "motif"));
  return (await askShell()) ?? candidates.find(isExecutable) ?? null;
}

function askShell(): Promise<string | null> {
  const shell = path.isAbsolute(process.env.SHELL ?? "") ? process.env.SHELL! : "/bin/zsh";
  return new Promise((resolve) => {
    execFile(
      shell,
      ["-ilc", LOOKUP_SCRIPT],
      { timeout: 8000, killSignal: "SIGKILL", encoding: "utf8" },
      (error, stdout) => {
        // An interactive shell may print a greeting first, so take the last line that is a command.
        const lines = error ? [] : stdout.split("\n").map((line) => line.trim());
        resolve(lines.findLast((line) => path.isAbsolute(line) && isExecutable(line)) ?? null);
      },
    );
  });
}
