import { Action, ActionPanel, Widget, Icon } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { ChiffaResponse } from "./types";
import { formatTime } from "./util";

type Entries = {
  id: string;
  title: string;
  icon: Icon;
  color: string;
  data: ChiffaResponse | undefined;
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
      {usersError || ratioError ? (
        <Widget.EmptyState title="Couldn't load data" subtitle="Check your connection and reload" />
      ) : (
        <Widget.EmptyState title="No data" />
      )}
      {usersData &&
        ratioData &&
        entries.map((entry) => (
          <Widget.List.Item
            key={entry.id}
            subtitle={entry.title}
            title={`Lazer: ${entry.data?.lazer} • Stable: ${entry.data?.stable} Total: ${entry.data?.sum} • Ratio: 1:${entry.data?.ratio.toFixed(2)}`}
            icon={{
              value: { source: entry.icon, tintColor: entry.color },
              tooltip: "Open",
            }}
            accessories={[
              {
                icon: Icon.Clock,
                tooltip: `Achieved on ${entry.data ? formatTime(entry.data.timestamp) : "—"}`,
              },
            ]}
          />
        ))}
    </Widget.List>
  );
}
