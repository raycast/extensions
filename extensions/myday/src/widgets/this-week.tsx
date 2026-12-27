import { getPreferenceValues, Widget } from "@raycast/api";
import { CardActions } from "../actions";
import { useMyDay } from "../hooks";
import { ask, Category, categoryMap, emptyState, hm, ORDER, parseYmd, WeekDay, ymd } from "../myday";
import { sampleWeek, sampleTitle, SAMPLE_TOOLTIP } from "../sample";

async function load() {
  const today = new Date();
  const lastWeek = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7, 12);
  const [week, last, cats] = await ask([
    { name: "get_week", arguments: { date: ymd(today) } },
    { name: "get_week", arguments: { date: ymd(lastWeek) } },
    { name: "get_categories" },
  ]);
  return { week: week as WeekDay[], last: last as WeekDay[], cats: cats as Category[] };
}

const minutesOf = (d: WeekDay, id: string) => d.totals.find((t) => t.category === id)?.minutes ?? 0;

export default function ThisWeek() {
  const { category } = getPreferenceValues<Preferences.Widgets.ThisWeek>();
  const { data, isLoading, error, revalidate, missing, isSample } = useMyDay(load, sampleWeek);
  const cat = categoryMap(data?.cats);
  const today = ymd(new Date());
  // days up to today; later days have no totals yet
  const days = (data?.week ?? []).filter((d) => d.date <= today && d.totals.length > 0);
  const lastDays = (data?.last ?? []).filter((d) => d.totals.length > 0);
  const first = category && ORDER.includes(category) ? category : "work";
  const ids = [first, ...ORDER.filter((id) => id !== first)];
  const start = data?.week[0] ? parseYmd(data.week[0].date) : undefined;
  const end = data?.week.length ? parseYmd(data.week[data.week.length - 1].date, 24) : undefined;
  const charts = ids
    .map((id) => {
      const total = days.reduce((s, d) => s + minutesOf(d, id), 0);
      const avgLast = lastDays.length
        ? lastDays.reduce((s, d) => s + minutesOf(d, id), 0) / lastDays.length
        : undefined;
      return { id, total, avgLast };
    })
    .filter((c) => c.total > 0 || c.id === first);
  const fail = isLoading ? undefined : emptyState(error);
  const copy = charts.map((c) => `${cat(c.id).name} ${hm(c.total)}`).join(" · ");

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <CardActions
          missing={missing}
          copy={!isSample && copy ? `This week: ${copy}` : undefined}
          onRefresh={revalidate}
        />
      }
    >
      {fail || days.length === 0
        ? null
        : charts.map((c) => (
            <Widget.Charts.Item
              key={c.id}
              title={isSample ? sampleTitle(cat(c.id).name) : cat(c.id).name}
              color={cat(c.id).color}
              points={days.map((d) => ({ time: parseYmd(d.date, 12), value: minutesOf(d, c.id) / 60 }))}
              start={start}
              end={end}
              min={0}
              referenceLine={c.avgLast !== undefined ? c.avgLast / 60 : undefined}
              accessories={[
                { text: hm(c.total), tooltip: isSample ? SAMPLE_TOOLTIP : "This week so far" },
                ...(c.avgLast !== undefined
                  ? [{ text: `avg ${hm(c.avgLast)}`, tooltip: "Last week's daily average, the dashed line" }]
                  : []),
              ]}
            />
          ))}
      <Widget.EmptyState {...(fail ?? { title: "No days tracked this week yet" })} />
    </Widget.Charts>
  );
}
