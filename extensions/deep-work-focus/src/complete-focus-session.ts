import { environment, showHUD, showToast, Toast } from "@raycast/api";
import { formatFailureMessage, inspectSession, sendControl } from "./lib/ipc.ts";
import { drainLocalEventsSilently, refreshMenuBar } from "./ui/raycast.ts";

export default async function CompleteFocusSessionCommand() {
  await drainLocalEventsSilently();
  const snapshot = inspectSession(environment.supportPath);

  if (!snapshot.active || !snapshot.state) {
    await showHUD("No active session");
    return;
  }

  if (snapshot.needsRecovery) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Deep Work Focus Daemon Unresponsive",
      message: "Run “Start Focus Session” to recover the active session.",
    });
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
    await showToast({
      style: Toast.Style.Failure,
      title: "Could Not Complete Session",
      message: formatFailureMessage(outcome.ack.error),
    });
    return;
  }

  await showToast({
    style: Toast.Style.Failure,
    title: "Uncertain Outcome",
    message: "Timed out waiting for daemon confirmation. Check Menu Bar Focus Timer before retrying.",
  });
}
