import type { Machine } from "@boxd-sh/sdk";
import type { ReloadMachineList } from "@/modules/machine/types/hooks";
import type { SelectedRegion } from "@/modules/region/types";

export type MachineListEmptySlotProps = Readonly<{
  region: SelectedRegion;
  machines: Machine[] | undefined;
  machineListError: Error | undefined;
  isMachineListLoading: boolean;
  reloadMachineList: ReloadMachineList;
}>;
