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

/// What a command that gave no answer of its own says. Never the error Node made: its message is
/// the whole command line, with the recipients, the subject and the words searched for, and
/// Raycast's "Report Error" would send it along.
const noAnswer = "GotEmail gave no answer. Open GotEmail and try again.";
const noAnswerInTime = "GotEmail took too long to answer. Open GotEmail and try again.";
const unreadable = "GotEmail's answer couldn't be read. Update GotEmail: GotEmail → Check for Updates.";

/// Runs `gotemail <words> --json` and reads its answer, which has to be what the command gives:
/// anything else is an error, never an empty list. No answer comes as undefined.
function run<T>(words: string[], expected: (answer: unknown) => answer is T, input?: string): Promise<T> {
  const found = command();
  if (!found) return Promise.reject(new GotEmailError(notFound, 1));
  if ("tooOld" in found) return Promise.reject(new GotEmailError(tooOld, 1));
  return new Promise((resolve, reject) => {
    const child = execFile(
      found.file,
      [...found.prefix, ...words, "--json"],
      { maxBuffer: 32 * 1024 * 1024, timeout: 150_000 },
      (error, stdout, stderr) => {
        const status = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        const printed = stdout.trim();
        let answer: unknown;
        try {
          answer = printed ? JSON.parse(printed) : undefined;
        } catch {
          return reject(new GotEmailError(unreadable, status || 1));
        }
        if (isObject(answer) && typeof answer.error === "string") {
          reject(new GotEmailError(answer.error, status || 1));
        } else if (answer === undefined && error) {
          // gotemail's own sentence, when it says one: "gotemail: No command …".
          const said = /^gotemail: (.+)$/m.exec(stderr)?.[1];
          reject(new GotEmailError(said ?? (error.killed ? noAnswerInTime : noAnswer), status));
        } else if (expected(answer)) {
          // A request turned down (1) or still waiting (75) has an answer, and is one.
          resolve(answer);
        } else {
          reject(new GotEmailError(answer === undefined ? noAnswer : unreadable, status || 1));
        }
      },
    );
    // A command that ends before it has read its input (one turned off says so and stops) breaks
    // the pipe. What it said comes to the callback above, which always runs and says what is wrong;
    // unheard, the broken pipe would end the extension instead.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isList = (value: unknown, item: (value: unknown) => boolean) => Array.isArray(value) && value.every(item);
const isAddress = (value: unknown) =>
  isObject(value) && typeof value.name === "string" && typeof value.email === "string";
const isMessage = (value: unknown): value is Message =>
  isObject(value) &&
  typeof value.id === "string" &&
  typeof value.subject === "string" &&
  typeof value.date === "string" &&
  isAddress(value.from) &&
  Array.isArray(value.labels);
const isMessages = (value: unknown): value is Message[] => isList(value, isMessage);
const isFullMessage = (value: unknown): value is FullMessage =>
  isMessage(value) &&
  "text" in value &&
  isList((value as FullMessage).to, isAddress) &&
  isList((value as FullMessage).cc, isAddress) &&
  isList((value as FullMessage).attachments, isObject);
const isAccounts = (value: unknown): value is Account[] =>
  isList(
    value,
    (account) => isObject(account) && typeof account.id === "string" && typeof account.address === "string",
  );
const isOutcome = (value: unknown): value is Outcome => isObject(value) && typeof value.outcome === "string";
/// `gotemail open` prints nothing when it opened the message.
const isNothing = (value: unknown): value is undefined => value === undefined;

export const search = (query: string, limit = 50) => run(["search", query, "--limit", String(limit)], isMessages);
export const inbox = (unread: boolean, limit = 50) =>
  run(["list", "--limit", String(limit), ...(unread ? ["--unread"] : [])], isMessages);
export const read = (id: string) => run(["read", id], isFullMessage);
export const accounts = () => run(["accounts"], isAccounts);
export const open = (id: string) => run(["open", id], isNothing);

/// Filing and marking: done at once by GotEmail. Spam and deleting wait for the user there.
export type Change = "archive" | "mark-read" | "mark-unread" | "star" | "unstar" | "pin" | "unpin" | "spam" | "delete";
export const change = (verb: Change, ids: string[]) => run([verb, ...ids], isOutcome);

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
  return run(words, isOutcome, fields.body);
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
