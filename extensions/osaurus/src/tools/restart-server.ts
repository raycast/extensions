import { open, Tool } from "@raycast/api";
import { assertLocalServer, quitApp, serverApp } from "../lib/osaurus";
import { waitForServer } from "../lib/server-toast";

// The only reliable restart is quitting the app and opening it again.
export const confirmation: Tool.Confirmation<Record<string, never>> = async () => ({
  message: "Restart Osaurus? Any chat in progress is interrupted.",
});

export default async function tool() {
  assertLocalServer("restarted");
  const app = await serverApp();
  if (!app) throw new Error("No Osaurus app on this Mac is serving. Use start-server instead.");
  await quitApp(app);
  await open(app);
  return (await waitForServer())
    ? { running: true }
    : { running: false, message: "Osaurus reopened but its server didn't answer yet" };
}
