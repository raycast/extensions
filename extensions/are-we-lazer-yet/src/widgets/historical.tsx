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
    revalidate: revalidateUsers,
  } = useFetch<ChiffaResponse>("https://athena.chiffa.moe/api/changelogs/peak_users");
  const {
    data: ratioData,
    isLoading: ratioLoading,
    error: ratioError,
    revalidate: revalidateRatio,
  } = useFetch<ChiffaResponse>("https://athena.chiffa.moe/api/changelogs/peak_ratio");

  if (!usersData) {
    return (
      <Widget.List isLoading={usersLoading}>
        <Widget.EmptyState title={usersError ? "Error" : "Loading"} />
      </Widget.List>
    );
  }

  if (!ratioData) {
    return (
      <Widget.List isLoading={ratioLoading}>
        <Widget.EmptyState title={ratioError ? "Error" : "Loading"} />
      </Widget.List>
    );
  }

  const revalidateAll = () => {
    revalidateRatio();
    revalidateUsers();
  };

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
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidateAll} />
        </ActionPanel>
      }
    >
      {entries.map((entry) => (
        <Widget.List.Item
          key={entry.id}
          subtitle={entry.title}
          title={`Lazer: ${entry.data.lazer} • Stable: ${entry.data.stable} Total: ${entry.data.sum} • Ratio: 1:${entry.data.ratio.toFixed(2)}`}
          icon={{ value: { source: entry.icon, tintColor: entry.color }, tooltip: "Open" }}
          accessories={[{ icon: Icon.Clock, tooltip: `Achieved on ${formatTime(entry.data.timestamp)}` }]}
        />
      ))}
    </Widget.List>
  );
}
