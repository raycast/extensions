import { getPreferenceValues } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { attachedClientPid, ENV, focus, PaneRef, tuiosBin } from "./tuios";

const run = promisify(execFile);

interface Terminal {
  app: string; // name for `open -a`
  match: RegExp; // matches its process name in `ps`
  launch: (cmd: string[]) => Promise<unknown>; // open a new window running cmd
}

// Shell-quote each word. The command reaches AppleScript as an argument, never as script source.
const shellLine = (c: string[]) => c.map((s) => `'${s.replace(/'/g, `'\\''`)}'`).join(" ");
const osa = (body: string, c: string[]) => runAppleScript(`on run argv\n${body}\nend run`, [shellLine(c)]);
const openNew = (app: string, args: string[]) => run("/usr/bin/open", ["-na", app, "--args", ...args], { env: ENV });

export const TERMINALS: Terminal[] = [
  { app: "Ghostty", match: /ghostty/i, launch: (c) => openNew("Ghostty", ["-e", ...c]) },
  { app: "WezTerm", match: /wezterm/i, launch: (c) => openNew("WezTerm", ["start", "--", ...c]) },
  { app: "kitty", match: /kitty/i, launch: (c) => openNew("kitty", c) },
  { app: "Alacritty", match: /alacritty/i, launch: (c) => openNew("Alacritty", ["-e", ...c]) },
  {
    app: "iTerm",
    match: /iTerm/i,
    launch: (c) => osa(`tell application "iTerm" to create window with default profile command (item 1 of argv)`, c),
  },
  {
    app: "Terminal",
    match: /Terminal\.app/i,
    launch: (c) => osa(`tell application "Terminal"\nactivate\ndo script (item 1 of argv)\nend tell`, c),
  },
];

async function parentOf(pid: number): Promise<{ ppid: number; comm: string } | undefined> {
  try {
    const { stdout } = await run("/bin/ps", ["-o", "ppid=,comm=", "-p", String(pid)]);
    const m = stdout.trim().match(/^(\d+)\s+(.*)$/);
    return m ? { ppid: Number(m[1]), comm: m[2] } : undefined;
  } catch {
    return undefined;
  }
}

/** Which terminal app is showing this tuios session? Walks up from the attached client's process. */
export async function terminalFor(session: string): Promise<Terminal | undefined> {
  return (await clientTerminal(session))?.terminal;
}

async function ttyOf(pid: number): Promise<string | undefined> {
  try {
    const short = (await run("/bin/ps", ["-o", "tty=", "-p", String(pid)])).stdout.trim();
    if (!/^[\w/]+$/.test(short) || short === "??") return undefined;
    return short.startsWith("/dev/") ? short : `/dev/${short}`;
  } catch {
    return undefined;
  }
}

interface ClientTerminal {
  terminal: Terminal;
  tty?: string; // the tuios client's tty
  pid: number; // the terminal app's process
}

async function clientTerminal(session: string): Promise<ClientTerminal | undefined> {
  const client = await attachedClientPid(session);
  let pid = client;
  for (let hops = 0; pid && pid > 1 && hops < 12; hops++) {
    const p = await parentOf(pid);
    if (!p) return undefined;
    const hit = TERMINALS.find((t) => t.match.test(p.comm));
    if (hit) return { terminal: hit, tty: client ? await ttyOf(client) : undefined, pid };
    pid = p.ppid;
  }
  return undefined;
}

/**
 * WezTerm: activate the pane whose tty is the tuios client's, through `wezterm cli`.
 * Talks to the socket of the WezTerm process found above the client, so a stale socket
 * left by an earlier WezTerm can't answer instead.
 */
async function selectWezTermPane(tty: string, guiPid: number): Promise<void> {
  const env = { ...ENV, WEZTERM_UNIX_SOCKET: join(homedir(), ".local/share/wezterm", `gui-sock-${guiPid}`) };
  const opts = { env, timeout: 5_000 };
  const { stdout } = await run("wezterm", ["cli", "list", "--format", "json"], opts);
  const pane = (JSON.parse(stdout) as { pane_id: number; tty_name?: string }[]).find((p) => p.tty_name === tty);
  if (pane) await run("wezterm", ["cli", "activate-pane", "--pane-id", String(pane.pane_id)], opts);
}

// Select the tab (or split) whose tty is the tuios client's. The tty arrives as an argument, never as script source.
const TAB_SCRIPTS: Record<string, string> = {
  Ghostty: `tell application id "com.mitchellh.ghostty"
  activate
  set matches to (every terminal whose tty is (item 1 of argv))
  if (count of matches) > 0 then focus (item 1 of matches)
end tell`,
  iTerm: `tell application id "com.googlecode.iterm2"
  activate
  repeat with w in windows
    repeat with t in tabs of w
      repeat with s in sessions of t
        if tty of s is (item 1 of argv) then
          tell w to select
          tell t to select
          tell s to select
          return
        end if
      end repeat
    end repeat
  end repeat
end tell`,
  Terminal: `tell application id "com.apple.Terminal"
  activate
  repeat with w in windows
    repeat with t in tabs of w
      if tty of t is (item 1 of argv) then
        set selected tab of w to t
        set index of w to 1
        return
      end if
    end repeat
  end repeat
end tell`,
};

/** Bring the terminal forward, selecting the tab that shows tuios where the app allows it. */
async function bringForward({ terminal: t, tty, pid }: ClientTerminal): Promise<void> {
  if (t.app === "WezTerm" && tty) {
    try {
      await selectWezTermPane(tty, pid);
    } catch {
      // wezterm CLI missing or not answering: still bring the app forward below.
    }
  }
  const script = TAB_SCRIPTS[t.app];
  if (script && tty) {
    try {
      await runAppleScript(`on run argv\n${script}\nend run`, [tty], { timeout: 10_000 });
      return;
    } catch {
      // No automation permission or no scripting support: just bring the app forward.
    }
  }
  await run("/usr/bin/open", ["-a", t.app]);
}

/** Bring forward the terminal showing `session`, or open the preferred one attached to it. Returns the app name. */
export async function showSession(session: string): Promise<string> {
  const found = await clientTerminal(session);
  if (found) {
    await bringForward(found);
    return found.terminal.app;
  }
  const want = getPreferenceValues<Preferences>().fallbackTerminal || "Terminal";
  const fallback = TERMINALS.find((x) => x.app === want) ?? TERMINALS[TERMINALS.length - 1];
  await fallback.launch([tuiosBin(), "attach", session]);
  return `${fallback.app} (new window)`;
}

/** Focus the pane, then bring its session's terminal to the front. Returns the app name. */
export async function jumpTo(a: PaneRef): Promise<string> {
  await focus(a);
  return showSession(a.session);
}
