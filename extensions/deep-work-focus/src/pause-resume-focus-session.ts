import { environment, showHUD, showToast, Toast } from "@raycast/api";
import { formatFailureMessage, inspectSession, sendControl } from "./lib/ipc.ts";
import { drainLocalEventsSilently, refreshMenuBar } from "./ui/raycast.ts";

export default async function PauseResumeFocusSessionCommand() {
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

  // Convert toggle to explicit target op before sending
  const targetOp = snapshot.state.phase === "paused" ? "resume" : "pause";
  const outcome = await sendControl(environment.supportPath, snapshot.state.id, { op: targetOp });

  if (outcome.status === "acked") {
    if (outcome.ack.ok) {
      await drainLocalEventsSilently();
      await refreshMenuBar();
      await showHUD(outcome.ack.state.phase === "paused" ? "Focus session paused" : "Focus session resumed");
      return;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: `Could Not ${targetOp === "pause" ? "Pause" : "Resume"} Session`,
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
