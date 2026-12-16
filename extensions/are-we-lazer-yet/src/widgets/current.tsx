import { Action, ActionPanel, Widget } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { ChiffaResponse } from "./types";

export default function TopStories() {
  const { data, isLoading, error } = useFetch<ChiffaResponse>("https://athena.chiffa.moe/api/changelogs/current");

  if (!data) {
    return (
      <Widget.Stats isLoading={isLoading}>
        <Widget.Stats.Item title={error ? "Error" : "Loading"} value={error ? error.message : "…"} />
      </Widget.Stats>
    );
  }

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open in Browser" url="https://arewelazeryet.chiffa.moe" />
        </ActionPanel>
      }
    >
      <Widget.Stats.Item title="Lazer" color="#f6a" value={data.lazer.toString()} fraction={data.ratio} />
      <Widget.Stats.Item title="Stable" color="#6cf" value={data.stable.toString()} fraction={1 - data.ratio} />
      <Widget.Stats.Item title="Total" value={data.sum.toString()} />
    </Widget.Stats>
  );
}
