import { PhotoTilesCard } from "../widget-card";
import { memoryTiles } from "../widget-data";

/** Photos and videos taken on this day in earlier years, or the same week, or a year ago or more. */
export default function OnThisDay() {
  return (
    <PhotoTilesCard
      read={memoryTiles}
      empty={{
        title: "Nothing from earlier years yet",
        subtitle: "Photos and videos you took a year ago or more show here",
      }}
    />
  );
}
