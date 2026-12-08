import type { Machine, Region } from "@boxd-sh/sdk";
import type { RegionPlacementContext } from "@/modules/machine/lib/create/regions";
import type {
  RegionFilterResult,
  RegionScopedQueryFields,
} from "@/modules/region/types";

type MachineListQueryFields = Readonly<{
  machines: RegionScopedQueryFields<Machine[]>["regionScopedData"];
  machineListError: RegionScopedQueryFields<Machine[]>["regionScopedError"];
  isMachineListLoading: RegionScopedQueryFields<
    Machine[]
  >["isRegionScopedLoading"];
  reloadMachineList: RegionScopedQueryFields<
    Machine[]
  >["reloadRegionScopedData"];
  mutateMachineList: RegionScopedQueryFields<
    Machine[]
  >["mutateRegionScopedData"];
  reloadMachineListRegionCatalog: () => void;
}>;

export type MachineListResult = RegionFilterResult & MachineListQueryFields;

export type MutateMachineList = MachineListQueryFields["mutateMachineList"];
export type ReloadMachineList = MachineListQueryFields["reloadMachineList"];

export type MachineCreateRegionPlacementResult = Readonly<{
  sortedRegions: readonly Region[];
  placementContext: RegionPlacementContext;
  isMachineCreateRegionPlacementLoading: boolean;
  machineCreateRegionPlacementError: Error | undefined;
  reloadMachineCreateRegionPlacement: () => void;
}>;
