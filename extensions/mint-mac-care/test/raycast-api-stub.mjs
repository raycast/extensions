// What `recent-store.ts` and Get Back Space take from @raycast/api, for a test that runs them: Raycast's Cache as an
// in-memory map per namespace, the extension's support folder as a fresh folder under TMPDIR, and toasts recorded. Only the test that registers
// `raycast-api-hook.mjs` loads it; nothing here decides what the extension does.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const namespaces = new Map();

export class Cache {
  constructor(options = {}) {
    const name = options.namespace ?? "";
    if (!namespaces.has(name)) namespaces.set(name, new Map());
    this.values = namespaces.get(name);
  }
  get(key) {
    return this.values.get(key);
  }
  set(key, value) {
    this.values.set(key, value);
  }
  remove(key) {
    return this.values.delete(key);
  }
  has(key) {
    return this.values.has(key);
  }
  clear() {
    this.values.clear();
  }
}

export const environment = {
  supportPath: mkdtempSync(join(tmpdir(), "mint-raycast-support-")),
  /** The command this process serves (`command-name.ts`); a test sets it before it imports the command. */
  entryPointName: undefined,
};

// Raycast's feedback, recorded for a command with no view (Get Back Space, round 13): every toast as it is shown and
// each change made to it after, and each command it launched. A test reads `shown` and clears it with `reset`.
export const shown = { toasts: [], launches: [], launchFails: false, huds: [] };

// What reaches the person (round 15, VM walk 6 F2 and F3), as Raycast 2.13.1's runtime sends it
// (`api/node_modules/@raycast/api/index.js`, `Toast`): each change to a toast is its own request ("updateToast") with
// the toast as it was at that change, sent once the request before it was answered, and not waited for; `show()` sends
// the whole toast ("showToast") and is waited for; `showToast()` is a new toast and its `show()`. The host answers each
// request after `latencyMs`. When the command ends (`endCommand`), nothing still queued is sent, and an animated toast
// goes with it (Hypothesis, W3 steps 6–7: "Deleting · 0 of 21" went with no words). While Raycast's window is closed, a
// toast sent whole that is not animated shows as a HUD (Raycast's docs: "`showToast()` will fallback to `showHUD()` if
// the Raycast window is closed"); a change to a toast shows nothing (Hypothesis, W3 H1). `showHUD` shows its title and
// closes the window (`@raycast/api` types). `screen` is what was seen, in order.
export const host = { windowOpen: true, latencyMs: 0, ended: false, screen: [] };

function deliver(name, options) {
  if (host.ended) return;
  if (name === "showHUD") {
    host.screen.push({ kind: "hud", title: options.title });
    host.windowOpen = false;
    return;
  }
  if (name === "hideToast") {
    if (host.windowOpen) host.screen.push({ kind: "none" });
    return;
  }
  if (!host.windowOpen) {
    if (name === "showToast" && options.style !== Toast.Style.Animated) host.screen.push({ kind: "hud", title: options.title });
    return;
  }
  host.screen.push({
    kind: "toast",
    style: options.style,
    title: options.title,
    message: options.message,
    primaryAction: options.primaryAction?.title,
  });
}

const answered = () => new Promise((resolve) => setTimeout(resolve, host.latencyMs));

/** Raycast ends the command (a command with no view, once its function returned). */
export function endCommand() {
  const last = host.screen.at(-1);
  if (!host.ended && last?.kind === "toast" && last.style === Toast.Style.Animated) host.screen.push({ kind: "none" });
  host.ended = true;
}

export class Toast {
  static Style = { Success: "SUCCESS", Failure: "FAILURE", Animated: "ANIMATED" };
  constructor(options) {
    this.states = [];
    this.current = { style: options.style ?? Toast.Style.Success, title: options.title, message: options.message };
    this.action = options.primaryAction;
    this.hidden = false;
    this.pending = Promise.resolve();
    this.states.push({ ...this.current });
  }
  request(name) {
    const options = { ...this.current, primaryAction: this.action };
    const sent = this.pending.then(async () => {
      if (host.ended) return;
      deliver(name, options);
      await answered();
    });
    this.pending = sent.catch(() => undefined);
    return sent;
  }
  change(field, value) {
    this.current = { ...this.current, [field]: value };
    this.states.push({ ...this.current });
    void this.request("updateToast");
  }
  get style() {
    return this.current.style;
  }
  set style(value) {
    this.change("style", value);
  }
  get title() {
    return this.current.title;
  }
  set title(value) {
    this.change("title", value);
  }
  get message() {
    return this.current.message;
  }
  set message(value) {
    this.change("message", value);
  }
  get primaryAction() {
    return this.action;
  }
  set primaryAction(value) {
    this.action = value;
    void this.request("updateToast");
  }
  async show() {
    this.hidden = false;
    await this.request("showToast");
  }
  async hide() {
    this.hidden = true;
    await this.request("hideToast");
  }
}

export async function showToast(options) {
  const toast = new Toast(options);
  shown.toasts.push(toast);
  await toast.show();
  return toast;
}

export async function showHUD(title) {
  shown.huds.push(title);
  if (host.ended) return;
  deliver("showHUD", { title });
  await answered();
}

export const LaunchType = { UserInitiated: "userInitiated", Background: "background" };

export async function launchCommand(options) {
  shown.launches.push(options);
  if (shown.launchFails) throw new Error("This command could not be launched.");
}

export function reset() {
  shown.toasts.length = 0;
  shown.launches.length = 0;
  shown.launchFails = false;
  shown.huds.length = 0;
  host.windowOpen = true;
  host.latencyMs = 0;
  host.ended = false;
  host.screen.length = 0;
}
