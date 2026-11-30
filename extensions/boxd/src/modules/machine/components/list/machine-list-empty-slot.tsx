import { MachineListEmptyView } from "@/modules/machine/components/list/machine-list-empty";
import { MachineListLoadingView } from "@/modules/machine/components/list/machine-list-loading";
import { MachineListSearchEmptyView } from "@/modules/machine/components/list/machine-list-search-empty";
import { MACHINE_LIST_LOAD_ERROR_TITLE } from "@/modules/machine/lib/list/constants";
import { machineListHasCachedMachines } from "@/modules/machine/lib/list/query";
import { ListLoadErrorEmptyView } from "@/modules/shared";
import type { MachineListEmptySlotProps } from "@/modules/machine/types/list";
import type { ReactElement } from "react";

/**
 * One `List.EmptyView` for the machines list. Raycast logs when several are mounted.
 *
 * Order: load error → loading without cached rows → empty region → search filter (native).
 */
export function MachineListEmptySlot({
  region,
  machines,
  machineListError,
  isMachineListLoading,
  reloadMachineList,
}: MachineListEmptySlotProps): ReactElement | null {
  const hasMachines = machineListHasCachedMachines(machines);

  if (machineListError) {
    return (
      <ListLoadErrorEmptyView
        error={machineListError}
        loadErrorTitle={MACHINE_LIST_LOAD_ERROR_TITLE}
        onRetry={reloadMachineList}
      />
    );
  }

  if (isMachineListLoading && !hasMachines) {
    return <MachineListLoadingView />;
  }

  if (!hasMachines && !isMachineListLoading) {
    return (
      <MachineListEmptyView
        region={region}
        reloadMachineList={reloadMachineList}
      />
    );
  }

  return <MachineListSearchEmptyView />;
}
