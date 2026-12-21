// Ends a process on this Mac or another machine, after a confirmation that names both.
import { Alert, Color, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { run } from "../core/proc";
import { endProcess } from "../core/process-list";
import type { Process } from "../core/snapshot";
import { shortName } from "../core/widget-data";
import { endRemoteProcess } from "../sources/ssh";
import type { MachineRef } from "./use-machine";

export type Ending = Pick<Process, "pid" | "name" | "user">;

export async function end(machine: MachineRef, p: Ending, force: boolean) {
  const verb = force ? "Force Quit" : "End";
  const local = machine === "local";
  const where = local ? "this Mac" : machine.name;
  const processName = shortName(p.name, 20);
  const shortWhere = shortName(where, 12);
  const ok = await confirmAlert({
    title: `${verb} ${p.name} on ${where}?`,
    message: force
      ? `Process ${p.pid} stops at once. Unsaved work in it is lost.`
      : `Process ${p.pid} is asked to quit.${local ? " It may ask you to save first." : ""}`,
    icon: { source: Icon.XMarkCircle, tintColor: Color.Red },
    primaryAction: { title: verb, style: Alert.ActionStyle.Destructive },
  });
  if (!ok) return;
  const toast = (style: Toast.Style, title: string, message?: string) => showToast({ style, title, message });
  if (!local) await toast(Toast.Style.Animated, `Asking ${shortWhere}`);
  const result = local
    ? await endProcess((file, args) => run(file, args, 5000), p, force)
    : await endRemoteProcess(machine, p, force);
  const on = local ? "" : ` on ${where}`;
  if (typeof result !== "string") await toast(Toast.Style.Failure, result.title, undefined);
  else if (result === "sent")
    await toast(Toast.Style.Success, force ? `Force quit ${processName}${on}` : `Asked ${processName}${on} to quit`);
  else if (result === "gone") await toast(Toast.Style.Success, `${processName} had already quit`);
  else if (result === "changed") await toast(Toast.Style.Failure, "Process changed", `PID ${p.pid} is another app`);
  else if (result === "refused")
    await toast(Toast.Style.Failure, `Cannot end ${processName}`, p.user ? `Owned by ${p.user}` : undefined);
  else await toast(Toast.Style.Failure, `Could not end ${processName}`);
}
