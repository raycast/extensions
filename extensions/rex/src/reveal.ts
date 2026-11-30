import { closeMainWindow, open, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { rexApp } from "./rex";

const REMOTE_CONTROL =
  "https://www.superlogical.com/rex/docs/reference/mac-settings#setting-client-info-remote-control";

// Runs an action that opens something in Rex, then brings Rex to the front
export async function reveal(name: string, action: () => Promise<{ switched: boolean }>, done?: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Opening ${name}` });
  try {
    const result = await action();
    done?.();
    const app = rexApp();
    execFile("/usr/bin/open", app ? [app] : ["-b", "com.superlogical.rex"]);
    if (result.switched) {
      await toast.hide();
      await closeMainWindow({ clearRootSearch: true });
    } else {
      toast.style = Toast.Style.Success;
      toast.title = `Opened ${name}`;
      toast.message = "Turn on Remote Control in Rex › Settings › General to switch to it automatically.";
      toast.primaryAction = { title: "How to Turn On", onAction: () => open(REMOTE_CONTROL) };
    }
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `Couldn't open ${name}`;
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
