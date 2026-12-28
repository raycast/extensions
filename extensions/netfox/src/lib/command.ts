import { execFile } from "child_process";
import { join } from "path";
import { promisify } from "util";
import { Answer, parseAnswer } from "./documents";
import { failureOf, MIN_VERSION, NetfoxFailure, RunError } from "./failure";

const run = promisify(execFile);

export const BUNDLE_ID = "com.gfazioli.Netfox";

export type App = { path: string; version: string };

/** What the bundle at `path` says it is, or null when it is no Netfox. */
export async function readApp(path: string): Promise<App | null> {
  try {
    const { stdout } = await run(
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

/** Whether that Netfox has the command. A version that cannot be read has not. */
export function answersCommands({ version }: App): boolean {
  const [major, minor] = version.split(".").map((part) => parseInt(part, 10));
  const [minMajor, minMinor] = MIN_VERSION.split(".").map(Number);
  return major > minMajor || (major === minMajor && minor >= minMinor);
}

/** One thing to ask, and how to read what comes back. */
export type Question<Body> = {
  /** The command's first word. */
  word: "devices" | "device" | "exposed" | "listeners" | "alerts";
  options?: string[];
  /** The device asked about: an address, or what the person typed. */
  operand?: string;
  read: (body: Record<string, unknown>) => Body;
};

/**
 * The arguments, a word first: an option first, or nothing at all, would start the app instead of
 * asking it. What was typed comes after `--`, where it cannot be taken for an option.
 */
export const argumentsFor = ({ word, options = [], operand }: Omit<Question<unknown>, "read">) => [
  word,
  "--json",
  ...options,
  ...(operand === undefined ? [] : ["--", operand]),
];

/** Netfox gives up on itself after 20 seconds, and says so better than a stop from here would. */
const TIMEOUT = 25_000;

/**
 * Asks the Netfox at `app` through its own binary, which is the command. It reads what the running
 * app knows: it scans nothing, and never starts the app. An older binary has no command and would
 * open a second window for any argument, so it is not run at all.
 */
export async function askApp<Body>(app: App, question: Question<Body>, timeout = TIMEOUT): Promise<Answer<Body>> {
  if (!answersCommands(app)) throw new NetfoxFailure("outdated", app.version);
  let printed: string;
  try {
    // an argument array and no shell: nothing in it is ever interpreted
    const { stdout } = await run(join(app.path, "Contents", "MacOS", "Netfox"), argumentsFor(question), {
      timeout,
      maxBuffer: 16 * 1024 * 1024,
    });
    printed = stdout;
  } catch (error) {
    throw failureOf(error as RunError);
  }
  return parseAnswer(printed, question.read);
}
