import { Action, ActionPanel, Detail, environment, Icon, Keyboard, List } from "@raycast/api";
import { format, parseISO } from "date-fns";
import { getDuration } from "../utils";
import { activity, breakdown, dimensions, type Dimension, type InsightRange } from "../utils/insights";
import { dailyChart, rankingChart, shareChart } from "../utils/charts";

const icons = {
  languages: Icon.CodeBlock,
  projects: Icon.Folder,
  editors: Icon.Terminal,
  categories: Icon.PieChart,
  operating_systems: Icon.Desktop,
};

interface Props {
  summary: WakaTime.Summary;
  range: InsightRange;
  dropdown?: List.Props["searchBarAccessory"];
  refresh?: () => void;
  isLoading?: boolean;
  initialDimension?: Dimension;
}

export function InsightViews({ summary, range, dropdown, refresh, isLoading, initialDimension }: Props) {
  const stats = activity(summary);
  const daily = stats.days.map(
    ({ date, seconds }) => `**${format(parseISO(date), "EEE, MMM d")}** · ${getDuration(seconds)}`,
  );
  const views = [
    {
      id: "daily",
      title: "Daily Activity",
      icon: Icon.BarChart,
      chart: dailyChart(stats, environment.theme),
      rows: [
        `**${stats.activeDays} of ${stats.days.length} days active** · ${getDuration(stats.totalSeconds)} total`,
        ...daily,
      ],
    },
    ...(Object.keys(dimensions) as Dimension[]).map((key) => {
      const items = breakdown(summary, key);
      return {
        id: key,
        title: dimensions[key],
        icon: icons[key],
        chart:
          key === "projects" || key === "editors"
            ? rankingChart(items, environment.theme)
            : shareChart(items, environment.theme),
        rows: items.map(
          ({ name, seconds }) =>
            `**${name.replace(/[\\*_[\]`<>~]/g, "\\$&").replace(/[\r\n]/g, " ")}** · ${getDuration(seconds)}`,
        ),
      };
    }),
  ];

  return (
    <List
      selectedItemId={initialDimension}
      isShowingDetail
      isLoading={isLoading}
      searchBarAccessory={dropdown}
      navigationTitle={`Coding Insights · ${range}`}
      searchBarPlaceholder="Filter charts"
    >
      <List.Section title={range}>
        {views.map(({ id, title, icon, chart, rows }) => {
          const image = Buffer.from(chart).toString("base64");
          const markdown = (width: number) =>
            chart
              ? [`## ${title}`, `![${title}](data:image/svg+xml;base64,${image}?raycast-width=${width})`, ...rows].join(
                  "\n\n",
                )
              : `## ${title}\n\nNo data recorded for this range.`;
          return (
            <List.Item
              key={id}
              id={id}
              title={title}
              icon={icon}
              detail={<List.Item.Detail markdown={markdown(480)} />}
              actions={
                <ActionPanel>
                  {chart && (
                    <Action.Push
                      title="Expand Chart"
                      icon={Icon.Maximize}
                      target={<Detail navigationTitle={range} markdown={markdown(700)} />}
                    />
                  )}
                  {refresh && (
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={refresh}
                    />
                  )}
                  <Action.OpenInBrowser title="Open Dashboard" url="https://wakatime.com/dashboard" />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
