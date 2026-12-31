import { Color, Widget } from "@raycast/api";
import { CardActions } from "../actions";
import { useMyDay } from "../hooks";
import { ask, Category, categoryMap, Day, emptyState, hm, minutesOf } from "../myday";
import { sampleDay, sampleTitle, SAMPLE_TOOLTIP } from "../sample";

async function load() {
  const [day, cats] = await ask([{ name: "get_day", arguments: {} }, { name: "get_categories" }]);
  return { day: day as Day, cats: cats as Category[] };
}

const RINGS = [Color.Blue, Color.Orange, Color.Green, Color.Magenta, Color.Purple, Color.Yellow];

// One card for people short on widget slots: Work and Play first, then each project, paged with ⇧⌘↓.
export default function TodayAndProjects() {
  const { data, isLoading, error, revalidate, missing, isSample } = useMyDay(load, sampleDay);
  const cat = categoryMap(data?.cats);
  const totals = data?.day.totals ?? [];
  const minutes = (id: string) => totals.find((t) => t.category === id)?.minutes ?? 0;
  const soFar = totals.filter((t) => !t.overlay).reduce((s, t) => s + t.minutes, 0) || 1;
  const cats = ["work", "play"];
  const projects = (data?.day.projects ?? [])
    .map((p) => ({ name: p.project, minutes: minutesOf(p.time) }))
    .filter((p) => p.minutes > 0 && p.name !== "No project")
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 12 - cats.length);
  const work = minutes("work") || 1;
  const fail = isLoading ? undefined : emptyState(error);
  const copy = [
    ...cats.map((id) => `${cat(id).name} ${hm(minutes(id))}`),
    ...projects.map((p) => `${p.name} ${hm(p.minutes)}`),
  ].join(" · ");

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <CardActions missing={missing} copy={!isSample && copy ? `Today: ${copy}` : undefined} onRefresh={revalidate} />
      }
    >
      {fail || totals.length === 0
        ? null
        : [
            ...cats.map((id) => (
              <Widget.Stats.Item
                key={`c-${id}`}
                title={isSample ? sampleTitle(cat(id).name) : cat(id).name}
                value={hm(minutes(id))}
                fraction={Math.min(1, minutes(id) / soFar)}
                color={cat(id).color}
                tooltip={isSample ? SAMPLE_TOOLTIP : undefined}
              />
            )),
            ...projects.map((p, i) => (
              <Widget.Stats.Item
                key={`p-${p.name}`}
                title={isSample ? sampleTitle(p.name) : p.name}
                value={hm(p.minutes)}
                fraction={Math.min(1, p.minutes / work)}
                color={RINGS[i % RINGS.length]}
                tooltip={isSample ? SAMPLE_TOOLTIP : "Share of today's work"}
              />
            )),
          ]}
      <Widget.EmptyState
        {...(fail ?? { title: "Nothing tracked yet today", subtitle: "MyDay fills this in as you go" })}
      />
    </Widget.Stats>
  );
}
