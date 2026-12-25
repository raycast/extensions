import { environment, showHUD } from "@raycast/api";
import { formatFailureMessage, inspectSession, sendControl } from "./lib/ipc.ts";
import { runWithHUD, drainLocalEventsSilently, refreshMenuBar } from "./ui/raycast.ts";

export default async function CompleteFocusSessionCommand() {
  await runWithHUD(async () => {
    await drainLocalEventsSilently();
    const snapshot = inspectSession(environment.supportPath);

    if (!snapshot.active || !snapshot.state) {
      await showHUD("No active session");
      return;
    }

    if (snapshot.needsRecovery) {
      await showHUD("Run “Start Focus Session” to recover the active session.");
      return;
    }

    const outcome = await sendControl(environment.supportPath, snapshot.state.id, { op: "complete" });
    if (outcome.status === "acked") {
      if (outcome.ack.ok) {
        await drainLocalEventsSilently();
        await refreshMenuBar();
        await showHUD("Focus session completed");
        return;
      }
      await showHUD(formatFailureMessage(outcome.ack.error));
      return;
    }

    await showHUD("Timed out waiting for daemon confirmation. Check Menu Bar Focus Timer before retrying.");
  });
}
