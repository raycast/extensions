import { Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { CardActions } from "../actions";
import { useMyDay } from "../hooks";
import { ask, Category, categoryMap, Day, dayArgs, emptyState, hm, MyDayError } from "../myday";

async function load() {
  const [day, cats] = await ask([{ name: "get_day", arguments: dayArgs() }, { name: "get_categories" }]);
  return { day: day as Day, cats: cats as Category[] };
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function DaySoFar() {
  const { showNames } = getPreferenceValues<{ showNames?: boolean }>();
  const { data, isLoading, error, revalidate } = useMyDay(load);
  const cat = categoryMap(data?.cats);
  // newest first; time away and blips under a minute stay out
  const cards = (data?.day.cards ?? [])
    .filter((c) => c.kind !== "off" && c.minutes >= 1)
    .sort((a, b) => b.start - a.start)
    .slice(0, 12);
  const fail = isLoading ? undefined : emptyState(error);
  const copy = cards
    .slice()
    .reverse()
    .map((c) => `${clock(c.start)} ${showNames === false ? cat(c.category).name : c.name} (${hm(c.minutes)})`)
    .join("\n");

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <CardActions
          missing={error instanceof MyDayError && error.kind === "missing"}
          copy={copy || undefined}
          onRefresh={revalidate}
        />
      }
    >
      {fail
        ? null
        : cards.map((c) => {
            const k = cat(c.category);
            const unsure = c.category === "unsorted";
            return (
              <Widget.List.Item
                key={`${c.start}`}
                title={showNames === false ? (c.project ?? k.name) : c.name}
                subtitle={showNames === false ? undefined : (c.project ?? undefined)}
                icon={{ value: { source: Icon.CircleFilled, tintColor: k.color }, tooltip: k.name }}
                accessories={[
                  ...(unsure
                    ? [
                        {
                          icon: { source: Icon.QuestionMarkCircle, tintColor: Color.SecondaryText },
                          tooltip: "MyDay isn't sure yet",
                        },
                      ]
                    : []),
                  { text: hm(c.minutes), tooltip: `${clock(c.start)} – ${clock(c.end)}` },
                ]}
              />
            );
          })}
      <Widget.EmptyState
        {...(fail ?? { title: "Nothing tracked yet today", subtitle: "MyDay fills this in as you go" })}
      />
    </Widget.List>
  );
}
