import { List } from "@raycast/api";
import type { ReactElement } from "react";
import {
  MachineListEmptySlot,
  MachineListItem,
} from "@/modules/machine/components/list";
import { MACHINE_LIST_SEARCH_PLACEHOLDER } from "@/modules/machine/lib/list";
import { useMachineList } from "@/modules/machine/hooks";

export function ListMachinesCommand(): ReactElement {
  const {
    region,
    searchBarAccessory,
    machines,
    isMachineListLoading,
    reloadMachineList,
    mutateMachineList,
  } = useMachineList();

  return (
    <List
      isLoading={isMachineListLoading}
      searchBarPlaceholder={MACHINE_LIST_SEARCH_PLACEHOLDER}
      searchBarAccessory={searchBarAccessory}
    >
      <MachineListEmptySlot
        region={region}
        machines={machines}
        isMachineListLoading={isMachineListLoading}
        reloadMachineList={reloadMachineList}
      />
      {machines?.map((machine) => (
        <MachineListItem
          key={machine.id}
          machine={machine}
          mutateMachineList={mutateMachineList}
          reloadMachineList={reloadMachineList}
        />
      ))}
    </List>
  );
}
