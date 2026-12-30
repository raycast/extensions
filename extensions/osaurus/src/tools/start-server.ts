import { Tool } from "@raycast/api";
import { assertLocalServer, isLocalServer, runningApps } from "../lib/osaurus";
import { openOsaurus, waitForServer } from "../lib/server-toast";

// Asks only when the tool would open Osaurus: not for a remote server, one already answering, or an
// app open with its server stopped, which the tool hands to restart-server.
export const confirmation: Tool.Confirmation<Record<string, never>> = async () =>
  !isLocalServer() || (await waitForServer(0)) || (await runningApps()).length > 0
    ? undefined
    : { message: "Open Osaurus to start its server?" };

export default async function tool() {
  assertLocalServer("started");
  if (await waitForServer(0)) return { running: true };
  if ((await runningApps()).length > 0)
    return {
      running: false,
      message: "Osaurus is open but its server isn't answering. Use restart-server to quit and reopen it.",
    };
  const running = await openOsaurus();
  return running ? { running: true } : { running: false, message: "Osaurus opened but its server didn't answer yet" };
}
