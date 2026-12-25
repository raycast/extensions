import { Icon } from "@raycast/api";
import { ItemList } from "./item-list";

export default function Command() {
  return (
    <ItemList
      file="library.json"
      itemsKey="layouts"
      kind="layout"
      actionTitle="Switch Layout"
      icon={Icon.AppWindowGrid3x3}
      searchPlaceholder="Search layouts"
      emptyTitle="No layouts yet"
      emptyDescription="Make one in the MacZones layout editor."
    />
  );
}
