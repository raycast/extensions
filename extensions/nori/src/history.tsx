import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { Cursor, request, Song } from "./nori";
import { Empty, MusicRow, inlineErrors } from "./ui";

export default function History() {
  const {
    data: rows = [],
    error,
    isLoading,
    pagination,
    revalidate,
  } = usePromise(
    () =>
      async ({ cursor }: { cursor?: Cursor }) => {
        const { rows, next } = await request("history", { after: cursor });
        return { data: rows, hasMore: next !== null, cursor: next };
      },
    [],
    inlineErrors,
  );
  // Keep the scroll position and update every occurrence of the edited song.
  const [edits, setEdits] = useState<Record<string, Song>>({});
  function update(song: Song) {
    setEdits((previous) => ({ ...previous, [song.id]: song }));
  }
  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Find a song in listening history"
      pagination={pagination}
    >
      {!isLoading && (
        <Empty
          title="No plays on this Mac yet"
          error={error?.message}
          refresh={revalidate}
        />
      )}
      {rows.map((song, i) => (
        <MusicRow key={i} item={edits[song.id] ?? song} refresh={update} />
      ))}
    </List>
  );
}
