import type { Machine, MachineStatus } from "@boxd-sh/sdk";
import { Icon, Keyboard } from "@raycast/api";
import type { Image } from "@raycast/api";
import { platformShortcut, withEllipsis } from "@/modules/shared/lib";

/** SDK `Machines` methods used from the list (`start`, `stop`, `delete`, …). */
export type MachineManageAction =
  | "pause"
  | "resume"
  | "hibernate"
  | "wake"
  | "stop"
  | "start"
  | "reboot"
  | "share"
  | "unshare"
  | "delete";

const MANAGE_ACTION_LABEL: Readonly<Record<MachineManageAction, string>> = {
  pause: "Pause",
  resume: "Resume",
  hibernate: "Hibernate",
  wake: "Wake",
  stop: "Stop",
  start: "Start",
  reboot: "Reboot",
  share: "Share with Org",
  unshare: "Make Private",
  delete: "Delete",
};

export function machineManageActionLabel(action: MachineManageAction): string {
  return MANAGE_ACTION_LABEL[action];
}

export function machineManageProgressTitle(label: string): string {
  return withEllipsis(label);
}

const MANAGE_ACTION_FAILURE: Readonly<
  Partial<Record<MachineManageAction, string>>
> = {
  share: "Could not share with org",
  unshare: "Could not make private",
};

export function machineManageFailureTitle(action: MachineManageAction): string {
  const custom = MANAGE_ACTION_FAILURE[action];
  if (custom) {
    return custom;
  }
  return `Could not ${action}`;
}

const MANAGE_ACTION_ICON: Readonly<
  Record<MachineManageAction, Image.ImageLike>
> = {
  pause: Icon.Pause,
  resume: Icon.Play,
  hibernate: Icon.Moon,
  wake: Icon.Moonrise,
  stop: Icon.Stop,
  start: Icon.Play,
  reboot: Icon.ArrowClockwise,
  share: Icon.TwoPeople,
  unshare: Icon.Person,
  delete: Icon.Trash,
};

export function machineManageActionIcon(
  action: MachineManageAction,
): Image.ImageLike {
  return MANAGE_ACTION_ICON[action];
}

const MANAGE_ACTION_SHORTCUT: Readonly<
  Record<MachineManageAction, Keyboard.Shortcut>
> = {
  pause: platformShortcut("p", ["cmd", "shift"]),
  resume: platformShortcut("r", ["cmd", "shift"]),
  hibernate: platformShortcut("h", ["cmd", "shift"]),
  wake: platformShortcut("w", ["cmd", "shift"]),
  stop: platformShortcut("x", ["cmd", "shift"]),
  start: platformShortcut("s", ["cmd", "shift"]),
  reboot: platformShortcut("r", ["cmd", "shift"]),
  share: platformShortcut("o", ["cmd", "shift"]),
  unshare: platformShortcut("o", ["cmd", "shift"]),
  delete: platformShortcut("d", ["cmd", "shift"]),
};

/** List action panel shortcuts for {@link MachineManageAction}. */
export function machineManageActionShortcut(
  action: MachineManageAction,
): Keyboard.Shortcut {
  return MANAGE_ACTION_SHORTCUT[action];
}

const FOR_STATUS_RUNNING: readonly MachineManageAction[] = [
  "pause",
  "hibernate",
  "stop",
  "reboot",
];
const FOR_STATUS_SUSPENDED: readonly MachineManageAction[] = ["resume", "stop"];
const FOR_STATUS_HIBERNATED: readonly MachineManageAction[] = ["wake"];
const FOR_STATUS_STOPPED: readonly MachineManageAction[] = ["start"];
const FOR_STATUS_FAILED: readonly MachineManageAction[] = ["start"];
const FOR_STATUS_TRANSITIONAL: readonly MachineManageAction[] = ["stop"];

/** Status-gated manage actions (`delete` is offered separately when not `destroyed`). */
export function machineManageActionsForStatus(
  status: MachineStatus,
): readonly MachineManageAction[] {
  switch (status) {
    case "running":
      return FOR_STATUS_RUNNING;
    case "suspended":
      return FOR_STATUS_SUSPENDED;
    case "hibernated":
      return FOR_STATUS_HIBERNATED;
    case "stopped":
      return FOR_STATUS_STOPPED;
    case "failed":
      return FOR_STATUS_FAILED;
    case "pending":
    case "starting":
    case "migrating":
      return FOR_STATUS_TRANSITIONAL;
    case "destroyed":
      return [];
    default:
      return [];
  }
}

/** Org visibility toggle (`share` / `unshare`), when the machine belongs to an org. */
export function machineOrgShareManageAction(
  machine: Machine,
): Extract<MachineManageAction, "share" | "unshare"> | null {
  if (machine.org === null || machine.status === "destroyed") {
    return null;
  }
  return machine.shared ? "unshare" : "share";
}
