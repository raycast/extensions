import { Color, Widget } from "@raycast/api";
import { CardActions } from "../actions";
import { useMyDay } from "../hooks";
import { ask, Category, Day, emptyState, hm, minutesOf } from "../myday";
import { sampleDay, sampleTitle, SAMPLE_TOOLTIP } from "../sample";

async function load() {
  const [day, cats] = await ask([{ name: "get_day", arguments: {} }, { name: "get_categories" }]);
  return { day: day as Day, cats: cats as Category[] };
}

// time MyDay couldn't put on a project isn't one
const NOT_A_PROJECT = ["No project"];
const RINGS = [Color.Orange, Color.Green, Color.Magenta, Color.Purple, Color.Yellow, Color.Red];

// Each project as its share of the day's work.
export default function Projects() {
  const { data, isLoading, error, revalidate, missing, isSample } = useMyDay(load, sampleDay);
  const totals = data?.day.totals ?? [];
  const work = totals.find((t) => t.category === "work")?.minutes ?? 0;
  const projects = (data?.day.projects ?? [])
    .map((p) => ({ name: p.project, minutes: minutesOf(p.time) }))
    .filter((p) => p.minutes > 0 && !NOT_A_PROJECT.includes(p.name))
    .sort((a, b) => b.minutes - a.minutes)
    .slice(0, 12);
  const fail = isLoading ? undefined : emptyState(error);
  const copy = projects.map((p) => `${p.name} ${hm(p.minutes)}`).join(" · ");

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <CardActions
          missing={missing}
          copy={!isSample && copy ? `Projects today: ${copy}` : undefined}
          onRefresh={revalidate}
        />
      }
    >
      {fail || projects.length === 0
        ? null
        : [
            ...projects.map((p, i) => (
              <Widget.Stats.Item
                key={`p-${p.name}`}
                title={isSample ? sampleTitle(p.name) : p.name}
                value={hm(p.minutes)}
                fraction={Math.min(1, p.minutes / (work || 1))}
                color={RINGS[i % RINGS.length]}
                tooltip={isSample ? SAMPLE_TOOLTIP : `${Math.round((p.minutes / (work || 1)) * 100)}% of today's work`}
              />
            )),
          ]}
      <Widget.EmptyState {...(fail ?? { title: "No project time yet today" })} />
    </Widget.Stats>
  );
}
