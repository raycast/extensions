import { Action, ActionPanel, List } from "@raycast/api";
import { useState } from "react";
import { Cursor, request, Song } from "./nori";
import { Empty, MusicRow, useRead } from "./ui";

export default function History() {
  const [after, setAfter] = useState<Cursor>();
  const [earlierPages, setEarlierPages] = useState<Song[]>([]);
  const { data, error, busy, refresh } = useRead(
    () => request("history", { after }),
    String(after),
  );
  // Keep the scroll position and update every occurrence of the edited song.
  const [edits, setEdits] = useState<Record<string, Song>>({});
  function update(song: Song) {
    setEdits((previous) => ({ ...previous, [song.id]: song }));
  }
  const rows = earlierPages.concat(data?.rows ?? []);
  return (
    <List
      isLoading={busy}
      searchBarPlaceholder="Find a song in listening history"
      pagination={{
        pageSize: 100,
        hasMore: !!data?.next && !busy,
        onLoadMore() {
          if (!data?.next || busy) return;
          setEarlierPages(rows);
          setAfter(data.next);
        },
      }}
    >
      {!busy && (
        <Empty
          title="No plays on this Mac yet"
          error={error}
          refresh={refresh}
        />
      )}
      {rows.map((song, i) => (
        <MusicRow key={i} item={edits[song.id] ?? song} refresh={update} />
      ))}
      {error && rows.length > 0 && (
        <List.Item
          title={error}
          actions={
            <ActionPanel>
              <Action title="Retry" onAction={refresh} />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
