import { List } from "@raycast/api";
import {
  MachineListEmptyView,
  MachineListItem,
  MachineListLoadingView,
  MachineListSearchEmptyView,
  MACHINE_LIST_LOAD_ERROR_TITLE,
  MACHINE_LIST_SEARCH_PLACEHOLDER,
  useMachineList,
} from "@/modules/machine";
import { ListLoadErrorEmptyView } from "@/modules/shared";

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

  const hasMachinesToShow =
    !machineListError && machines && machines.length > 0;

  return (
    <List
      isLoading={isMachineListLoading}
      searchBarPlaceholder={MACHINE_LIST_SEARCH_PLACEHOLDER}
      searchBarAccessory={searchBarAccessory}
    >
      {machineListError && (
        <ListLoadErrorEmptyView
          error={machineListError}
          loadErrorTitle={MACHINE_LIST_LOAD_ERROR_TITLE}
          onRetry={reloadMachineList}
        />
      )}
      {isMachineListLoading && <MachineListLoadingView />}
      {hasMachinesToShow &&
        machines?.map((machine) => (
          <MachineListItem
            key={machine.id}
            machine={machine}
            mutateMachineList={mutateMachineList}
            reloadMachineList={reloadMachineList}
          />
        ))}
      {hasMachinesToShow && <MachineListSearchEmptyView />}
      {!hasMachinesToShow && !isMachineListLoading && (
        <MachineListEmptyView
          region={region}
          reloadMachineList={reloadMachineList}
        />
      )}
    </List>
  );
}
