import { assertLocalServer, runningApps } from "../lib/osaurus";
import { openOsaurus, waitForServer } from "../lib/server-toast";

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
