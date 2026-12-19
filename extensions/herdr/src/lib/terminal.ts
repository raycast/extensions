import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Application } from "@raycast/api";
import { getHerdrPreferences } from "./preferences";
import { HerdrError, getMachines, resolveHerdrBinary, resolveMachine, runHerdr, runHerdrJson } from "./herdr";
import type { HerdrTarget } from "./types";
import { resolveSession } from "./session-selection";
import { lookupHerdrClientTtys, lookupHerdrClients, lookupHerdrRemoteClientTtys } from "./process-lookup";
import { shellQuote } from "./parsers";
import { detectTerminalKind, expandCustomLauncher } from "./terminal-config";
import {
  buildGhosttyFocusScript,
  buildITermFocusScript,
  buildITermTtyListScript,
  buildTerminalFocusScript,
  buildTerminalTtyListScript,
  parseTtyList,
  selectWezTermPane,
  selectWezTermPanes,
  selectWezTermWindow,
  type HerdrClient,
  type WezTermMatch,
} from "./terminal-focus";
import {
  activateEndpointInExistingTui,
  findKittyTui,
  findLocalTuiClients,
  focusKittyWindow,
  kittyExecutable,
} from "./tui-control";

const FAST_FOCUS_TIMEOUT_MS = 450;
const PROCESS_LOOKUP_TIMEOUT_MS = 250;
type ClientFocusResult = "focused" | "missing" | "unavailable" | "unsupported";

export interface LaunchOptions {
  /** Prefix the resolved session flag. Callers passing their own `session attach` argv opt out. */
  includeSession?: boolean;
  /** Force a local terminal attach even when a saved machine is selected. */
  local?: boolean;
  /** Explicit target for aggregate views. */
  target?: HerdrTarget;
  /** Open a new Terminal Window instead of a tab in an existing one. */
  newWindow?: boolean;
  /** WezTerm only: spawn the tab into this window. */
  windowId?: string;
  /** WezTerm only: a `cli list --format json` output the caller already has. */
  wezTermListing?: string;
}

export interface LaunchResult {
  /** WezTerm only: the pane `cli spawn` created, so a caller can confirm this launch and no other attached. */
  wezTermPaneId?: string;
}

function execCapture(path: string, args: string[], timeout = 5_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(path, args, { timeout, encoding: "utf8" }, (error, stdout) =>
      error ? reject(error) : resolve(stdout.trim()),
    );
  });
}

async function exec(path: string, args: string[], timeout?: number): Promise<void> {
  await execCapture(path, args, timeout);
}

async function tryExecCapture(path: string, args: string[], timeout: number): Promise<string | undefined> {
  try {
    return await execCapture(path, args, timeout);
  } catch {
    return undefined;
  }
}

function appleScriptString(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}"`;
}

function spawnDetached(executable: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

function selectedApplication(): Application | undefined {
  return getHerdrPreferences().terminalApplication;
}

function wezTermExecutable(application: Application | undefined): string | undefined {
  if (!application?.path) return undefined;
  return join(application.path, "Contents", "MacOS", "wezterm");
}

export async function bringTerminalToFront(): Promise<void> {
  const application = selectedApplication();
  if (application?.bundleId) {
    await exec("/usr/bin/open", ["-b", application.bundleId]);
  } else if (application?.path) {
    await exec("/usr/bin/open", [application.path]);
  } else if (application?.name) {
    await exec("/usr/bin/open", ["-a", application.name]);
  } else {
    await exec("/usr/bin/open", ["-a", "Terminal"]);
  }
}

export async function focusExistingHerdrClient(
  explicitSession?: string,
  options: { local?: boolean; target?: HerdrTarget } = {},
): Promise<ClientFocusResult> {
  const application = selectedApplication();
  const kind = detectTerminalKind(application || { bundleId: "com.apple.Terminal", name: "Terminal", path: "" });
  const machine =
    options.target?.kind === "machine"
      ? await resolveMachine(options.target.machineId)
      : options.local || options.target?.kind === "local"
        ? undefined
        : await resolveMachine();
  const session = machine?.session ?? options.target?.session ?? (await resolveSession(explicitSession));

  if (kind === "terminal" || kind === "iterm") {
    const binary = await resolveHerdrBinary();
    const ttys = machine
      ? await lookupHerdrRemoteClientTtys(binary, machine.target, session, PROCESS_LOOKUP_TIMEOUT_MS)
      : await lookupHerdrClientTtys(binary, session, PROCESS_LOOKUP_TIMEOUT_MS);
    if (ttys === undefined) return "unavailable";
    if (ttys.length === 0) return "missing";
    const script = kind === "terminal" ? buildTerminalFocusScript(ttys) : buildITermFocusScript(ttys);
    const focusedTty = await tryExecCapture("/usr/bin/osascript", ["-e", script], FAST_FOCUS_TIMEOUT_MS);
    if (focusedTty === undefined) return "unavailable";
    return focusedTty === "miss" ? "missing" : "focused";
  }

  if (kind === "ghostty") {
    // The marker protocol is local-only; do not activate an arbitrary
    // Ghostty window that may belong to another machine.
    if (machine) return "unsupported";
    const marker = `herdr-raycast-${randomUUID()}`;
    // Marked before the set is awaited: a client-side timeout can leave the
    // title changed server-side, and clearing an unchanged title is harmless.
    let mustClearTitle = false;
    try {
      mustClearTitle = true;
      const title = await runHerdrJson<{ changed: boolean; reason: string }>(["terminal", "title", "set", marker], {
        timeout: FAST_FOCUS_TIMEOUT_MS,
        session,
      });
      if (!title.changed) {
        mustClearTitle = false;
        return title.reason === "no_foreground_client" ? "missing" : "unavailable";
      }

      const script = buildGhosttyFocusScript(marker);
      const result = await tryExecCapture("/usr/bin/osascript", ["-e", script], FAST_FOCUS_TIMEOUT_MS);
      if (result === undefined) return "unavailable";
      return result === "focused" ? "focused" : "unavailable";
    } catch {
      return "unavailable";
    } finally {
      if (mustClearTitle) {
        try {
          await runHerdr(["terminal", "title", "clear"], { timeout: FAST_FOCUS_TIMEOUT_MS, session });
        } catch {
          // Retry generously so the marker title does not stick.
          await runHerdr(["terminal", "title", "clear"], { timeout: 5_000, session }).catch(() => undefined);
        }
      }
    }
  }

  if (kind === "wezterm") {
    const executable = wezTermExecutable(application);
    if (!executable) return "unavailable";
    const [listing, binary] = await Promise.all([
      tryExecCapture(executable, ["cli", "list", "--format", "json"], FAST_FOCUS_TIMEOUT_MS),
      resolveHerdrBinary(),
    ]);
    if (!listing) return "unavailable";
    const ttys = machine
      ? await lookupHerdrRemoteClientTtys(binary, machine.target, session, PROCESS_LOOKUP_TIMEOUT_MS)
      : await lookupHerdrClientTtys(binary, session, PROCESS_LOOKUP_TIMEOUT_MS);
    if (ttys === undefined) return "unavailable";
    const paneId = selectWezTermPane(listing, ttys);
    if (!paneId) return "missing";
    const focused = await tryExecCapture(
      executable,
      ["cli", "activate-pane", "--pane-id", paneId],
      FAST_FOCUS_TIMEOUT_MS,
    );
    if (focused === undefined) return "unavailable";
    await bringTerminalToFront();
    return "focused";
  }

  return "unavailable";
}

/** A located Client, with its Terminal Window and pane where the terminal reports them. */
export type LocatedClient = HerdrClient & { windowId?: string; paneId?: string };

export type ClientLocation =
  | { status: "found"; clients: LocatedClient[]; windowId?: string; listing?: string }
  | { status: "none" }
  | { status: "unavailable"; reason: string };

/**
 * The Clients of `session` whose tty is a Terminal Pane of the configured
 * Terminal Application, with the WezTerm window of the first. Only these may
 * be detached: servers, CLI calls, and the remote bridge run on Herdr's own
 * ptys and never appear in a terminal's pane listing.
 */
export async function locateTerminalPaneClients(session: string): Promise<ClientLocation> {
  const application = selectedApplication();
  const kind = detectTerminalKind(application || { bundleId: "com.apple.Terminal", name: "Terminal", path: "" });
  const terminalName = application?.name || "the terminal";
  if (kind !== "wezterm" && kind !== "terminal" && kind !== "iterm") {
    return { status: "unavailable", reason: `${terminalName} cannot list its panes` };
  }

  const binary = await resolveHerdrBinary();
  const clients = await lookupHerdrClients(binary, session, PROCESS_LOOKUP_TIMEOUT_MS);
  if (clients === undefined) return { status: "unavailable", reason: "the process list could not be read" };
  if (clients.length === 0) return { status: "none" };
  const ttys = clients.map((client) => client.tty);

  let matches: WezTermMatch[] | undefined;
  let windowId: string | undefined;
  let listing: string | undefined;
  if (kind === "wezterm") {
    const executable = wezTermExecutable(application);
    listing = executable
      ? await tryExecCapture(executable, ["cli", "list", "--format", "json"], FAST_FOCUS_TIMEOUT_MS)
      : undefined;
    const panes = listing ? selectWezTermPanes(listing, ttys) : undefined;
    matches = panes?.matches;
    windowId = panes?.windowId;
  } else {
    // Terminal and iTerm report their ttys but no window this launcher can target.
    const script = kind === "terminal" ? buildTerminalTtyListScript() : buildITermTtyListScript();
    const output = await tryExecCapture("/usr/bin/osascript", ["-e", script], FAST_FOCUS_TIMEOUT_MS);
    matches = output === undefined ? undefined : parseTtyList(output).map((tty) => ({ tty }));
  }
  if (matches === undefined) return { status: "unavailable", reason: `${terminalName} did not list its panes` };
  const byTty = new Map(matches.map((match) => [match.tty, match]));
  const inPanes = clients
    .filter((client) => byTty.has(client.tty))
    .map((client) => ({ ...client, windowId: byTty.get(client.tty)?.windowId, paneId: byTty.get(client.tty)?.paneId }));
  return inPanes.length > 0 ? { status: "found", clients: inPanes, windowId, listing } : { status: "none" };
}

/**
 * A multi-machine TUI is a plain `herdr` process, not a `herdr --remote`
 * attach. When the target lives on another saved machine, the server focus
 * above is invisible until that TUI switches its active endpoint. kitty can
 * target the exact TUI window without focusing it, so use Herdr's own
 * navigator to perform the switch, then reveal the same TUI.
 */
async function switchMultiMachineTuiEndpoint(
  target: HerdrTarget | undefined,
  focusTarget: () => Promise<unknown>,
): Promise<"not-needed" | "revealed" | "switched" | "failed"> {
  if (!target) return "not-needed";
  const application = selectedApplication();
  if (detectTerminalKind(application) !== "kitty" || !application?.path) return "not-needed";
  const kittyPath = kittyExecutable(application.path);

  const [binary, machines] = await Promise.all([resolveHerdrBinary(), getMachines().catch(() => undefined)]);
  // No saved machines means there is no endpoint to switch, and Herdr does
  // not render machine rows. Don't touch the TUI.
  if (!machines || machines.length === 0) return "not-needed";
  const clients = await findLocalTuiClients(binary);
  if (clients === undefined || clients.length === 0) return "not-needed";
  const tui = await findKittyTui(kittyPath, clients);
  if (!tui) return "not-needed";

  const result = await activateEndpointInExistingTui({
    target,
    kittyPath,
    tui,
  });
  if (result === "unavailable") return "failed";
  if (result === "switched") {
    // The server-side focus happened while the TUI was still drawing another
    // endpoint. Replay it now that the target endpoint is active.
    await focusTarget();
  }
  const focused = await focusKittyWindow(kittyPath, tui.socket, tui.window.id);
  if (!focused) return "failed";
  return result === "switched" ? "switched" : "revealed";
}

/**
 * Reveal Herdr after the caller has focused the target server. For a target on
 * another endpoint, the existing multi-machine TUI must switch endpoints first;
 * `refocus` is replayed after that switch because the original server-side
 * focus was invisible while another endpoint was on screen.
 */
export async function revealFocusedHerdr(target?: HerdrTarget, refocus?: () => Promise<void>): Promise<boolean> {
  if (String(getHerdrPreferences().terminalFocusBehavior || "open") === "none") return false;

  const result = await focusExistingHerdrClient(undefined, { target });
  if (result === "unsupported") return false;

  const switchResult = await switchMultiMachineTuiEndpoint(target, refocus ?? (async () => undefined));
  if (switchResult === "switched" || switchResult === "revealed") {
    // Focusing the exact kitty window does not activate the application.
    await bringTerminalToFront();
    return true;
  }
  if (switchResult === "failed") {
    // The TUI exists but its endpoint could not be switched. Do not open a
    // second client; leave the existing TUI in front.
    await bringTerminalToFront();
    return true;
  }

  if (result === "missing") {
    // A multi-machine TUI does not match a saved machine's `--remote` argv, so
    // it reads as missing here. `switchMultiMachineTuiEndpoint` already
    // revealed an existing TUI when it could; only open a new client otherwise.
    await launchHerdrInTerminal([], { target });
  } else if (result === "unavailable") {
    await bringTerminalToFront();
  }
  return true;
}

async function launchWarp(appTarget: string, command: string): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "herdr-raycast-"));
  const launcher = join(directory, "Open Herdr.command");
  await writeFile(launcher, `#!/bin/zsh\nexec ${command}\n`, { encoding: "utf8", mode: 0o700 });
  await chmod(launcher, 0o700);
  await exec("/usr/bin/open", ["-na", appTarget, launcher]);
  const cleanup = setTimeout(() => void rm(directory, { recursive: true, force: true }).catch(() => undefined), 60_000);
  cleanup.unref();
}

async function wezTermPlacement(executable: string, options: LaunchOptions): Promise<string[]> {
  if (options.newWindow) return ["--new-window"];
  if (options.windowId) return ["--window-id", options.windowId];
  // A caller that already listed the panes passes the listing on, so a Switch
  // does not spawn a third `wezterm cli list`.
  const listing =
    options.wezTermListing ??
    (await tryExecCapture(executable, ["cli", "list", "--format", "json"], FAST_FOCUS_TIMEOUT_MS));
  const windowId = listing ? selectWezTermWindow(listing) : undefined;
  return windowId ? ["--window-id", windowId] : ["--new-window"];
}

/** A custom launcher places the Client itself, so the extension cannot say where it went. */
export function hasCustomTerminalLauncher(): boolean {
  return Boolean(getHerdrPreferences().customTerminalLauncher?.trim());
}

export async function launchHerdrInTerminal(args: string[] = [], options: LaunchOptions = {}): Promise<LaunchResult> {
  const binary = await resolveHerdrBinary();
  const application = selectedApplication();
  const machine =
    options.target?.kind === "machine"
      ? await resolveMachine(options.target.machineId)
      : options.local || options.target?.kind === "local"
        ? undefined
        : await resolveMachine();
  if (machine && args.length > 0) {
    throw new HerdrError(
      `“${args.join(" ")}” is not available for a saved machine`,
      "machine_command_unsupported",
      `Open Herdr attaches to ${machine.label}; choose Local in the extension preferences for local session and agent attach actions.`,
    );
  }
  // A saved profile owns one remote session. Local launched clients name the
  // selected session explicitly so an inherited HERDR_SESSION cannot retarget
  // them. Remote attaches use the target and session stored in the profile.
  const sessionArgs = machine
    ? ["--remote", machine.target, "--session", machine.session]
    : options.includeSession === false
      ? args
      : ["--session", options.target?.session ?? (await resolveSession()), ...args];
  const command = [binary, ...sessionArgs].map(shellQuote).join(" ");
  const customLauncher = getHerdrPreferences().customTerminalLauncher?.trim();
  if (customLauncher) {
    const [executable, launcherArgs] = expandCustomLauncher(customLauncher, binary, sessionArgs);
    await spawnDetached(executable, launcherArgs);
    return {};
  }
  const kind = detectTerminalKind(application || { bundleId: "com.apple.Terminal", name: "Terminal", path: "" });

  if (kind === "terminal") {
    const script = `tell application "Terminal"\nactivate\ndo script ${appleScriptString(command)}\nend tell`;
    await exec("/usr/bin/osascript", ["-e", script]);
    return {};
  }
  if (kind === "iterm") {
    const placement = options.newWindow
      ? `set targetWindow to create window with default profile
set targetSession to current session of targetWindow`
      : `if (count windows) > 0 then
  set targetWindow to current window
  set targetTab to create tab with default profile targetWindow
  set targetSession to current session of targetTab
else
  set targetWindow to create window with default profile
  set targetSession to current session of targetWindow
end if`;
    const script = `tell application "iTerm"
activate
${placement}
tell targetSession to write text ${appleScriptString(command)}
end tell`;
    await exec("/usr/bin/osascript", ["-e", script]);
    return {};
  }

  const appTarget = application?.path || application?.name;
  if (!appTarget) {
    await exec("/usr/bin/open", ["-a", "Terminal"]);
    return {};
  }
  if (kind === "ghostty") {
    const placement = options.newWindow
      ? "new window with configuration cfg"
      : `if (count windows) > 0 then
  new tab in front window with configuration cfg
else
  new window with configuration cfg
end if`;
    const script = `tell application "Ghostty"
activate
set cfg to new surface configuration
set command of cfg to ${appleScriptString(command)}
${placement}
return "opened"
end tell`;
    if ((await tryExecCapture("/usr/bin/osascript", ["-e", script], 1_500)) === "opened") return {};
    await exec("/usr/bin/open", ["-na", appTarget, "--args", "-e", binary, ...sessionArgs]);
    return {};
  }
  if (kind === "alacritty") {
    await exec("/usr/bin/open", ["-na", appTarget, "--args", "-e", binary, ...sessionArgs]);
    return {};
  }
  if (kind === "wezterm") {
    const executable = wezTermExecutable(application);
    if (executable) {
      const placement = await wezTermPlacement(executable, options);
      const paneId = await tryExecCapture(
        executable,
        ["cli", "spawn", ...placement, "--", binary, ...sessionArgs],
        750,
      );
      if (paneId && /^\d+$/.test(paneId)) {
        await bringTerminalToFront();
        return { wezTermPaneId: paneId };
      }
    }
    await exec("/usr/bin/open", ["-na", appTarget, "--args", "start", "--", binary, ...sessionArgs]);
    return {};
  }
  if (kind === "kitty") {
    const kittyExecutable = application?.path ? join(application.path, "Contents", "MacOS", "kitty") : undefined;
    if (kittyExecutable) await spawnDetached(kittyExecutable, [binary, ...sessionArgs]);
    else await exec("/usr/bin/open", ["-na", appTarget, "--args", binary, ...sessionArgs]);
    return {};
  }
  if (kind === "warp") {
    await launchWarp(appTarget, command);
    return {};
  }
  await exec("/usr/bin/open", ["-na", appTarget, "--args", "-e", binary, ...sessionArgs]);
  return {};
}
