import { Action, ActionPanel, Widget, Icon } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { ChiffaResponse } from "./types";

export default function TopStories() {
  const { data, isLoading, error, revalidate } = useFetch<ChiffaResponse>(
    "https://athena.chiffa.moe/api/changelogs/current",
  );

  if (!data) {
    return (
      <Widget.Stats isLoading={isLoading}>
        <Widget.EmptyState title={error ? "Error" : "Loading"} />
      </Widget.Stats>
    );
  }

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Browser" url="https://arewelazeryet.chiffa.moe" />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <Widget.Stats.Item title="Lazer" color="#f6a" value={data.lazer.toString()} fraction={data.ratio} />
      <Widget.Stats.Item title="Stable" color="#6cf" value={data.stable.toString()} fraction={1 - data.ratio} />
      <Widget.Stats.Item title="Total" value={data.sum.toString()} />
    </Widget.Stats>
  );
}
