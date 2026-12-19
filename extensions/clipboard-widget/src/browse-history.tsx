import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { ClipActionPanel } from "./lib/clip-actions";
import { fetchRecentClips, iconForKind, labelForKind } from "./lib/clipboard-history";

export default function BrowseHistory() {
  const [searchText, setSearchText] = useState("");
  const { data: clips, isLoading, revalidate } = useCachedPromise(fetchRecentClips, []);

  const filtered = useMemo(() => {
    if (!clips) {
      return [];
    }
    const query = searchText.trim().toLowerCase();
    if (!query) {
      return clips;
    }
    return clips.filter(
      (clip) =>
        clip.title.toLowerCase().includes(query) ||
        clip.detail.toLowerCase().includes(query) ||
        labelForKind(clip.kind).toLowerCase().includes(query),
    );
  }, [clips, searchText]);

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter recent clipboard entries…"
      onSearchTextChange={setSearchText}
      throttle
      actions={
        <ActionPanel>
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      <List.EmptyView
        title={clips?.length === 0 ? "No clipboard history" : "No matching entries"}
        description={
          clips?.length === 0
            ? "Raycast exposes up to 6 recent items (current + 5 prior). Enable Clipboard History in Raycast settings."
            : "Try a different search term."
        }
      />
      {filtered.map((clip) => (
        <List.Item
          key={clip.id}
          title={clip.detail !== clip.title ? { value: clip.title, tooltip: clip.detail } : clip.title}
          icon={{ value: iconForKind(clip.kind), tooltip: labelForKind(clip.kind) }}
          actions={<ClipActionPanel clip={clip} onRefresh={revalidate} />}
        />
      ))}
    </List>
  );
}
