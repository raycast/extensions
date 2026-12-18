// The Dashboard's action that picks the machine the Live Stats widget shows. Raycast only: Tinycast has no widgets.
import { Action, Icon, Toast, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { shortName } from "../core/widget-data";
import { isBackgroundOff } from "../store/background";
import { latest } from "../store/readings";
import { THIS_MAC, setWidgetMachine, widgetMachine } from "../store/widget-machine";
import { IS_TINYCAST } from "./launcher";
import { type MachineRef, nameOf } from "./use-machine";

export type Pinned = { id?: string; pin: (machine: MachineRef) => Promise<void> };

/** The machine in the widget now, and how to change it. */
export function usePinned(): Pinned {
  const [id, setId] = useState<string>();
  useEffect(() => {
    if (!IS_TINYCAST) widgetMachine().then((m) => setId(m.id));
  }, []);
  const pin = async (machine: MachineRef) => {
    const next = machine === "local" ? THIS_MAC.id : machine.id;
    try {
      await setWidgetMachine(next);
    } catch (error) {
      await showFailureToast(error, { title: "Could not change the widget" });
      return;
    }
    setId(next);
    const title = `Live Stats shows ${shortName(nameOf(machine))}`;
    // Only a warning: starting a check every minute is the user's call, which the widget offers too.
    const waiting = next !== THIS_MAC.id && ((await isBackgroundOff()) || !latest(next));
    await showToast(
      waiting
        ? { style: Toast.Style.Success, title, message: "Turn on background check in History" }
        : { style: Toast.Style.Success, title },
    );
  };
  return { id, pin };
}

/** Nothing while the widget already shows this machine. A remote one in the widget can hand it back to this Mac. */
export function WidgetAction({ machine, pinned }: { machine: MachineRef; pinned: Pinned }) {
  if (IS_TINYCAST || pinned.id === undefined) return null;
  const id = machine === "local" ? THIS_MAC.id : machine.id;
  if (pinned.id !== id)
    return (
      <Action
        title={`Set Live Stats Widget to ${nameOf(machine)}`}
        icon={Icon.Pin}
        onAction={() => pinned.pin(machine)}
      />
    );
  if (id === THIS_MAC.id) return null;
  return <Action title="Set Live Stats Widget to This Mac" icon={Icon.Desktop} onAction={() => pinned.pin("local")} />;
}
