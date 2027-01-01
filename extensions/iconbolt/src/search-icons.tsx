import { Grid, Icon, type LaunchProps } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { IconGridItem } from "./components/icon-grid-item";
import { LoadError } from "./components/load-error";
import { useIconSets, useRecentIcons } from "./lib/hooks";
import { type IconRef, styles } from "./lib/icons";
import { searchIcons } from "./lib/search";
import { searchLimit } from "./lib/search-server";

/** As on the website; one letter would find nearly everything. */
const minQueryLength = 2;

export default function SearchIcons({ fallbackText = "" }: LaunchProps) {
  const [searchText, setSearchText] = useState(fallbackText);
  const [style, setStyle] = useState("");
  const { sets } = useIconSets();
  const { recentIcons } = useRecentIcons();
  const query = searchText.trim();
  const searching = query.length >= minQueryLength;
  const {
    data: pages = [],
    isLoading,
    error,
    pagination,
    revalidate,
  } = useCachedPromise(searchIcons, [query, style], {
    execute: searching,
    keepPreviousData: true,
    failureToastOptions: {
      title: "Could not search",
      // The default would only ask for the page that failed and drop the others.
      primaryAction: {
        title: "Try Again",
        onAction: (toast) => {
          void toast.hide();
          void revalidate();
        },
      },
    },
  });

  const failed = error && !isLoading;
  // The last search's icons stay while the next one loads, but not if it fails.
  const outdated = pages[0]?.query !== query || pages[0].style !== style;

  const items = (list: IconRef[]) =>
    list.map((icon) => (
      <IconGridItem key={`${icon.set}/${icon.slug}`} icon={icon} set={sets.find(({ slug }) => slug === icon.set)} />
    ));

  return (
    <Grid
      columns={6}
      inset={Grid.Inset.Large}
      isLoading={isLoading}
      filtering={false}
      throttle
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search 150,000+ free icons"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Style" storeValue onChange={setStyle}>
          <Grid.Dropdown.Item title="All Styles" value="" />
          {styles.map(({ slug, name }) => (
            <Grid.Dropdown.Item key={slug} title={name} value={slug} />
          ))}
        </Grid.Dropdown>
      }
      pagination={
        searching && pagination
          ? {
              pageSize: searchLimit,
              // After a failure the next page would replace the others.
              hasMore: pagination.hasMore && !error,
              // Asking for a page while one loads would drop the one loading.
              onLoadMore: () => !isLoading && pagination.onLoadMore(),
            }
          : undefined
      }
    >
      {searching ? (
        !(failed && outdated) && (
          <Grid.Section title="Icons" subtitle={pages[0]?.total.toLocaleString("en-US")}>
            {items(pages.flatMap(({ icons }) => icons))}
          </Grid.Section>
        )
      ) : query ? null : (
        <Grid.Section title="Recently Used">{items(recentIcons)}</Grid.Section>
      )}
      {!searching ? (
        <Grid.EmptyView
          icon={Icon.MagnifyingGlass}
          title="Search Free Icons"
          description={
            query ? "Type at least 2 characters." : "Type what you need, such as “arrow left” or “calendar”."
          }
        />
      ) : failed ? (
        <LoadError title="Could Not Search" error={error} onRetry={revalidate} />
      ) : (
        <Grid.EmptyView
          title={isLoading ? "Searching…" : "No Icons Found"}
          description={isLoading ? undefined : "Try another word or style."}
        />
      )}
    </Grid>
  );
}
