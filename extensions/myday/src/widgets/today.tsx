import { getPreferenceValues, Widget } from "@raycast/api";
import { CardActions } from "../actions";
import { useMyDay } from "../hooks";
import { ask, Category, categoryMap, Day, emptyState, hm, ORDER } from "../myday";
import { sampleDay, sampleTitle, SAMPLE_TOOLTIP } from "../sample";

async function load() {
  const [day, cats] = await ask([{ name: "get_day", arguments: {} }, { name: "get_categories" }]);
  return { day: day as Day, cats: cats as Category[] };
}

export default function Today() {
  const prefs: Record<string, unknown> = getPreferenceValues<Preferences.Widgets.Today>();
  const { data, isLoading, error, revalidate, missing, isSample } = useMyDay(load, sampleDay);
  const cat = categoryMap(data?.cats);
  const totals = data?.day.totals ?? [];
  const minutes = (id: string) => totals.find((t) => t.category === id)?.minutes ?? 0;
  // the exclusive categories add up to the day so far; People and Move ride on top
  const soFar = totals.filter((t) => !t.overlay).reduce((s, t) => s + t.minutes, 0) || 1;
  // always in the same order, so a ring stays in its place; the person picks which show
  const builtIn = ORDER.filter((id) => prefs[`show_${id}`] !== false);
  const own = (data?.cats ?? [])
    .filter((c) => !ORDER.includes(c.id) && !["other", "untracked"].includes(c.id) && minutes(c.id) > 0)
    .map((c) => c.id);
  const shown = [...builtIn.slice(0, 4), ...own, ...builtIn.slice(4)];
  const copy = shown.map((id) => `${cat(id).name} ${hm(minutes(id))}`).join(" · ");
  const fail = isLoading ? undefined : emptyState(error);

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <CardActions missing={missing} copy={!isSample && copy ? `Today: ${copy}` : undefined} onRefresh={revalidate} />
      }
    >
      {fail || totals.length === 0
        ? null
        : shown
            .slice(0, 12)
            .map((id) => (
              <Widget.Stats.Item
                key={id}
                title={isSample ? sampleTitle(cat(id).name) : cat(id).name}
                value={hm(minutes(id))}
                fraction={Math.min(1, minutes(id) / soFar)}
                color={cat(id).color}
                tooltip={
                  isSample
                    ? SAMPLE_TOOLTIP
                    : cat(id).kind === "overlay"
                      ? "Counted on top of the other categories"
                      : undefined
                }
              />
            ))}
      <Widget.EmptyState
        {...(fail ?? { title: "Nothing tracked yet today", subtitle: "MyDay fills this in as you go" })}
      />
    </Widget.Stats>
  );
}
