import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { request } from "./nori";
import { rank } from "./rank";
import { Empty, MusicRow, inlineErrors } from "./ui";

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
  const [settled, setSettled] = useState("");
  useEffect(() => {
    if (!query) {
      setSettled("");
      return;
    }
    const timer = setTimeout(() => setSettled(query), 220);
    return () => clearTimeout(timer);
  }, [query]);
  const { data, isLoading, error, revalidate } = usePromise(
    async (term: string) => ({
      term,
      items: await (term
        ? request("search", { query: term })
        : request("quick")),
    }),
    [settled],
    inlineErrors,
  );
  const busy =
    query !== settled || isLoading || (!error && data?.term !== query);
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
          error={error?.message}
          refresh={revalidate}
        />
      )}
      {rank(
        data?.term === query ? data.items : [],
        query,
        query ? kind : "all",
      ).map((item) => (
        <MusicRow key={item.id} item={item} refresh={revalidate} showPin />
      ))}
    </List>
  );
}
