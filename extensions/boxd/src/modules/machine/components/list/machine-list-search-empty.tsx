import { Icon, List } from "@raycast/api";
import {
  MACHINE_LIST_SEARCH_EMPTY_DESCRIPTION,
  MACHINE_LIST_SEARCH_EMPTY_TITLE,
} from "@/modules/machine/lib/list/constants";
import type { ReactElement } from "react";

/** Shown when the list has machines but the search bar filters all of them out. */
export function MachineListSearchEmptyView(): ReactElement {
  return (
    <List.EmptyView
      title={MACHINE_LIST_SEARCH_EMPTY_TITLE}
      description={MACHINE_LIST_SEARCH_EMPTY_DESCRIPTION}
      icon={Icon.Desktop}
    />
  );
}
