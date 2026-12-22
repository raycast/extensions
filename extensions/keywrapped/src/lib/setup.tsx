import { Action, ActionPanel, Alert, Color, confirmAlert, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { startCounting, stopCounting, updateAvailable } from "./counter";
import { Health } from "./data";

export const SETTINGS = "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent";

export const PRIVACY =
  "It stores how often you press each key per day, never the order, any text or which app you were in. " +
  "Everything stays on this Mac: macOS blocks the counter from using the network.";

export function setupMessage({ state, detail }: { state: Health; detail: string }) {
  switch (state) {
    case "off":
      return { title: "Start Counting Your Keys", description: `A small counter runs in the background. ${PRIVACY}` };
    case "needs-permission":
      return {
        title: "One Permission to Go",
        description:
          "Turn on Keywrapped in System Settings > Privacy & Security > Input Monitoring. Counting then starts by itself.",
      };
    case "problem":
      return { title: "The Counter Has Stopped", description: detail };
    case "ok":
      return undefined;
  }
}

async function start(onDone: () => void) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Setting up the counter" });
  try {
    await startCounting();
    toast.style = Toast.Style.Success;
    toast.title = "Allow Keywrapped when macOS asks";
    onDone();
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't start the counter" });
  }
}

async function stop(onDone: () => void) {
  const sure = await confirmAlert({
    title: "Stop counting?",
    message: "This removes the background counter. Your counts and reports stay on this Mac.",
    icon: { source: Icon.Stop, tintColor: Color.Red },
    primaryAction: { title: "Stop Counting", style: Alert.ActionStyle.Destructive },
  });
  if (!sure) return;
  try {
    await stopCounting();
    await showToast({ style: Toast.Style.Success, title: "Counting stopped" });
    onDone();
  } catch (e) {
    await showFailureToast(e, { title: "Couldn't stop the counter" });
  }
}

/** The step that gets counting going, if there is one. Goes first in an action panel. */
export function SetupAction({ state, onDone }: { state: Health; onDone: () => void }) {
  if (state === "needs-permission")
    return <Action.Open title="Open Input Monitoring Settings" icon={Icon.Gear} target={SETTINGS} />;
  if (state === "ok") return null;
  return (
    <Action
      title={state === "off" ? "Start Counting" : "Restart the Counter"}
      icon={Icon.Play}
      onAction={() => start(onDone)}
    />
  );
}

export function CounterActions({ state, onDone }: { state: Health; onDone: () => void }) {
  if (state === "off") return null;
  return (
    <ActionPanel.Section title="Counter">
      {updateAvailable() && <Action title="Update Counter" icon={Icon.Download} onAction={() => start(onDone)} />}
      <Action title="Stop Counting" icon={Icon.Stop} style={Action.Style.Destructive} onAction={() => stop(onDone)} />
    </ActionPanel.Section>
  );
}
