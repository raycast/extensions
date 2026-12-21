import { open, Tool } from "@raycast/api";
import { isLocalServer, quitApp, serverApp } from "../lib/osaurus";
import { waitForServer } from "../lib/server-toast";

// The only reliable restart is quitting the app and opening it again.
export const confirmation: Tool.Confirmation<Record<string, never>> = async () => ({
  message: "Restart Osaurus? Any chat in progress is interrupted.",
});

export default async function tool() {
  if (!isLocalServer()) throw new Error("The server is on another Mac, so it can't be restarted from here.");
  const app = await serverApp();
  if (!app) throw new Error("No Osaurus app on this Mac is serving. Use start-server instead.");
  // Reopen the same build that was serving, even when a stable and a Beta build are both installed.
  await quitApp(app);
  await open(app);
  return (await waitForServer())
    ? { running: true }
    : { running: false, message: "Osaurus reopened but its server didn't answer yet" };
}
