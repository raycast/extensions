import { Action, ActionPanel, Icon, List } from "@raycast/api";
import CreateMachine from "@/create-machine";
import {
  MACHINE_LIST_CREATE_ACTION_TITLE,
  MACHINE_LIST_EMPTY_ALL_REGIONS_DESCRIPTION,
  MACHINE_LIST_EMPTY_REGION_DESCRIPTION,
  MACHINE_LIST_EMPTY_TITLE,
} from "@/modules/machine/lib/list/constants";
import { ALL_REGIONS, type SelectedRegion } from "@/modules/region/types";
import type { ReloadMachineList } from "@/modules/machine/types/hooks";
import type { ReactElement } from "react";

type MachineListEmptyViewProps = Readonly<{
  region: SelectedRegion;
  reloadMachineList: ReloadMachineList;
}>;

export function MachineListEmptyView({
  region,
  reloadMachineList,
}: MachineListEmptyViewProps): ReactElement {
  const showingAllRegions = region === ALL_REGIONS;

  return (
    <List.EmptyView
      title={MACHINE_LIST_EMPTY_TITLE}
      description={
        showingAllRegions
          ? MACHINE_LIST_EMPTY_ALL_REGIONS_DESCRIPTION
          : MACHINE_LIST_EMPTY_REGION_DESCRIPTION
      }
      icon={Icon.HardDrive}
      actions={
        <ActionPanel>
          <Action.Push
            title={MACHINE_LIST_CREATE_ACTION_TITLE}
            icon={Icon.Plus}
            target={<CreateMachine reloadMachineList={reloadMachineList} />}
          />
        </ActionPanel>
      }
    />
  );
}
