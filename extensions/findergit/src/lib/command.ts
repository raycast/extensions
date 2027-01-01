import { execFile, spawn } from "child_process";
import { join } from "path";
import { promisify } from "util";
import { parseRepositories, Repositories } from "./documents";
import { failureOf, FinderGitFailure, MIN_VERSION, Purpose } from "./failure";

export const BUNDLE_ID = "com.gfazioli.FinderGit";

export type App = { path: string; version: string };

/** What the bundle at `path` says it is, or null when it is no FinderGit. */
export async function readApp(path: string): Promise<App | null> {
  try {
    const { stdout } = await promisify(execFile)(
      "/usr/libexec/PlistBuddy",
      [
        "-c",
        "Print :CFBundleIdentifier",
        "-c",
        "Print :CFBundleShortVersionString",
        join(path, "Contents", "Info.plist"),
      ],
      { timeout: 5000 },
    );
    const [identifier, version = ""] = stdout.split("\n").map((line) => line.trim());
    return identifier === BUNDLE_ID ? { path, version } : null;
  } catch {
    return null;
  }
}

/** Whether that FinderGit has the command. A version that cannot be read has not. */
export function hasCommand({ version }: App): boolean {
  const [major, minor] = version.split(".").map((part) => parseInt(part, 10));
  const [minMajor, minMinor] = MIN_VERSION.split(".").map(Number);
  return major > minMajor || (major === minMajor && minor >= minMinor);
}

/** The list is a file the app keeps, read in some hundredths of a second. */
const READING = 10_000;
/** The command gives up on macOS after 30 seconds by itself, and says so better than a stop from here would. */
const OPENING = 40_000;
const MOST = 32 * 1024 * 1024;

/**
 * Runs the `findergit` command: the app's own binary, called by that name. The person does not have
 * to install the command for it.
 *
 * `spawn` and not `execFile`, which drops `argv0` without a word: called by its own name, the binary
 * is the app, and a second copy of FinderGit would open. For the same reason a FinderGit older than
 * the command is never run.
 */
export function runCommand(app: App, args: string[], purpose: Purpose, timeout?: number): Promise<string> {
  if (!hasCommand(app)) return Promise.reject(new FinderGitFailure("outdated", app.version));
  return new Promise((resolve, reject) => {
    // an argument array and no shell: nothing in it is ever interpreted
    const child = spawn(join(app.path, "Contents", "MacOS", "FinderGit"), args, {
      argv0: "findergit",
      // FinderGit 0.84 to 0.86.1 was built to measure its tests' coverage, and leaves a file of 2 MB
      // in the current folder each time it ends
      env: { ...process.env, LLVM_PROFILE_FILE: "/dev/null" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const printed: Buffer[] = [];
    let size = 0;
    let said = "";
    const stop = (failure: FinderGitFailure) => {
      clearTimeout(timer);
      reject(failure);
      child.kill("SIGKILL");
    };
    const timer = setTimeout(
      () => stop(new FinderGitFailure("noAnswer")),
      timeout ?? (purpose === "read" ? READING : OPENING),
    );
    child.stdout.on("data", (piece: Buffer) => {
      size += piece.length;
      if (size > MOST) stop(new FinderGitFailure("unreadable", "Its answer is too long."));
      else printed.push(piece);
    });
    child.stderr.setEncoding("utf8").on("data", (piece: string) => {
      if (said.length < 4000) said += piece;
    });
    child.on("error", (error) => stop(new FinderGitFailure("unreadable", error.message)));
    child.on("close", (status) => {
      clearTimeout(timer);
      if (status === 0) resolve(Buffer.concat(printed).toString("utf8"));
      else reject(failureOf(status, said, purpose));
    });
  });
}

/** The repositories as FinderGit last wrote them. It starts no git, opens nothing and reads no repository. */
export const askRepositories = async (app: App, timeout?: number): Promise<Repositories> =>
  parseRepositories(await runCommand(app, ["repos", "--json"], "read", timeout));

/** `path` after `--`, where a folder named `agents`, or `-n`, is still a path. */
export const argumentsToOpen = (path: string, view?: "changes") => [...(view ? [view] : []), "--", path];
