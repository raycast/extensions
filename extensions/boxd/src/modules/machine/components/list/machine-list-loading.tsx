import { Icon, List } from "@raycast/api";
import {
  MACHINE_LIST_LOADING_DESCRIPTION,
  MACHINE_LIST_LOADING_TITLE,
} from "@/modules/machine/lib/list/constants";
import type { ReactElement } from "react";

export function MachineListLoadingView(): ReactElement {
  return (
    <List.EmptyView
      title={MACHINE_LIST_LOADING_TITLE}
      description={MACHINE_LIST_LOADING_DESCRIPTION}
      icon={Icon.MagnifyingGlass}
    />
  );
}
