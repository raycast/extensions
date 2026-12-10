import { ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { API, Item, RARITIES, fetchAllPages, getRarityColor } from "../api";
import { getBlueprintStore } from "../storage";
import { OpenCommandAction } from "../widget-actions";

interface Progress {
  id: string;
  title: string;
  obtained: number;
  total: number;
  color: Color.ColorLike;
}

function progress(
  id: string,
  title: string,
  blueprints: Item[],
  isObtained: (id: string) => boolean,
  color: Color.ColorLike,
): Progress {
  return {
    id,
    title,
    obtained: blueprints.filter((item) => isObtained(item.id)).length,
    total: blueprints.length,
    color,
  };
}

export default function BlueprintProgress() {
  // Same call as My Blueprints, so both share the cached blueprint list.
  const items = useCachedPromise(fetchAllPages<Item>, [API.items, { item_type: "Blueprint" }], {
    initialData: [],
    keepPreviousData: true,
  });
  const store = usePromise(getBlueprintStore);

  const blueprints = items.data;
  const isObtained = (id: string) => store.data?.[id]?.obtained === true;

  const gauges: Progress[] =
    blueprints.length === 0
      ? []
      : [
          progress("all", "All Blueprints", blueprints, isObtained, Color.Green),
          ...RARITIES.map((rarity) =>
            progress(
              rarity,
              rarity,
              blueprints.filter((item) => item.rarity === rarity),
              isObtained,
              getRarityColor(rarity),
            ),
          ).filter((gauge) => gauge.total > 0),
        ];

  const openBlueprints = <OpenCommandAction title="Open My Blueprints" command="blueprints" icon={Icon.Document} />;

  return (
    <Widget.Gauges isLoading={items.isLoading || store.isLoading} actions={<ActionPanel>{openBlueprints}</ActionPanel>}>
      {gauges.map((gauge) => (
        <Widget.Gauges.Item
          key={gauge.id}
          title={gauge.title}
          value={`${gauge.obtained}/${gauge.total}`}
          fraction={gauge.obtained / gauge.total}
          color={gauge.color}
          tooltip={`${gauge.total - gauge.obtained} still needed`}
        />
      ))}
      <Widget.EmptyState
        title={items.error ? "Couldn't load blueprints" : "No blueprints yet"}
        subtitle={items.error ? "MetaForge may be unavailable. It will retry on the next refresh." : undefined}
      />
    </Widget.Gauges>
  );
}
