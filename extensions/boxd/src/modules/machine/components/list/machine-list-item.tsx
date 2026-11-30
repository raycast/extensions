import { Icon, List } from "@raycast/api";
import type { Machine } from "@boxd-sh/sdk";
import { MachineListActions } from "@/modules/machine/components/list/machine-list-actions";
import {
  machineListAccessories,
  machineStatusTint,
} from "@/modules/machine/lib/list/display";
import { machineListItemKeywords } from "@/modules/machine/lib/list/query";
import type {
  MutateMachineList,
  ReloadMachineList,
} from "@/modules/machine/types/hooks";
import type { ReactElement } from "react";

type MachineListItemProps = Readonly<{
  machine: Machine;
  mutateMachineList: MutateMachineList;
  reloadMachineList: ReloadMachineList;
}>;

export function MachineListItem({
  machine,
  mutateMachineList,
  reloadMachineList,
}: MachineListItemProps): ReactElement {
  return (
    <List.Item
      title={machine.name}
      subtitle={machine.access.url || undefined}
      keywords={machineListItemKeywords(machine)}
      icon={{
        source: Icon.HardDrive,
        tintColor: machineStatusTint(machine.status),
      }}
      accessories={machineListAccessories(machine)}
      actions={
        <MachineListActions
          machine={machine}
          mutateMachineList={mutateMachineList}
          reloadMachineList={reloadMachineList}
        />
      }
    />
  );
}
