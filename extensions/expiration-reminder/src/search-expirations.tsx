import { List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { listExpirations } from "./api/endpoints";
import { ExpirationListItem } from "./components/ExpirationListItem";
import { useDebouncedValue } from "./hooks/useDebouncedValue";

const MIN_QUERY = 2;

export default function SearchExpirationsCommand() {
  const [searchText, setSearchText] = useState("");
  const query = useDebouncedValue(searchText.trim(), 300);
  const abortable = useRef<AbortController | undefined>(undefined);

  const { isLoading, data } = usePromise(
    async (q: string) => {
      const res = await listExpirations({ term: q, paging: 50, sort: "name", signal: abortable.current?.signal });
      return res.expiration_items;
    },
    [query],
    { execute: query.length >= MIN_QUERY, abortable },
  );

  const items = data ?? [];
  const showHint = query.length > 0 && query.length < MIN_QUERY;

  return (
    <List
      isLoading={isLoading}
      throttle
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search expirations by name…"
    >
      {showHint ? (
        <List.EmptyView
          icon="icon.png"
          title="Keep typing…"
          description={`Enter at least ${MIN_QUERY} characters to search.`}
        />
      ) : !isLoading && query.length >= MIN_QUERY && items.length === 0 ? (
        <List.EmptyView icon="icon.png" title="No matches" description={`No expirations match “${query}”.`} />
      ) : (
        items.map((item) => <ExpirationListItem key={item.id} item={item} />)
      )}
    </List>
  );
}
