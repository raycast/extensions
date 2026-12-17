import { Detail, ActionPanel, Action, showToast, Toast } from "@raycast/api";
import { getSessions, saveSessions } from "./storage";
import { toggleBreak } from "./tracking";
import { getActiveSession } from "./utils";

export default function Command() {
  const toggle = async () => {
    const sessions = await getSessions();
    const active = getActiveSession(sessions);
    if (!active) {
      await showToast(Toast.Style.Failure, "No active session to pause/resume");
      return;
    }
    const message = toggleBreak(active);
    await saveSessions(sessions);
    await showToast(Toast.Style.Success, message);
  };

  return (
    <Detail
      markdown={`# Pause / Resume

Toggle pause for the active session.`}
      actions={
        <ActionPanel>
          <Action title="Toggle Pause" onAction={toggle} />
        </ActionPanel>
      }
    />
  );
}
