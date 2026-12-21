import { isLocalServer, runningApps } from "../lib/osaurus";
import { openOsaurus, waitForServer } from "../lib/server-toast";

// Osaurus serves while its app is open, so starting the server means opening the app. An app that is
// open but not serving would have to be quit and relaunched; that's restart-server, which asks first.
export default async function tool() {
  if (!isLocalServer()) throw new Error("The server is on another Mac, so it can't be started from here.");
  if (await waitForServer(0)) return { running: true };
  if ((await runningApps()).length > 0)
    return {
      running: false,
      message: "Osaurus is open but its server isn't answering. Use restart-server to quit and reopen it.",
    };
  const running = await openOsaurus();
  return running ? { running: true } : { running: false, message: "Osaurus opened but its server didn't answer yet" };
}
