import { open, Tool } from "@raycast/api";
import { assertLocalServer, quitApp, serverApp } from "../lib/osaurus";
import { openOsaurus, waitForServer } from "../lib/server-toast";

// The only reliable restart is quitting the app and opening it again.
export const confirmation: Tool.Confirmation<Record<string, never>> = async () => ({
  message: "Restart Osaurus? Any chat in progress is interrupted.",
});

export default async function tool() {
  assertLocalServer("restarted");
  const app = await serverApp();
  // Nothing serving: openOsaurus relaunches an app that is open with its server stopped, or opens one.
  if (!app)
    return (await openOsaurus())
      ? { running: true }
      : { running: false, message: "Osaurus reopened but its server didn't answer yet" };
  await quitApp(app);
  await open(app);
  return (await waitForServer())
    ? { running: true }
    : { running: false, message: "Osaurus reopened but its server didn't answer yet" };
}
