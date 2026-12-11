import { Action, ActionPanel, getPreferenceValues, Icon, List, open } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { searchNotes } from "./lib/api";
import { noteLink } from "./lib/links";

const KIND: Record<string, string> = {
  transcript: "Transcript",
  note: "Note",
  decision: "Decision",
  action_item: "Action item",
  task: "Action item",
  slide: "Slide",
  summary: "Summary",
  chapter: "Chapter",
  page: "Page",
};

/** A kind the map does not know is shown as plain words, never as the raw key. */
export const kindLabel = (kind: string): string => {
  if (KIND[kind]) return KIND[kind];
  const words = kind.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Note";
};

export default function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const [q, setQ] = useState("");
  const { data, isLoading } = usePromise(
    async (text: string) => (text.trim().length >= 2 ? searchNotes(prefs, text) : []),
    [q],
  );
  return (
    <List
      isLoading={isLoading}
      onSearchTextChange={setQ}
      throttle
      searchBarPlaceholder="Search your meetings and notes"
    >
      {q.trim().length < 2 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search your notes"
          description="Type a word, a name or a sentence."
        />
      ) : (
        (data ?? []).map((hit) => (
          <List.Item
            key={`${hit.kind}-${hit.id}`}
            icon={Icon.Document}
            title={hit.title || "Untitled"}
            subtitle={(hit.snippet ?? "").replace(/\[\[|\]\]/g, "")}
            accessories={[
              { tag: kindLabel(hit.kind) },
              ...(hit.occurredAt ? [{ date: new Date(hit.occurredAt) }] : []),
            ]}
            actions={
              <ActionPanel>
                {hit.meetingId && (
                  <Action
                    title="Open in Notrilo"
                    icon={Icon.AppWindow}
                    onAction={() => open(noteLink(hit.meetingId!))}
                  />
                )}
                <Action.CopyToClipboard title="Copy Text" content={(hit.snippet ?? "").replace(/\[\[|\]\]/g, "")} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}
