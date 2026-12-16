import { Action, ActionPanel, Widget } from "@raycast/api";
import { request, time } from "../nori";
import { openCommand, useRead } from "../ui";

export default function LastSevenDays() {
  const { data, busy, error } = useRead(() => request("week"));
  return (
    <Widget.List
      layout="tiles"
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action
            title="Show Listening History"
            onAction={() => openCommand("history")}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="Open nori" subtitle={error} />
      {data && (
        <Widget.List.Item
          id="week"
          subtitle="Last 7 days on this Mac"
          title={`${time(data.ms)} · ${data.plays} ${data.plays === 1 ? "play" : "plays"}`}
        />
      )}
    </Widget.List>
  );
}
