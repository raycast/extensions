import { Tool } from "@raycast/api";
import { isLocalServer, quitApp, serverApp } from "../lib/osaurus";

// Osaurus has no way to stop only its server, so stopping it quits the app.
export const confirmation: Tool.Confirmation<Record<string, never>> = async () => ({
  message: "Quit Osaurus? Its server stops, and any chat in progress is interrupted.",
});

export default async function tool() {
  if (!isLocalServer()) throw new Error("The server is on another Mac, so it can't be stopped from here.");
  const app = await serverApp();
  if (!app) return { running: false, message: "No Osaurus app on this Mac is serving" };
  await quitApp(app);
  return { running: false };
}
