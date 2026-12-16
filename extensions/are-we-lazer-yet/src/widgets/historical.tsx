import { Action, ActionPanel, Widget, Icon } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { ChiffaResponse } from "./types";
import { formatTime } from "./util";

type Entries = {
  id: string;
  title: string;
  icon: Icon;
  color: string;
  data: ChiffaResponse;
};

export default function Historical() {
  const {
    data: usersData,
    isLoading: usersLoading,
    error: usersError,
  } = useFetch<ChiffaResponse>("https://athena.chiffa.moe/api/changelogs/peak_users");
  const {
    data: ratioData,
    isLoading: ratioLoading,
    error: ratioError,
  } = useFetch<ChiffaResponse>("https://athena.chiffa.moe/api/changelogs/peak_ratio");

  if (!usersData) {
    return (
      <Widget.Stats isLoading={usersLoading}>
        <Widget.Stats.Item title={usersError ? "Error" : "Loading"} value={usersError ? usersError.message : "..."} />
      </Widget.Stats>
    );
  }

  if (!ratioData) {
    return (
      <Widget.Stats isLoading={ratioLoading}>
        <Widget.Stats.Item title={ratioError ? "Error" : "Loading"} value={ratioError ? ratioError.message : "..."} />
      </Widget.Stats>
    );
  }

  const entries: Entries[] = [
    {
      id: "peakUsers",
      title: "Peak user count",
      icon: Icon.Person,
      color: "#f6a",
      data: usersData,
    },
    {
      id: "peakRatio",
      title: "Peak ratio",
      icon: Icon.AlignLeft,
      color: "#6cf",
      data: ratioData,
    },
  ];

  return (
    <Widget.List
      isLoading={usersLoading || ratioLoading}
      layout={Widget.List.Layout.Tiles}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Browser" url="https://arewelazeryet.chiffa.moe" />
        </ActionPanel>
      }
    >
      {entries.map((entry) => (
        <Widget.List.Item
          key={entry.id}
          subtitle={entry.title}
          title={`Lazer: ${entry.data.lazer} • Stable: ${entry.data.stable}\nTotal: ${entry.data.sum} • Ratio: 1:${entry.data.ratio.toFixed(2)}`}
          icon={{ value: { source: entry.icon, tintColor: entry.color }, tooltip: "Open" }}
          accessories={[{ icon: Icon.Clock, tooltip: `Achieved on ${formatTime(entry.data.timestamp)}` }]}
        />
      ))}
    </Widget.List>
  );
}
