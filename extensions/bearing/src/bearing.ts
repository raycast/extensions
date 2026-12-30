import {
  closeMainWindow,
  Color,
  getPreferenceValues,
  launchCommand,
  LaunchType,
  OAuth,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api";
import { OAuthService, showFailureToast } from "@raycast/utils";
import { useRef } from "react";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

// Bearing's local server (Sources/Agents.swift). It answers on this Mac only.
const SERVER = "http://127.0.0.1:7319";
// Bearing's hosted server (web/api/mcp.js) reads the same synced data, so Raycast works where Bearing isn't running.
const CLOUD = "https://bearing-planner.vercel.app/api/mcp";
const { remoteKey } = getPreferenceValues<Preferences>();

const sh = promisify(execFile);
const SIGNED_BY_BEARING =
  '=identifier "com.tapariapurv.bearing" and anchor apple generic and certificate leaf[subject.OU] = "7PM4P8RLL2"';
/**
 * True when the process listening on port 7319 carries Bearing's own code signature. The token goes nowhere else on this Mac.
 * Never cached: another process could take the port once Bearing quits.
 */
const local = async () => {
  try {
    const { stdout } = await sh("/usr/sbin/lsof", ["-nP", "-iTCP:7319", "-sTCP:LISTEN", "-t"], { timeout: 2000 });
    const pids = stdout.trim().split("\n");
    if (pids.length !== 1 || !/^\d+$/.test(pids[0])) return false;
    await sh("/usr/bin/codesign", ["-v", "-R", SIGNED_BY_BEARING, pids[0]], { timeout: 5000 });
    return true;
  } catch {
    return false; // nothing listening, or the signature didn't match
  }
};
/** Uses the cloud when Bearing isn't running here. */
const cloud = async () => !(await local());

// Sign-in happens in the Bearing app: it asks you to allow Raycast, after Google sign-in if you need it.
const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.App,
  providerName: "Bearing",
  providerIcon: "icon.png",
  description: "Connect Raycast to Bearing on this Mac.",
});
const auth = new OAuthService({
  client,
  clientId: "raycast",
  scope: "",
  authorizeUrl: "bearing://connect",
  tokenUrl: `${SERVER}/token`,
  bodyEncoding: "json",
});
// Without the app: sign in with your Bearing (Google) account on Bearing's website (web/connect.html).
const cloudClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Bearing",
  providerIcon: "icon.png",
  providerId: "bearing-cloud",
  description: "Sign in with your Bearing account to use your synced planner.",
});
const cloudAuth = new OAuthService({
  client: cloudClient,
  clientId: "raycast",
  scope: "",
  authorizeUrl: "https://bearing-planner.vercel.app/connect.html",
  tokenUrl: "https://bearing-planner.vercel.app/api/connect",
  bodyEncoding: "json",
});

export type Task = {
  id: string;
  title: string;
  done: boolean;
  priority: number;
  due?: string;
  /** "17:00", when it is due at a time of day. */
  time?: string;
  area?: string;
  sub_project?: string;
  goal?: string;
};
export type Slot = { id?: string; title: string; start: string; end: string; kind: "block" | "event" };
export type Focus = {
  active: boolean;
  title: string;
  paused: boolean;
  rest: boolean;
  focused_minutes: number;
  phase_left_minutes: number;
};
export type Today = { today: string; focus: Focus; schedule: Slot[]; due: Task[] };

/** Runs one Bearing tool and returns its text. Waits up to two minutes, because Bearing may ask you to allow a change. */
// Views can call Bearing several times at once; they share one sign-in.
let pending: Promise<string> | undefined;
export const signIn = async (where?: { remote: boolean }) => {
  const remote = where?.remote ?? (await cloud());
  if (remote && remoteKey?.trim()) return remoteKey.trim(); // for accounts without Google sign-in
  return (pending ??= (remote ? cloudAuth : auth).authorize().finally(() => (pending = undefined)));
};

/** Thrown by a silent call when Raycast holds no usable token. */
export class SignedOut extends Error {}
const FOCUS = "Focus runs in the Bearing app. Open Bearing on this device to use it.";

/** The stored token, without ever opening a sign-in screen. Widgets and the menu bar use this. */
const storedToken = async (remote: boolean) => {
  if (remote && remoteKey?.trim()) return remoteKey.trim();
  const t = await (remote ? cloudClient : client).getTokens();
  if (!t?.accessToken || t.isExpired()) throw new SignedOut("Sign in to Bearing");
  return t.accessToken;
};

/** `silent` never prompts: it throws SignedOut instead. */
export async function call(name: string, args: Record<string, unknown> = {}, silent = false): Promise<string> {
  const remote = await cloud();
  if (remote && (name === "start_focus" || name === "stop_focus")) throw new Error(FOCUS);
  if (remote)
    args = { ...args, offset: new Date().getTimezoneOffset(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone }; // the cloud works in UTC; this keeps "today" yours
  const token = silent ? await storedToken(remote) : await signIn({ remote });
  const post = async (method: string, params: object) => {
    // Checked again right before each send, because signing in can take minutes.
    if (!remote && !(await local())) throw new Error("Couldn't reach Bearing on this Mac.");
    const res = await fetch(remote ? CLOUD : `${SERVER}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(120_000),
    }).catch((e) => {
      if (e?.name === "TimeoutError") throw new Error("Bearing didn't answer. Check it for a permission prompt.");
      throw new Error(
        remote ? "Couldn't reach Bearing's cloud. Check your connection." : "Couldn't reach Bearing on this Mac.",
      );
    });
    if (res.status === 401) {
      if (remote && remoteKey?.trim())
        throw new Error("The Remote Key was refused. Copy a new one from Bearing › Settings › Agents › Remote.");
      await (remote ? cloudClient : client).removeTokens();
      throw new Error("Bearing signed Raycast out. Run this again to sign in.");
    }
    return (await res.json()) as {
      result?: { content: { text: string }[]; isError: boolean };
      error?: { message: string };
    };
  };
  await post("initialize", { clientInfo: { name: "Raycast" } }); // names Raycast in Bearing's prompt and activity list
  const { result, error } = await post("tools/call", { name, arguments: args });
  const text = result?.content[0]?.text ?? error?.message ?? "Bearing sent an empty answer.";
  if (!result || result.isError) throw new Error(text);
  return text;
}

export async function read<T>(name: string, args?: Record<string, unknown>, silent = false): Promise<T> {
  return JSON.parse(await call(name, args, silent)) as T;
}

/** The title Bearing has for this id, so an AI confirmation names the task that will really change. */
export const titleOf = async (id: string) => (await read<Task>("get_task", { id })).title;

/** Today for widgets and the menu bar: `null` when signed out, and never a sign-in prompt. */
export const quietToday = () =>
  read<Today>("get_today", undefined, true).catch((e) => {
    if (e instanceof SignedOut) return null;
    throw e;
  });

/** For commands without a window: run, then say what happened. `appOnly` fails before any cloud sign-in. */
export async function run(failure: string, work: () => Promise<string>, appOnly = false) {
  try {
    if (appOnly && (await cloud())) throw new Error(FOCUS);
    await signIn(); // before the window closes, because sign-in shows in it
    await closeMainWindow();
    await showHUD(await work());
    refreshMenuBar();
  } catch (e) {
    await showFailureToast(e, { title: failure });
  }
}

/** Dates arrive as local YYYY-MM-DD. */
export const day = (s: string) => new Date(`${s}T00:00`);

/** Shows progress in a toast while a change runs, then refreshes the menu bar. Throws nothing. */
/** Keeps a form from saving twice: a second submit is ignored unless the first one failed. */
export function useOnce() {
  const busy = useRef(false);
  return async (work: () => Promise<boolean>) => {
    if (busy.current) return false;
    busy.current = true;
    const ok = await work();
    if (!ok) busy.current = false;
    return ok;
  };
}

export async function act(title: string, work: () => Promise<unknown>, done: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title });
  try {
    await work();
    toast.style = Toast.Style.Success;
    toast.title = done;
    refreshMenuBar();
    return true;
  } catch (e) {
    toast.style = Toast.Style.Failure;
    toast.title = "Bearing couldn't do that";
    toast.message = e instanceof Error ? e.message : String(e);
    return false;
  }
}

/** Redraws the menu bar overview after a change. Does nothing if it isn't turned on. */
export const refreshMenuBar = () =>
  launchCommand({ name: "overview", type: LaunchType.Background }).catch(() => undefined);

/** Bearing sends times as local "YYYY-MM-DD HH:mm". */
export const at = (s: string) => new Date(s.replace(" ", "T"));
export const clock = (s: string) => at(s).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
export const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const lifeAreas = ["Work", "Money", "Learning", "Body", "Mind", "Rest", "Partner", "Family", "Friends", "Joy"];
export type Rituals = {
  one_thing?: { title: string; done: boolean };
  week_review?: { date: string; wins: string[]; improve: string[]; top: string[] };
  life_check?: { date: string; scores: Record<string, number>; lowest: string[] };
};
/** When a task is due, midnight if it has no time. */
export const dueAt = (t: { due: string; time?: string }) => new Date(`${t.due}T${t.time ?? "00:00"}`);
/** "17:00", or empty for midnight, which stands for no time. */
export const timeOf = (d: Date) => {
  const t = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return t === "00:00" ? "" : t;
};
/** "in 25 min", "in 2 h 5 min". */
export const until = (ms: number) => {
  const m = ms <= 0 ? 0 : Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};

// Bearing counts 1 (normal) to 4 (urgent).
export const priorities = [
  { value: 4, title: "Urgent", color: Color.Red },
  { value: 3, title: "High", color: Color.Orange },
  { value: 2, title: "Medium", color: Color.Blue },
  { value: 1, title: "Normal", color: Color.SecondaryText },
];
export const tint = (p: number) => priorities.find((x) => x.value === p)?.color ?? Color.SecondaryText;

/** Calendar all-day events come as midnight to midnight. */
export const allDay = (s: Slot) =>
  s.start.endsWith(" 00:00") && s.end.endsWith(" 00:00") && s.end.slice(0, 10) > s.start.slice(0, 10);

// Changes from widgets and the menu bar run in a command: Bearing may wait for you to allow them, which outlasts a widget action.
export const completeTask = (t: Pick<Task, "id" | "title">) =>
  launchCommand({ name: "complete-task", type: LaunchType.UserInitiated, arguments: { task: t.title }, context: t });
export const startFocus = (title = "") =>
  launchCommand({ name: "start-focus", type: LaunchType.UserInitiated, arguments: { title } });
export const stopFocus = () => launchCommand({ name: "stop-focus", type: LaunchType.UserInitiated });
