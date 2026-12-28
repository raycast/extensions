import { Grid } from "@raycast/api";
import { useState } from "react";
import { LoadError } from "./components/load-error";
import { SetGridItem } from "./components/set-grid-item";
import { useIconSets } from "./lib/hooks";
import { filterByName, type IconSet, styles } from "./lib/icons";

/** Few, as each set shown for the first time loads nine icons. */
const pageSize = 12;

export default function BrowseIconSets() {
  const { sets, isLoading, error, revalidate } = useIconSets();
  const [query, setQuery] = useState("");
  const [style, setStyle] = useState("");
  const [pages, setPages] = useState(1);
  const found = filterByName(
    sets.filter((set) => !style || set.style === style),
    query,
  ).sort((a, b) => Number(b.featured) - Number(a.featured));
  const shown = found.slice(0, pages * pageSize);
  const items = (list: IconSet[]) => list.map((set) => <SetGridItem key={set.slug} set={set} />);
  return (
    <Grid
      columns={3}
      aspectRatio="4/3"
      isLoading={isLoading}
      filtering={false}
      searchBarPlaceholder="Search icon sets"
      onSearchTextChange={(text) => {
        setQuery(text);
        setPages(1);
      }}
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Style"
          storeValue
          onChange={(value) => {
            setStyle(value);
            setPages(1);
          }}
        >
          <Grid.Dropdown.Item title="All Styles" value="" />
          {styles.map(({ slug, name }) => (
            <Grid.Dropdown.Item key={slug} title={name} value={slug} />
          ))}
        </Grid.Dropdown>
      }
      pagination={{ pageSize, hasMore: shown.length < found.length, onLoadMore: () => setPages((count) => count + 1) }}
    >
      {error && !isLoading && !sets.length ? (
        <LoadError title="Could Not Load the Icon Sets" error={error} onRetry={revalidate} />
      ) : (
        <Grid.EmptyView title={isLoading ? "Loading Icon Sets…" : "No Icon Sets Found"} />
      )}
      <Grid.Section title="Featured">{items(shown.filter((set) => set.featured))}</Grid.Section>
      <Grid.Section title="Other Sets">{items(shown.filter((set) => !set.featured))}</Grid.Section>
    </Grid>
  );
}
