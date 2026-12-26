import { closeMainWindow, open, showToast, Toast } from "@raycast/api";
import { setTimeout as sleep } from "node:timers/promises";
import { openRexApp, REX_BUNDLE_ID, script, thisMacsApp } from "./rex";

// How long an app that was just launched gets to connect
const LAUNCH_MS = 10000;

/** What assets/open.lua opens: see its arguments there */
export type Target = {
  session_id?: string;
  window_id?: string;
  block_id?: string;
  tab?: boolean;
  path?: string;
  command?: string;
  before?: string;
  label?: string;
};
type Opened = {
  session_id: string;
  window_id?: string;
  app: boolean;
  switched: boolean;
  remote_control_off?: boolean;
  error?: string;
};

/**
 * Opens the target on its host and shows it in this Mac's Rex app, launching the app if needed.
 * done runs once the target is open, and the result says whether it opened.
 */
export async function reveal(name: string, host: string, target: Target, done?: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Opening ${name}` });
  let created = false;
  try {
    // Without this Mac's server, a host still tells this Mac's app by where it connects from
    const app = () => thisMacsApp().catch(() => undefined);
    const attempt = async (target: Target) =>
      script<Opened>(host, "open.lua", { ...target, app_label: host ? (await app())?.label : undefined });
    // An app that was already running and still isn't connected to the host won't be by waiting
    const running = await app();
    let opened = await attempt(target);
    done?.();
    created = true;
    await openRexApp();
    // An app that was just launched takes a moment to connect, to this Mac's server first. An app
    // that was connected but had no window open couldn't show the target, and has just reopened one.
    const retry = () => (opened.app ? !opened.switched && !opened.remote_control_off : !running);
    const deadline = Date.now() + LAUNCH_MS;
    while (retry() && Date.now() < deadline) {
      await sleep(250);
      // Going to the tab the first attempt made (or just the session) never makes another tab
      if (await app())
        opened = await attempt({ session_id: opened.session_id, window_id: opened.window_id, tab: false });
    }
    if (opened.switched) {
      await toast.hide();
      await closeMainWindow({ clearRootSearch: true });
    } else if (opened.remote_control_off) {
      // Without Remote Control, a session link still switches the app; the tab was focused above
      await open(`rex://session/${opened.session_id}`, REX_BUNDLE_ID);
      await toast.hide();
      await closeMainWindow({ clearRootSearch: true });
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = `Opened ${name}, but Couldn't Switch to It`;
      toast.message = opened.error ?? `The Rex app on this Mac isn't connected to ${host || "its server"}.`;
    }
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't Open ${name}`;
    toast.message = error instanceof Error ? error.message : String(error);
  }
  return created;
}
