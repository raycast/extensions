import { Icon } from "@raycast/api";
import { ItemList } from "./item-list";

export default function Command() {
  return (
    <ItemList
      file="sessions.json"
      itemsKey="sessions"
      kind="scene"
      actionTitle="Run Scene"
      icon={Icon.Play}
      searchPlaceholder="Search scenes"
      emptyTitle="No scenes yet"
      emptyDescription="Save one in MacZones → Settings → Scenes."
    />
  );
}
