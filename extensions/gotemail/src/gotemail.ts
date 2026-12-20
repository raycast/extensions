import { getApplications, getPreferenceValues } from "@raycast/api";
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

/// GotEmail's command line, which this extension speaks to: `gotemail … --json`. It is the
/// app itself, so nothing leaves the Mac: reads come from the mail GotEmail keeps here, and
/// sending, moving and deleting wait for the user in GotEmail.

export type Address = { name: string; email: string };

export type Message = {
  id: string;
  account_id: string;
  folder_id: string;
  folder: string;
  from: Address;
  subject: string;
  date: string;
  unread: boolean;
  starred: boolean;
  has_attachments: boolean;
  labels: string[];
  preview: string;
  link: string | null;
};

export type FullMessage = Message & {
  to: Address[];
  cc: Address[];
  text: string | null;
  attachments: { number: number; filename: string; mime_type: string; size: number | null }[];
};

export type Account = { id: string; name: string; address: string };

export type Outcome = {
  request_id: string;
  outcome: "approved" | "editing" | "rejected" | "failed" | "expired" | "waiting";
  detail?: string;
};

const bundleId = "com.voprex.gotemail";
const apps = ["/Applications/GotEmail.app", `${process.env.HOME}/Applications/GotEmail.app`];
const executable = "/Contents/MacOS/GotEmail";
const candidates = ["/opt/homebrew/bin/gotemail", "/usr/local/bin/gotemail", ...apps.map((app) => app + executable)];

/// The command and the words that make it the command line: a link named gotemail, or the
/// app's executable with --cli. An app older than 1.7.0 has no command line: started with
/// --cli it would open its window, so it is never run.
export function command(): { file: string; prefix: string[] } | { tooOld: true } | null {
  // The preference's file picker gives the app itself when GotEmail.app is chosen: the command is inside it.
  const chosen = getPreferenceValues<Preferences>().cliPath?.trim().replace(/\/+$/, "");
  const picked = chosen?.endsWith(".app") ? chosen + executable : chosen;
  const found = [picked, ...candidates].find((path): path is string => !!path && existsSync(path));
  if (!found) return null;
  if (found.endsWith("/gotemail")) return { file: found, prefix: [] };
  return hasCommandLine(found) ? { file: found, prefix: ["--cli"] } : { tooOld: true };
}

/// Whether the app around the executable is 1.7.0 or later.
function hasCommandLine(path: string): boolean {
  try {
    const plist = readFileSync(path.replace(/\/MacOS\/[^/]+$/, "/Info.plist"), "utf8");
    const version = /<key>CFBundleShortVersionString<\/key>\s*<string>([\d.]+)<\/string>/.exec(plist)?.[1] ?? "0";
    const [major = 0, minor = 0] = version.split(".").map(Number);
    return major > 1 || (major === 1 && minor >= 7);
  } catch {
    return false;
  }
}

export class GotEmailError extends Error {
  /// gotemail's exit status: 1 failed or turned down, 2 not understood, 75 still waiting.
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/// GotEmail.app wherever it is installed, found by its bundle id; the one in /Applications first.
export async function application(): Promise<string | null> {
  const installed = (await getApplications()).filter((app) => app.bundleId === bundleId).map((app) => app.path);
  return (
    installed.find((path) => path.startsWith("/Applications/")) ??
    installed[0] ??
    apps.find((path) => existsSync(path)) ??
    null
  );
}

export const notFound = "GotEmail isn't installed. Get it at gotemail.net.";
export const tooOld = "Update GotEmail to 1.7.0 or later: GotEmail → Check for Updates.";

/// Runs `gotemail <words> --json` and reads its answer.
export function run<T>(words: string[], input?: string): Promise<T> {
  const found = command();
  if (!found) return Promise.reject(new GotEmailError(notFound, 1));
  if ("tooOld" in found) return Promise.reject(new GotEmailError(tooOld, 1));
  return new Promise((resolve, reject) => {
    const child = execFile(
      found.file,
      [...found.prefix, ...words, "--json"],
      { maxBuffer: 32 * 1024 * 1024, timeout: 150_000 },
      (error, stdout, stderr) => {
        const status = error && typeof error.code === "number" ? error.code : 0;
        let answer: unknown;
        try {
          answer = stdout.trim() ? JSON.parse(stdout) : undefined;
        } catch {
          answer = undefined;
        }
        if (answer && typeof answer === "object" && "error" in answer) {
          reject(new GotEmailError(String((answer as { error: string }).error), status || 1));
        } else if (error && status !== 75 && answer === undefined) {
          reject(new GotEmailError(stderr.trim() || error.message, status || 1));
        } else {
          resolve(answer as T);
        }
      },
    );
    if (input !== undefined) {
      child.stdin?.write(input);
    }
    child.stdin?.end();
  });
}

export const search = (query: string, limit = 50) => run<Message[]>(["search", query, "--limit", String(limit)]);
export const inbox = (unread: boolean, limit = 50) =>
  run<Message[]>(["list", "--limit", String(limit), ...(unread ? ["--unread"] : [])]);
export const read = (id: string) => run<FullMessage>(["read", id]);
export const accounts = () => run<Account[]>(["accounts"]);
export const open = (id: string) => run<unknown>(["open", id]);

/// Filing and marking: done at once by GotEmail. Spam and deleting wait for the user there.
export type Change = "archive" | "mark-read" | "mark-unread" | "star" | "unstar" | "pin" | "unpin" | "spam" | "delete";
export const change = (verb: Change, ids: string[]) => run<Outcome>([verb, ...ids]);

/// A message or a reply: GotEmail shows it to the user, and nothing goes until they approve.
export function send(fields: {
  to?: string[];
  cc?: string[];
  subject?: string;
  body: string;
  account?: string;
  replyTo?: string;
  all?: boolean;
}) {
  const words = fields.replyTo ? ["reply", fields.replyTo, ...(fields.all ? ["--all"] : [])] : ["send"];
  for (const to of fields.to ?? []) words.push("--to", to);
  for (const cc of fields.cc ?? []) words.push("--cc", cc);
  if (fields.subject) words.push("--subject", fields.subject);
  if (fields.account) words.push("--account", fields.account);
  words.push("--reason", "Written in Raycast");
  return run<Outcome>(words, fields.body);
}

/// Whether GotEmail took the request: done, opened for the user to finish, or waiting for them there.
/// Turned down, failed and expired requests changed nothing.
export const taken = (outcome: Outcome) =>
  outcome.outcome === "approved" || outcome.outcome === "editing" || outcome.outcome === "waiting";

/// "Ana Lima" or her address when the mail has no name.
export const sender = (message: Message) => message.from.name || message.from.email;

/// Addresses typed with commas or semicolons, one by one.
export const addresses = (text: string) =>
  text
    .split(/[,;\n]/)
    .map((part) => part.trim())
    .filter(Boolean);
