import { Color, Icon, Widget } from "@raycast/api";
import { useCachedPromise, usePromise } from "@raycast/utils";
import { API, Item, RARITIES, fetchAllPages, getRarityColor } from "../api";
import { getBlueprintStore } from "../storage";
import { CardActions, OpenCommandAction, RETRY_HINT } from "../widget-actions";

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
  // Without saved progress every gauge would read 0, which looks like real data, so show the error instead.
  const progressFailed = !!store.error;
  const itemsFailed = !!items.error && blueprints.length === 0;
  const failed = progressFailed || itemsFailed;
  const reload = () => {
    items.revalidate();
    store.revalidate();
  };

  const gauges: Progress[] =
    failed || blueprints.length === 0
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
    <Widget.Gauges
      isLoading={items.isLoading || store.isLoading}
      actions={<CardActions open={openBlueprints} onRetry={reload} failed={failed} />}
    >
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
        title={
          progressFailed
            ? "Couldn't read your progress"
            : itemsFailed
              ? "Couldn't load blueprints"
              : "No blueprints yet"
        }
        subtitle={
          progressFailed
            ? `Your saved blueprint progress couldn't be read. ${RETRY_HINT}`
            : itemsFailed
              ? `MetaForge may be unavailable. ${RETRY_HINT}`
              : undefined
        }
      />
    </Widget.Gauges>
  );
}
