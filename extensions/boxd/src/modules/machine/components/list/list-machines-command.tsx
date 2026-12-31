import { List } from "@raycast/api";
import type { ReactElement } from "react";
import { CredentialGuard } from "@/modules/boxd/components/credential-guard";
import { credentialFailureFrom } from "@/modules/boxd/lib/auth";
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
    regionsError,
    machineListError,
    reloadMachineListRegionCatalog,
  } = useMachineList();

  const credentialFailure =
    credentialFailureFrom(regionsError) ??
    credentialFailureFrom(machineListError);

  return (
    <CredentialGuard
      failure={credentialFailure}
      onRetry={reloadMachineListRegionCatalog}
    >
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
    </CredentialGuard>
  );
}
