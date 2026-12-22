import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { startCounting, Status, stopCounting } from "./counter";

export const SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent";

const PRIVACY =
  "It stores how often you press each key per day, never the order, any text or which app you were in. " +
  "Everything stays on this Mac: macOS blocks the counter from using the network.";

/** What to tell someone whose keys aren't being counted. */
export function setupMessage(status?: Status) {
  switch (status?.state) {
    case "off":
      return {
        title: "Start Counting Your Keys",
        description: `A small counter runs in the background while Raycast is open. ${PRIVACY}`,
      };
    case "needs-permission":
      return {
        title: "One Permission to Go",
        description:
          "Turn on Raycast in System Settings > Privacy & Security > Input Monitoring, then open this command again.",
      };
    case "problem":
      return { title: "The Counter Isn't Running", description: status.detail };
  }
}

async function start(onDone: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Starting the counter" });
  try {
    const status = await startCounting();
    if (status.state === "problem") throw new Error(status.detail);
    toast.style = Toast.Style.Success;
    toast.title = status.state === "ok" ? "Counting your keys" : "Allow Raycast when macOS asks";
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't start the counter" });
  }
  onDone();
}

async function stop(onDone: () => void) {
  const sure = await confirmAlert({
    title: "Stop counting?",
    message: "This stops the background counter. Your counts and reports stay on this Mac.",
    icon: { source: Icon.Stop, tintColor: Color.Red },
    primaryAction: { title: "Stop Counting", style: Alert.ActionStyle.Destructive },
  });
  if (!sure) return;
  try {
    await stopCounting();
    await showToast({ style: Toast.Style.Success, title: "Counting stopped" });
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't stop the counter" });
  }
  onDone();
}

/** The step that gets counting going, if there is one. Goes first in an action panel. */
export function SetupAction({ status, onDone }: { status?: Status; onDone: () => void }) {
  if (!status || status.state === "ok") return null;
  if (status.state === "needs-permission")
    return <Action.Open title="Open Input Monitoring Settings" icon={Icon.Gear} target={SETTINGS} />;
  return (
    <Action
      title={status.state === "off" ? "Start Counting" : "Restart the Counter"}
      icon={Icon.Play}
      onAction={() => start(onDone)}
    />
  );
}

export function StopAction({ status, onDone }: { status?: Status; onDone: () => void }) {
  if (!status || status.state === "off") return null;
  return (
    <ActionPanel.Section title="Counter">
      <Action title="Stop Counting" icon={Icon.Stop} style={Action.Style.Destructive} onAction={() => stop(onDone)} />
    </ActionPanel.Section>
  );
}
