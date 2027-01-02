import { Action, ActionPanel, Detail, Icon, List } from "@raycast/api";
import { usePromise, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { LoadFailedEmptyView } from "./components/load-failed-view";
import { callTool } from "./mcp/client";
import {
  ScratchpadNote,
  formatDateTime,
  isRecord,
  normalizeNote,
  parseList,
  toMarkdown,
} from "./mcp/normalize";

function NoteDetail({ note }: { note: ScratchpadNote }) {
  const { data, isLoading, error } = usePromise(
    async (noteId: string) => {
      const result = await callTool("get_scratchpad_note", {
        note_id: noteId,
      });
      const rec = isRecord(result.json) ? result.json : undefined;
      return (
        toMarkdown(rec?.content ?? rec?.text ?? rec?.note) ??
        (result.text || undefined)
      );
    },
    [note.id],
  );

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={note.title}
      markdown={`# ${note.title}\n\n${
        error ? `**Could not load the note.** ${error.message}` : (data ?? "")
      }`}
      actions={
        <ActionPanel>
          {data && (
            <Action.CopyToClipboard
              title="Copy Note"
              icon={Icon.CopyClipboard}
              content={data}
            />
          )}
          {data && (
            <Action.Paste
              title="Paste Note"
              icon={Icon.Clipboard}
              content={data}
            />
          )}
        </ActionPanel>
      }
    />
  );
}

export default function Command() {
  const [query, setQuery] = useState("");

  const { data, isLoading, pagination, error, revalidate } = useCachedPromise(
    (searchText: string) =>
      async ({ cursor }: { cursor?: string }) => {
        const result = await callTool("search_scratchpad_notes", {
          query: searchText.trim() || undefined,
          cursor,
          limit: 25,
        });
        const page = parseList(result.json, ["notes", "results", "items"]);
        return {
          data: page.items.map(normalizeNote),
          hasMore: page.hasMore,
          cursor: page.nextCursor,
        };
      },
    [query],
    { keepPreviousData: true },
  );

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search Scratchpad notes"
      throttle
    >
      {error && !data?.length ? (
        <LoadFailedEmptyView
          title="Could not load notes"
          error={error}
          onRetry={revalidate}
        />
      ) : (
        <List.EmptyView icon={Icon.Pencil} title="No notes found" />
      )}
      {(data ?? []).map((note) => (
        <List.Item
          key={note.id}
          title={note.title}
          subtitle={note.preview}
          accessories={[{ text: formatDateTime(note.modified) }]}
          actions={
            <ActionPanel>
              <Action.Push
                title="Open Note"
                icon={Icon.Eye}
                target={<NoteDetail note={note} />}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
