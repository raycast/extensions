import { List } from "@raycast/api";
import { useState } from "react";
import { request } from "./nori";
import { rank } from "./rank";
import { Empty, MusicRow, useRead } from "./ui";

const categories = {
  all: "All",
  song: "Songs",
  album: "Albums",
  artist: "Artists",
  playlist: "Playlists",
};

export default function Search() {
  const [text, setText] = useState("");
  const [kind, setKind] = useState("all");
  const query = text.trim();
  const { data, busy, error, refresh } = useRead(
    () => (query ? request("search", { query }) : request("quick")),
    query,
    query ? 220 : 0,
  );
  return (
    <List
      isLoading={busy}
      searchBarPlaceholder="Songs, albums, artists, playlists"
      filtering={false}
      onSearchTextChange={setText}
      searchBarAccessory={
        query ? (
          <List.Dropdown
            tooltip="Filter results"
            value={kind}
            onChange={setKind}
          >
            {Object.entries(categories).map(([value, title]) => (
              <List.Dropdown.Item key={value} title={title} value={value} />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {!busy && (
        <Empty
          title={query ? "No matches" : "Search your library"}
          error={error}
          refresh={refresh}
        />
      )}
      {rank(data ?? [], query, query ? kind : "all").map((item) => (
        <MusicRow key={item.id} item={item} refresh={refresh} showPin />
      ))}
    </List>
  );
}
