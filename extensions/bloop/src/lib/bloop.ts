import { getPreferenceValues, open } from "@raycast/api";
import { execFile, execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { stamp } from "./format";
import type {
  Account,
  AccountFolders,
  Email,
  FollowUp,
  FullEmail,
  OutboxEmail,
  Signatures,
  Subscription,
  Template,
  Templates,
  ThreadEmail,
} from "./types";

/**
 * Talks to Bloop.email through its own command line, `bloop`, which asks the running app (and opens it
 * out of the way when it's closed). Nothing here signs in to mail: Bloop does all of that.
 */

/** Why a command didn't work, so a screen can say what to do about it. */
export type Problem =
  | "not-installed" // no Bloop.email on this Mac
  | "app-store" // the Mac App Store's Bloop, which Apple's rules keep from having a command line
  | "turned-off" // Settings → Command Line is off
  | "outdated" // a Bloop too old for this command
  | "unreachable" // Bloop isn't answering
  | "failed"; // the command ran, and said no

export class BloopError extends Error {
  constructor(
    message: string,
    readonly problem: Problem,
  ) {
    super(message);
    this.name = "BloopError";
  }
}

/** The program to run, and the words that make it the command line. */
interface Command {
  file: string;
  prefix: string[];
  /** Bloop from the Mac App Store: it has no command line for the extension to use. */
  appStore?: boolean;
}

const apps = ["/Applications/Bloop.email.app", join(homedir(), "Applications/Bloop.email.app")];
const links = [join(homedir(), ".local/bin/bloop"), "/opt/homebrew/bin/bloop", "/usr/local/bin/bloop"];

/** The app's own launcher where there is one: it opens and saves the files people name, which the sandboxed app can't. */
function fromApp(app: string): Command | undefined {
  const launcher = join(app, "Contents/Helpers/bloop");
  // The App Store's copy carries Apple's receipt, and no command line: its sandbox doesn't allow one.
  if (existsSync(join(app, "Contents/_MASReceipt/receipt")) && !existsSync(launcher)) {
    return { file: "", prefix: [], appStore: true };
  }
  if (existsSync(launcher)) return { file: launcher, prefix: [] };
  const executable = join(app, "Contents/MacOS/Bloop.email");
  if (existsSync(executable)) return { file: executable, prefix: ["--cli"] };
}

/** The copy of Bloop.email picked in preferences, if one is. */
function customPath(): string | undefined {
  return getPreferenceValues<Preferences>().bloopApp?.path?.replace(/\/+$/, "") || undefined;
}

/** The Bloop.email that's open, if one is: with a build from Xcode beside an installed copy, that's the one in use. */
function runningApp(): string | undefined {
  try {
    const executables = execFileSync("/bin/ps", ["-axo", "comm="], { encoding: "utf8", timeout: 2_000 }).split("\n");
    const running = executables.find((line) => line.trim().endsWith(".app/Contents/MacOS/Bloop.email"));
    return running?.trim().replace(/\/Contents\/MacOS\/Bloop\.email$/, "");
  } catch {
    return undefined;
  }
}

/** The Bloop to ask: the one named in preferences, else the one that's open, else the one installed. */
function findBloop(): Command | undefined {
  const custom = customPath();
  if (custom) return fromApp(custom);
  const running = runningApp();
  const command = running && fromApp(running);
  if (command) return command;
  for (const app of apps) {
    const command = fromApp(app);
    if (command) return command;
  }
  const link = links.find((path) => existsSync(path));
  if (link) return { file: link, prefix: [] };
}

/**
 * Runs `bloop ARGS…` and gives back what it printed. Standard input is closed, so a command that would
 * read a body from it reads nothing instead of waiting.
 */
export function run(args: string[], timeout = 60_000): Promise<string> {
  const command = findBloop();
  if (!command) return Promise.reject(new BloopError("Bloop.email isn't installed.", "not-installed"));
  if (command.appStore) {
    return Promise.reject(new BloopError("Bloop.email from the Mac App Store can't connect to Raycast.", "app-store"));
  }

  return new Promise((resolve, reject) => {
    const child = spawn(command.file, [...command.prefix, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    // At the limit, stop waiting and stop the command, even if it's holding its output open, so a
    // slow Bloop never leaves a spinner going for good.
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new BloopError("Bloop.email took too long to answer. Try again in a moment.", "failed"));
    }, timeout);
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new BloopError(error.message, "unreachable"));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) return resolve(out.trim());
      // The last line is the reason; "Opening Bloop.email…" may come before it.
      const message =
        err
          .trim()
          .split("\n")
          .pop()
          ?.replace(/^bloop: /, "") || "Bloop.email couldn't do that.";
      reject(new BloopError(message, problem(code, message)));
    });
  });
}

function problem(code: number | null, message: string): Problem {
  if (/command line is turned off/i.test(message)) return "turned-off";
  if (/There's no command|Unknown tool: (ask_ai|summarize_email|suggest_replies)/i.test(message)) return "outdated";
  if (code === 3) return "unreachable";
  return "failed";
}

/** `bloop … --json`, read. */
async function json<T>(args: string[]): Promise<T> {
  const text = await run([...args, "--json"]);
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new BloopError(text || "Bloop.email answered with something unexpected.", "failed");
  }
}

/** What a change says it did, without the "Done: " in front. */
async function change(args: string[]): Promise<string> {
  return (await run(args)).replace(/^Done: /, "");
}

// Reading

export interface ListOptions {
  mailbox?: string;
  account?: string;
  unread?: boolean;
  limit?: number;
}

export function listEmails({ mailbox = "inbox", account, unread, limit = 50 }: ListOptions = {}) {
  const args = ["list", mailbox, `--limit=${limit}`];
  if (account) args.push(`--account=${account}`);
  if (unread) args.push("--unread");
  return json<Email[]>(args);
}

export function searchEmails(query: string, limit = 50) {
  return json<Email[]>(["search", ...query.trim().split(/\s+/), `--limit=${limit}`]);
}

export async function readEmail(id: string) {
  return (await json<{ email: FullEmail }>(["read", id])).email;
}

export async function readThread(id: string) {
  return (await json<{ emails: ThreadEmail[] }>(["thread", id])).emails;
}

export const listAccounts = () => json<Account[]>(["accounts"]);
export const listFolders = (account?: string) =>
  json<AccountFolders[]>(account ? ["folders", `--account=${account}`] : ["folders"]);
export const listLabels = () => json<string[]>(["labels"]);
export const listSignatures = (account: string) => json<Signatures>(["signatures", `--account=${account}`]);
export const listTemplates = () => json<Templates>(["templates"]);
export const getTemplate = (id: string) => json<Template & { body: string }>(["template", id]);
export const listOutbox = () => json<OutboxEmail[]>(["outbox"]);

/** Sent emails still waiting for a reply, or why there aren't any: Bloop answers in words when follow-ups are off. */
export async function listFollowUps(account?: string): Promise<FollowUp[] | { off: string }> {
  const text = await run(["follow-ups", "--limit=50", ...(account ? [`--account=${account}`] : []), "--json"]);
  try {
    return JSON.parse(text) as FollowUp[];
  } catch {
    return { off: text };
  }
}

/** The 50 senders Bloop lists first: it gives no more than that. */
export const listSubscriptions = (rarelyOpened = false) =>
  json<Subscription[]>(["subscriptions", "--limit=50", ...(rarelyOpened ? ["--rarely-opened"] : [])]);

// Organizing. Each takes ids and says what it did, like "Archived 3 emails."

type Ids = string[];

export const archive = (ids: Ids) => change(["archive", ...ids]);
export const trash = (ids: Ids) => change(["trash", ...ids]);
export const junk = (ids: Ids) => change(["junk", ...ids]);
export const notSpam = (ids: Ids) => change(["not-spam", ...ids]);
export const markDone = (ids: Ids) => change(["done", ...ids]);
export const mark = (as: "read" | "unread" | "flagged" | "unflagged", ids: Ids) => change(["mark", as, ...ids]);
export const move = (folder: string, ids: Ids) => change(["move", folder, ...ids]);
export const label = (name: string, ids: Ids, remove = false) =>
  change(["label", name, ...ids, ...(remove ? ["--remove"] : [])]);
export const snooze = (until: Date, ids: Ids) => change(["snooze", stamp(until), ...ids]);
export const unsnooze = (ids: Ids) => change(["unsnooze", ...ids]);
export const unsubscribe = (sender: string, alsoArchive: boolean) =>
  run(["unsubscribe", sender.toLowerCase(), ...(alsoArchive ? ["--archive"] : [])]);
/** Takes back the last change made from Raycast. Bloop allows that only while its Undo lasts, a few seconds. */
export async function undo(): Promise<string> {
  try {
    return await run(["undo"]);
  } catch (error) {
    // Bloop's own words are for AI apps ("use move_emails…"): say it for a person.
    if (error instanceof BloopError && /nothing of yours to undo/i.test(error.message)) {
      throw new BloopError("Too late to undo from Raycast: it lasts a few seconds. Change it back in Bloop.", "failed");
    }
    throw error;
  }
}
export const sync = () => run(["sync"]);
/** Shows an email in Bloop and brings Bloop forward: `bloop open` alone leaves it behind other windows. */
export async function openInBloop(id: string) {
  const shown = await run(["open", id]);
  await openBloop();
  return shown;
}
export const saveAttachments = (id: string) => run(["save", id], 120_000);

/** Whether Bloop is open. Background refreshes skip asking a closed Bloop, which would open it. */
export function isBloopRunning(): Promise<boolean> {
  return new Promise((resolve) => execFile("/usr/bin/pgrep", ["-x", "Bloop.email"], (error) => resolve(!error)));
}

/** Brings Bloop forward: the copy the extension uses, when one is set in preferences. */
export async function openBloop() {
  const app = customPath() ?? runningApp();
  if (app) return open(app);
  await open("bloopemail://inbox");
}

// Writing

export interface Message {
  to?: string;
  cc?: string;
  bcc?: string;
  subject?: string;
  from?: string;
  body?: string;
  template?: string;
  signature?: string;
  sendAt?: Date;
  attachments?: string[];
  markdown?: boolean;
}

/** The options a message is sent with. Always `--name=value`, so a body starting with "--" stays a body. */
function options(message: Message): string[] {
  const args: string[] = [];
  const add = (name: string, value?: string) => {
    if (value?.trim()) args.push(`--${name}=${value.trim()}`);
  };
  add("to", message.to);
  add("cc", message.cc);
  add("bcc", message.bcc);
  add("from", message.from);
  add("template", message.template);
  add("signature", message.signature);
  if (message.subject !== undefined) args.push(`--subject=${message.subject}`);
  // Always given, so it's never read from standard input.
  args.push(`--body=${message.body ?? ""}`);
  if (message.sendAt) args.push(`--send-at=${stamp(message.sendAt)}`);
  for (const file of message.attachments ?? []) args.push("--attach", file);
  if (message.markdown) args.push("--markdown");
  return args;
}

// Raycast has no terminal to ask in, and the person pressed Send: --yes.
export const send = (message: Message) => run(["send", ...options(message), "--yes"], 120_000);
export const reply = (id: string, all: boolean, message: Message) =>
  run(["reply", id, ...(all ? ["--all"] : []), ...options(message), "--yes"], 120_000);
export const forward = (id: string, message: Message) => run(["forward", id, ...options(message), "--yes"], 120_000);
// Bloop's own AI: the one chosen in Bloop's Settings → AI, with the person's key, which stays in Bloop.

/** Long enough for Bloop's AI, which stops itself at 100 seconds. */
const aiTimeout = 130_000;

/** Ask AI's answer to a question about the person's mail, about one email when `id` is given. */
export const askAI = (question: string, id?: string, timeout = aiTimeout) =>
  run(["call", "ask_ai", JSON.stringify(id ? { question, id } : { question })], timeout);

/** A short summary of an email, or of its whole conversation. Bloop keeps an email's, so asking again is instant. */
export const summarize = (id: string, conversation = false) =>
  run(["call", "summarize_email", JSON.stringify({ id, conversation })], aiTimeout);

/** Three short replies the person might send. */
export const suggestReplies = async (id: string) =>
  JSON.parse(await run(["call", "suggest_replies", JSON.stringify({ id }), "--json"], aiTimeout)) as string[];

// Waiting to go
export const sendNow = (outboxId: string) => run(["send-now", outboxId]);
export const cancelSend = (outboxId: string) => run(["cancel-send", outboxId, "--yes"]);
export const reschedule = (outboxId: string, when: Date) => run(["reschedule", outboxId, stamp(when)]);

export const draft = (message: Message, replyTo?: { id: string; all: boolean }) => {
  const args = ["draft", ...options(message)];
  if (replyTo) args.push(`--reply-to=${replyTo.id}`, ...(replyTo.all ? ["--all"] : []));
  return run(args, 120_000);
};
