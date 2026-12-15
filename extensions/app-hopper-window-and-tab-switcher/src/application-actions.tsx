import { Action, Alert, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useRef } from "react";
import { runApplicationAction, type ApplicationAction, type RunningAppMetadata } from "./windows";

function confirmQuit(name: string, count: number, force: boolean) {
  const verb = force ? "Force Quit" : "Quit";
  const target = count > 1 ? `All ${count} Instances of ${name}` : name;
  return confirmAlert({
    title: `${verb} ${target}?`,
    message: force
      ? "Unsaved changes may be lost."
      : "This will ask each running instance to close all of its windows.",
    primaryAction: { title: count > 1 ? `${verb} All` : verb, style: Alert.ActionStyle.Destructive },
  });
}

export function ApplicationActions({
  name,
  instances,
  onRefresh,
}: {
  name: string;
  instances: RunningAppMetadata[];
  onRefresh: () => void;
}) {
  const busy = useRef(false);

  async function perform(action: ApplicationAction) {
    if (busy.current) return;
    busy.current = true;
    try {
      if (action === "force-quit" || (action === "quit" && instances.length > 1)) {
        if (!(await confirmQuit(name, instances.length, action === "force-quit"))) return;
      }
      const result = await runApplicationAction(action, instances).finally(onRefresh);
      if (result === "pending") {
        await showToast({
          style: Toast.Style.Failure,
          title: `${name} is still running`,
          message: action === "quit" ? "Check the app for a save or confirmation dialog." : "Try again in a moment.",
        });
      } else {
        await showToast({
          style: Toast.Style.Success,
          title: result === "hidden" ? `${name} is hidden` : `${name} has quit`,
        });
      }
    } catch (error) {
      const verb = action === "force-quit" ? "force quit" : action;
      await showFailureToast(error, { title: `Unable to ${verb} ${name}` });
    } finally {
      busy.current = false;
    }
  }

  return (
    <>
      <Action
        title="Hide Application"
        icon={Icon.EyeDisabled}
        shortcut={{ modifiers: ["cmd"], key: "h" }}
        onAction={() => perform("hide")}
      />
      <Action
        title="Quit Application"
        icon={Icon.XMarkCircle}
        style={Action.Style.Destructive}
        shortcut={{ modifiers: ["ctrl", "shift"], key: "q" }}
        onAction={() => perform("quit")}
      />
      <Action
        title="Force Quit Application"
        icon={Icon.XMarkCircle}
        style={Action.Style.Destructive}
        shortcut={{ modifiers: ["ctrl", "opt", "shift"], key: "q" }}
        onAction={() => perform("force-quit")}
      />
    </>
  );
}
