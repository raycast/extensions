import { Grid } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { getSetIcons } from "../lib/api";
import { filterByName, type IconSet } from "../lib/icons";
import { IconGridItem } from "./icon-grid-item";
import { LoadError } from "./load-error";

const pageSize = 96;

/**
 * Every icon of a set. The largest sets have thousands, too many for Raycast to
 * hold as grid items, so they are filtered here and shown a page at a time.
 */
export function SetIcons({ set }: { set: IconSet }) {
  const [query, setQuery] = useState("");
  const [pages, setPages] = useState(1);
  const {
    data: icons = [],
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(getSetIcons, [set.slug], {
    failureToastOptions: { title: `Could not load ${set.name}` },
  });
  const found = useMemo(() => filterByName(icons, query), [icons, query]);
  const shown = found.slice(0, pages * pageSize);
  return (
    <Grid
      columns={6}
      inset={Grid.Inset.Large}
      isLoading={isLoading}
      filtering={false}
      navigationTitle={set.name}
      searchBarPlaceholder={`Search ${set.count.toLocaleString("en-US")} icons in ${set.name}`}
      onSearchTextChange={(text) => {
        setQuery(text);
        setPages(1);
      }}
      pagination={{ pageSize, hasMore: shown.length < found.length, onLoadMore: () => setPages((count) => count + 1) }}
    >
      {error && !isLoading && !icons.length ? (
        <LoadError title="Could Not Load the Icons" error={error} onRetry={revalidate} />
      ) : (
        <Grid.EmptyView title={isLoading ? "Loading Icons…" : "No Icons Found"} />
      )}
      {shown.map((icon) => (
        <IconGridItem key={icon.slug} icon={icon} set={set} insideSet />
      ))}
    </Grid>
  );
}
