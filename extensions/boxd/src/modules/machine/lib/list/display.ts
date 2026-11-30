import type { Machine, MachineStatus } from "@boxd-sh/sdk";
import { Color, Icon, List } from "@raycast/api";
import type { Image } from "@raycast/api";
import { capitalizeFirstCharacter } from "@/modules/shared/lib";

export function formatMachineStatus(status: MachineStatus): string {
  return capitalizeFirstCharacter(status);
}

export function machineStatusIcon(status: MachineStatus): Icon {
  switch (status) {
    case "running":
      return Icon.Terminal;
    case "starting":
    case "pending":
    case "migrating":
      return Icon.CircleProgress;
    case "suspended":
      return Icon.Pause;
    case "hibernated":
      return Icon.Moon;
    case "stopped":
      return Icon.Stop;
    case "failed":
      return Icon.ExclamationMark;
    case "destroyed":
      return Icon.Trash;
    default:
      return Icon.HardDrive;
  }
}

export function machineStatusTint(status: MachineStatus): Color {
  switch (status) {
    case "running":
      return Color.Green;
    case "starting":
    case "pending":
    case "migrating":
      return Color.Blue;
    case "suspended":
      return Color.Yellow;
    case "hibernated":
      return Color.SecondaryText;
    case "stopped":
      return Color.SecondaryText;
    case "failed":
      return Color.Red;
    case "destroyed":
      return Color.SecondaryText;
    default:
      return Color.Yellow;
  }
}

export function machineListSubtitle(machine: Machine): string | undefined {
  const domain = machine.access.domain;
  if (!domain) {
    return undefined;
  }
  return domain;
}

export function machineListIcon(machine: Machine): Image.ImageLike {
  return {
    source: machineStatusIcon(machine.status),
    tintColor: machineStatusTint(machine.status),
  };
}

export function machineListAccessories(
  machine: Machine,
): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [
    {
      tag: {
        value: formatMachineStatus(machine.status),
        color: machineStatusTint(machine.status),
      },
    },
  ];
  if (machine.region) {
    accessories.push({ text: machine.region });
  }
  const url = machine.access.url;
  if (url) {
    accessories.push({
      icon: Icon.Globe,
      tooltip: url,
    });
  }
  return accessories;
}
