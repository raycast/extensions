import { Action, ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { ClipActionPanel } from "../lib/clip-actions";
import { fetchRecentClips, iconForKind, labelForKind } from "../lib/clipboard-history";

export default function RecentClipsWidget() {
  const { hideImageNames } = getPreferenceValues<Preferences.Widgets.RecentClips>();
  const {
    data: clips,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(fetchRecentClips, [], {
    // A failure toast throws during a widget refresh. Keep the card up instead.
    onError: () => {},
  });

  useEffect(() => {
    const timer = setInterval(() => {
      void revalidate();
    }, 10_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const failure = error instanceof Error ? error.message : undefined;
  const isEmpty = !isLoading && !failure && (!clips || clips.length === 0);

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {failure ? (
        <Widget.EmptyState title="Couldn't read clipboard" subtitle={failure} />
      ) : isEmpty ? (
        <Widget.EmptyState
          title="No clipboard history"
          subtitle="Enable Raycast Clipboard History and copy something to see it here."
        />
      ) : null}
      {clips?.map((clip) => (
        <Widget.List.Item
          key={clip.id}
          id={clip.id}
          title={hideImageNames && clip.kind === "image" ? "Image" : clip.title}
          icon={{ value: iconForKind(clip.kind), tooltip: labelForKind(clip.kind) }}
          actions={<ClipActionPanel clip={clip} onRefresh={revalidate} />}
        />
      ))}
    </Widget.List>
  );
}
