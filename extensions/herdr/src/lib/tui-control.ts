import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { getMachines, resolveHerdrBinary } from "./herdr";
import {
  buildKittyFocusWindowArgs,
  buildKittyGetTextArgs,
  buildKittySendKeyArgs,
  buildKittySendTextArgs,
  discoverKittySockets,
  findKittyWindowForPid,
  parseKittyLs,
  type KittyWindow,
} from "./kitty-control";
import {
  kittyKeySequence,
  navigatorMovement,
  navigatorSearchFocused,
  navigatorShowsQuery,
  parseHerdrKeys,
  parseNavigatorScreen,
} from "./herdr-navigator";
import { lookupHerdrLocalClients } from "./process-lookup";
import type { HerdrTarget } from "./types";

const FAST_TIMEOUT_MS = 1_500;
const PROCESS_LOOKUP_TIMEOUT_MS = 750;
const NAVIGATOR_TIMEOUT_MS = 1_500;
const ENDPOINT_VERIFY_WINDOW_MS = 2_000;

type Capture = (path: string, args: string[], timeout: number) => Promise<string>;

function execCapture(path: string, args: string[], timeout: number): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(path, args, { timeout, encoding: "utf8" }, (error, stdout) =>
      error ? reject(error) : resolve(stdout.trim()),
    );
  });
}

async function tryCaptureWith(
  capture: Capture,
  path: string,
  args: string[],
  timeout: number,
): Promise<string | undefined> {
  try {
    return await capture(path, args, timeout);
  } catch {
    return undefined;
  }
}

async function tryCapture(path: string, args: string[], timeout: number): Promise<string | undefined> {
  return tryCaptureWith(execCapture, path, args, timeout);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function kittyExecutable(applicationPath: string): string {
  return join(applicationPath, "Contents", "MacOS", "kitty");
}

export function configPath(): string {
  return join(homedir(), ".config", "herdr", "config.toml");
}

export async function readKittyGoto(path: string): Promise<string[] | undefined> {
  let toml: string;
  try {
    toml = await readFile(path, "utf8");
  } catch {
    toml = "";
  }
  const keys = parseHerdrKeys(toml);
  return kittyKeySequence(keys.goto, keys.prefix);
}

/** Local multi-machine TUIs are plain `herdr` processes, not remote attaches. */
export async function findLocalTuiClients(binary: string): Promise<{ pid: string; tty: string }[] | undefined> {
  const clients = await lookupHerdrLocalClients(binary, PROCESS_LOOKUP_TIMEOUT_MS);
  if (clients === undefined) return undefined;
  return clients.map(({ pid, tty }) => ({ pid, tty }));
}

export function matchKittyTui(
  windows: KittyWindow[],
  clientPids: string[],
): { window: KittyWindow; pid: string } | undefined {
  for (const pid of clientPids) {
    const window = findKittyWindowForPid(windows, pid);
    if (window) return { window, pid };
  }
  return undefined;
}

export interface KittyTui {
  socket: string;
  window: KittyWindow;
}

export interface EndpointSwitchOptions {
  target: HerdrTarget;
  /** Overrides for tests. */
  kittyPath?: string;
  configPath?: string;
  sockets?: string[];
  /** A TUI the caller already located. */
  tui?: KittyTui;
  capture?: Capture;
}

export type EndpointSwitchResult =
  /** No local multi-machine TUI was found. */
  | "not-needed"
  /** The TUI is now showing the target endpoint. */
  | "switched"
  /** A TUI exists, but the endpoint could not be switched. */
  | "unavailable";

/**
 * Locate a local multi-machine TUI running in kitty. A plain `herdr` process
 * owns the saved-endpoint catalog and chooses which endpoint is on screen.
 */
export async function findKittyTui(
  kittyPath: string,
  clients: { pid: string; tty: string }[],
  sockets?: string[],
  capture: Capture = execCapture,
): Promise<KittyTui | undefined> {
  const candidates = sockets ?? (await discoverKittySockets());
  for (const socket of candidates) {
    const listing = await tryCaptureWith(capture, kittyPath, ["@", "--to", `unix:${socket}`, "ls"], FAST_TIMEOUT_MS);
    if (listing === undefined) continue;
    const windows = parseKittyLs(listing);
    if (windows.length === 0) continue;
    const match = matchKittyTui(
      windows,
      clients.map((client) => client.pid),
    );
    if (!match) continue;
    return {
      socket,
      window: match.window,
    };
  }
  return undefined;
}

async function readScreen(capture: Capture, kittyPath: string, tui: KittyTui): Promise<string | undefined> {
  return tryCaptureWith(capture, kittyPath, buildKittyGetTextArgs(tui.socket, tui.window.id), FAST_TIMEOUT_MS);
}

async function sendKeys(capture: Capture, kittyPath: string, tui: KittyTui, keys: string[]): Promise<boolean> {
  // kitty sends every key in one invocation as a single chord (press all, then
  // release in reverse). Herdr's prefix binding needs separate key events.
  for (const key of keys) {
    const sent = await tryCaptureWith(
      capture,
      kittyPath,
      buildKittySendKeyArgs(tui.socket, tui.window.id, [key]),
      FAST_TIMEOUT_MS,
    );
    if (sent === undefined) return false;
  }
  return true;
}

async function sendText(capture: Capture, kittyPath: string, tui: KittyTui, text: string): Promise<boolean> {
  return (
    (await tryCaptureWith(
      capture,
      kittyPath,
      buildKittySendTextArgs(tui.socket, tui.window.id, text),
      FAST_TIMEOUT_MS,
    )) !== undefined
  );
}

async function waitForNavigator(
  capture: Capture,
  kittyPath: string,
  tui: KittyTui,
  label: string,
): Promise<ReturnType<typeof parseNavigatorScreen> | undefined> {
  const deadline = Date.now() + NAVIGATOR_TIMEOUT_MS;
  for (;;) {
    const screen = await readScreen(capture, kittyPath, tui);
    if (screen !== undefined && navigatorShowsQuery(screen, label)) {
      const model = parseNavigatorScreen(screen, label);
      if (model.targetIndex !== undefined) return model;
    }
    if (Date.now() >= deadline) return undefined;
    await delay(50);
  }
}

/**
 * Open Herdr's navigator, avoiding Escape in the common case. Escape is a
 * fallback for a modal/overlay that swallowed the configured goto binding.
 */
async function openNavigator(capture: Capture, kittyPath: string, tui: KittyTui, goto: string[]): Promise<boolean> {
  const alreadyOpen = await readScreen(capture, kittyPath, tui);
  if (alreadyOpen?.includes(" Go to ")) {
    // A previous navigator can be reused; clear its search/query first.
    if (!(await sendKeys(capture, kittyPath, tui, ["escape"]))) return false;
    if (navigatorSearchFocused(alreadyOpen)) {
      if (!(await sendKeys(capture, kittyPath, tui, ["escape"]))) return false;
    }
  }

  const attempt = async () => {
    if (!(await sendKeys(capture, kittyPath, tui, goto))) return false;
    const screen = await readScreen(capture, kittyPath, tui);
    return screen?.includes(" Go to ") ?? false;
  };

  if (await attempt()) return true;
  // Some other overlay may own the keyboard. Clear it and try once more.
  if (!(await sendKeys(capture, kittyPath, tui, ["escape"]))) return false;
  return attempt();
}

/**
 * Activate `target` in the existing multi-machine TUI through Herdr's own
 * navigator. kitty remote control targets the exact Herdr window without macOS
 * input events or focus stealing. There is no public endpoint-switch API.
 *
 * The caller focuses the target server before calling. After this returns
 * `switched`, the caller replays that focus so the newly visible endpoint
 * selects the target pane/workspace.
 */
export async function activateEndpointInExistingTui(options: EndpointSwitchOptions): Promise<EndpointSwitchResult> {
  const capture = options.capture ?? execCapture;
  const kittyPath = options.kittyPath;
  if (!kittyPath) return "unavailable";

  let tui = options.tui;
  if (!tui) {
    const binary = await resolveHerdrBinary();
    const clients = await findLocalTuiClients(binary);
    if (clients === undefined || clients.length === 0) return "not-needed";
    tui = await findKittyTui(kittyPath, clients, options.sockets, capture);
    if (!tui) return "unavailable";
  }

  // With no saved machines there is no endpoint to switch, and Herdr does not
  // render machine rows at all. Avoid opening the navigator in that case.
  let machines;
  try {
    machines = await getMachines();
  } catch {
    // Older Herdr has no machine command; there is no endpoint to switch.
    return "not-needed";
  }
  if (machines.length === 0) return "not-needed";

  const targetEndpointId = options.target.kind === "local" ? "local" : options.target.machineId;
  const goto = await readKittyGoto(options.configPath ?? configPath());
  if (!goto) return "unavailable";
  const targetLabel = (options.target.kind === "local" ? "Local" : options.target.label).trim();
  if (!targetLabel) return "unavailable";

  let opened = false;
  let accepted = false;
  try {
    if (!(await openNavigator(capture, kittyPath, tui, goto))) return "unavailable";
    opened = true;

    if (!(await sendText(capture, kittyPath, tui, "/"))) return "unavailable";
    const searchScreen = await readScreen(capture, kittyPath, tui);
    if (searchScreen === undefined || !navigatorSearchFocused(searchScreen)) return "unavailable";

    if (!(await sendText(capture, kittyPath, tui, targetLabel))) return "unavailable";
    const model = await waitForNavigator(capture, kittyPath, tui, targetLabel);
    if (!model) return "unavailable";
    const movement = navigatorMovement(model);
    if (!movement) return "unavailable";

    if (movement.count > 0) {
      const key = movement.direction === "down" ? "down" : "up";
      if (
        !(await sendKeys(
          capture,
          kittyPath,
          tui,
          Array.from({ length: movement.count }, () => key),
        ))
      ) {
        return "unavailable";
      }
    }
    if (!(await sendKeys(capture, kittyPath, tui, ["enter"]))) return "unavailable";
    accepted = true;
  } finally {
    if (opened && !accepted) {
      // Leave the TUI as we found it: first Escape leaves search, the second
      // closes the navigator.
      await sendKeys(capture, kittyPath, tui, ["escape"]);
      await sendKeys(capture, kittyPath, tui, ["escape"]);
    }
  }

  return (await verifyEndpointSelection(capture, targetEndpointId)) ? "switched" : "unavailable";
}

/** Wait for the TUI's event loop to persist the endpoint it just activated. */
async function verifyEndpointSelection(capture: Capture, endpointId: string): Promise<boolean> {
  const binary = await resolveHerdrBinary();
  const deadline = Date.now() + ENDPOINT_VERIFY_WINDOW_MS;
  for (;;) {
    const output = await tryCaptureWith(capture, binary, ["machine", "list", "--json"], FAST_TIMEOUT_MS);
    if (output) {
      try {
        const rows = JSON.parse(output) as Array<{ id: string; selected?: boolean }>;
        if (rows.some((row) => row.selected && row.id === endpointId)) return true;
        if (endpointId === "local" && rows.every((row) => !row.selected)) return true;
      } catch {
        // Keep polling until the TUI persists its selection.
      }
    }
    if (Date.now() >= deadline) return false;
    await delay(50);
  }
}

/** Bring the kitty window containing the TUI to the front after the switch. */
export async function focusKittyWindow(kittyPath: string, socket: string, windowId: number): Promise<boolean> {
  return (await tryCapture(kittyPath, buildKittyFocusWindowArgs(socket, windowId), FAST_TIMEOUT_MS)) !== undefined;
}
