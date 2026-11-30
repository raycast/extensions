import { List } from "@raycast/api";
import {
  MachineListEmptySlot,
  MachineListItem,
  MACHINE_LIST_SEARCH_PLACEHOLDER,
  useMachineList,
} from "@/modules/machine";

export default function Command() {
  const {
    region,
    searchBarAccessory,
    machines,
    machineListError,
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
        machineListError={machineListError}
        isMachineListLoading={isMachineListLoading}
        reloadMachineList={reloadMachineList}
      />
      {!machineListError &&
        machines?.map((machine) => (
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
