import { Tool } from "@raycast/api";
import { assertLocalServer, quitApp, serverApp } from "../lib/osaurus";

// Osaurus has no way to stop only its server, so stopping it quits the app.
export const confirmation: Tool.Confirmation<Record<string, never>> = async () => ({
  message: "Quit Osaurus? Its server stops, and any chat in progress is interrupted.",
});

export default async function tool() {
  assertLocalServer("stopped");
  const app = await serverApp();
  if (!app) return { running: false, message: "No Osaurus app on this Mac is serving" };
  await quitApp(app);
  return { running: false };
}
