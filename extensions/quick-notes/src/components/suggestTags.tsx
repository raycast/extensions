import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useStore } from "../hooks/useStore";
import type { Note } from "../lib/types";
import { showFailure } from "../services/feedback";
import { suggestTags, toggleSuggestedTag } from "../services/suggestions";
import { getTintColor } from "../utils/utils";

/** The tags Raycast AI proposes for a note. Nothing is applied until one is picked. */
export default function SuggestTags({ note }: { note: Note }) {
  const { notes, tags } = useStore();
  // The note as it is now, so that a tag shows as applied as soon as it is
  const current = notes.find((candidate) => candidate.id === note.id) ?? note;
  const {
    data: suggested = [],
    isLoading,
    error,
  } = usePromise(suggestTags, [note.id], {
    onError: (failure) => showFailure("No Tags Suggested", failure),
  });
  const emptyBecause = isLoading
    ? current.title
    : error
      ? error.message
      : "The AI found no other tags that fit this note";

  return (
    <List isLoading={isLoading} navigationTitle="Suggest Tags" searchBarPlaceholder="Filter the suggested tags">
      <List.EmptyView
        icon={Icon.Tag}
        title={isLoading ? "Asking AI for Tags…" : "No Tags Suggested"}
        description={emptyBecause}
      />
      <List.Section title={current.title} subtitle="Suggested tags">
        {suggested.map((tag) => {
          const applied = current.tags.includes(tag);
          const known = tags.find((candidate) => candidate.name === tag);
          return (
            <List.Item
              key={tag}
              title={tag}
              icon={
                applied
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : { source: Icon.Circle, tintColor: getTintColor(known?.color) }
              }
              accessories={[{ text: applied ? "On the note" : known ? "Existing tag" : "New tag" }]}
              actions={
                <ActionPanel>
                  <Action
                    title={applied ? "Remove Tag" : "Apply Tag"}
                    icon={{ source: Icon.Tag, tintColor: getTintColor("turquoise") }}
                    onAction={() => toggleSuggestedTag(current, tag)}
                  />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
