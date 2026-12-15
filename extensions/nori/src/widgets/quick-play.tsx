import { Action, ActionPanel, Widget } from "@raycast/api";
import { request } from "../nori";
import { musicIcon, openCommand, PlayActions, useRead } from "../ui";
export default function QuickPlay() {
  const { data, busy, error } = useRead(() => request("quick"));
  return (
    <Widget.List
      layout="rows"
      isLoading={busy}
      actions={
        <ActionPanel>
          <Action title="Search Music" onAction={() => openCommand("search")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Open nori" : "Pin music or start listening"}
        subtitle={error}
      />
      {data?.slice(0, 3).map((item) => (
        <Widget.List.Item
          key={item.id}
          id={item.id}
          title={item.title}
          icon={musicIcon(item)}
          subtitle={item.artist}
          actions={
            <ActionPanel>
              <PlayActions item={item} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
