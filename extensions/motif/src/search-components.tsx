import { Action, ActionPanel, Color, Grid, Icon, LaunchProps, LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast, useCachedPromise, useCachedState } from "@raycast/utils";
import { useRef, useState } from "react";
import { ComponentActions } from "./components/ComponentActions";
import { EmptyState } from "./components/EmptyState";
import { resolvedHome, search as searchMotif, shownByView, useCategories } from "./lib/cli";
import {
  ALL,
  CLIPS,
  FAVOURITES,
  categoryTitle,
  categoryTotals,
  filterFor,
  filterForFramework,
  filterLibrary,
  frameworkChoices,
  isOffered,
} from "./lib/filters";
import { frameworkName, mixesFrameworks } from "./lib/frameworks";
import { searchLink } from "./lib/links";
import { openInApp, useMotifApp } from "./lib/motif-app";
import { dyeFor } from "./lib/pattern";
import { licenceAccessory, tile } from "./lib/tile";
import { CategoryCounts, cardFromResult, sourceIdOf } from "./lib/types";

const PAGE_SIZE = 40;

const GRID_SIZES = [
  { columns: 2, title: "Extra Large" },
  { columns: 3, title: "Large" },
  { columns: 4, title: "Medium" },
  { columns: 5, title: "Small" },
];

type Props = LaunchProps<{
  arguments: Arguments.SearchComponents;
  /** Lets other commands open the search on a query or a library's source id. */
  launchContext?: { query?: string; library?: string };
}>;

export default function SearchComponents({ arguments: args, fallbackText, launchContext }: Props) {
  const asked = launchContext?.query || fallbackText || args.query || "";
  const [query, setQuery] = useState(asked);
  const [columns, setColumns] = useCachedState("grid-columns", 4);
  const [selected, setSelected] = useState<string | null>(null);
  const inApp = useMotifApp();

  const categories = useCategories();
  const [filter, setFilter] = useFilter(
    // The cached list may be older than the library this launch asks for.
    categories.isLoading ? undefined : categories.data,
    launchContext?.library,
    asked !== "",
  );
  const search = useSearch(query, filter);

  // Without its counts the dropdown is shorter, but the results are still good.
  const { error } = search;
  const isLoading = search.isLoading || categories.isLoading;
  const cards = error ? [] : (search.data ?? []).map(cardFromResult);
  const isMixed = mixesFrameworks(cards);
  const dyes = new Map(categories.data?.sources.map((source) => [source.id, source.dye]));
  const reload = () => {
    categories.revalidate();
    search.revalidate();
  };

  const searchInApp = inApp && query.trim() !== "" && (
    <Action
      title="Search in Motif"
      icon={Icon.MagnifyingGlass}
      shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      onAction={() => openInApp(searchLink(query.trim(), filterLibrary(filter)))}
    />
  );

  return (
    <Grid
      columns={columns}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={isLoading}
      pagination={search.pagination}
      onSelectionChange={setSelected}
      searchText={query}
      onSearchTextChange={setQuery}
      filtering={false}
      throttle
      searchBarPlaceholder="Describe the behavior: 3d tilt card, number counter, marquee…"
      searchBarAccessory={<FilterDropdown counts={categories.data} value={filter} onChange={setFilter} />}
    >
      {!isLoading && cards.length === 0 && (
        <EmptyState
          as={Grid.EmptyView}
          error={error}
          onRetry={reload}
          {...emptyText(query, filter, categories.data?.sources.length === 0)}
        >
          {categories.data?.sources.length === 0 ? (
            <Action
              title="Add Library"
              icon={Icon.Plus}
              onAction={async () => {
                try {
                  await launchCommand({ name: "add-library", type: LaunchType.UserInitiated });
                } catch (err) {
                  await showFailureToast(err, { title: "Could not open Add Library" });
                }
              }}
            />
          ) : (
            filter !== ALL && <Action title="Search All Libraries" icon={Icon.Layers} onAction={() => setFilter(ALL)} />
          )}
          {searchInApp}
        </EmptyState>
      )}
      {cards.map((card) => (
        <Grid.Item
          key={card.id}
          id={card.id}
          content={tile(card, dyeFor(sourceIdOf(card.id), dyes.get(sourceIdOf(card.id))), card.id === selected)}
          title={card.name}
          subtitle={[card.library, isMixed && frameworkName(card.framework)].filter(Boolean).join(" · ")}
          quickLook={card.preview ? { path: card.preview, name: card.name } : undefined}
          accessory={card.favourite ? FAVOURITE : licenceAccessory(card)}
          actions={
            <ComponentActions card={card} quickLook onChange={search.revalidate}>
              <ActionPanel.Section title="View">
                {searchInApp}
                <ActionPanel.Submenu
                  title="Grid Size"
                  icon={Icon.AppWindowGrid3x3}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
                >
                  {GRID_SIZES.map((size) => (
                    <Action
                      key={size.columns}
                      title={`${size.title} (${size.columns} Columns)`}
                      icon={size.columns === columns ? Icon.CheckCircle : Icon.Circle}
                      onAction={() => setColumns(size.columns)}
                    />
                  ))}
                </ActionPanel.Submenu>
              </ActionPanel.Section>
            </ComponentActions>
          }
        />
      ))}
    </Grid>
  );
}

const FAVOURITE = { icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" };

/** Pages of results. With an empty query, motif lists favourites and components with clips first. */
function useSearch(query: string, filter: string) {
  const abortable = useRef<AbortController>(null);
  const home = resolvedHome();
  return useCachedPromise(
    (_home: string, text: string, currentFilter: string) =>
      async ({ page }: { page: number }) => {
        const offset = page * PAGE_SIZE;
        const { results, total, totalIsLowerBound } = await searchMotif(
          { text, filter: currentFilter, limit: PAGE_SIZE, offset },
          abortable.current?.signal,
        );
        const more = offset + results.length < total || (totalIsLowerBound && results.length === PAGE_SIZE);
        return { data: results, hasMore: more };
      },
    [home, query.trim(), filter],
    { keepPreviousData: true, abortable, onError: shownByView },
  );
}

/**
 * The dropdown's value. It is remembered between launches here rather than
 * with Raycast's `storeValue`, which reports the stored value only after the
 * first search has already run without it. A launch that asks for something
 * starts from that, not from the remembered filter.
 */
function useFilter(counts: CategoryCounts | undefined, library: string | undefined, hasQuery: boolean) {
  const [remembered, remember] = useCachedState("grid-filter", ALL);
  const [chosen, choose] = useState(library ? filterFor(library) : hasQuery ? ALL : remembered);
  const filter = counts && !isOffered(chosen, counts) ? ALL : chosen;
  const change = (next: string) => {
    choose(next);
    remember(next);
  };
  return [filter, change] as const;
}

function emptyText(query: string, filter: string, noLibraries: boolean) {
  if (noLibraries) {
    return {
      icon: Icon.Box,
      title: "No Libraries Yet",
      description: "Add one to search its components. Press Enter to see popular libraries.",
    };
  }
  if (!query.trim() && filter === FAVOURITES) {
    return { icon: Icon.Star, title: "No Favorites Yet", description: "Press ⇧⌘F on a component to keep it here." };
  }
  if (!query.trim() && filter === CLIPS) {
    return {
      icon: Icon.Video,
      title: "No Clips Yet",
      description: "Clips come from videos that libraries ship. Run `motif clips` in a terminal to make missing ones.",
    };
  }
  return {
    title: "No Matches",
    description:
      filter === ALL
        ? "Try other words for it: modal or dialog, marquee or infinite scroll."
        : "Try other words, or press Enter to search all libraries.",
  };
}

function FilterDropdown({
  counts,
  value,
  onChange,
}: {
  counts?: CategoryCounts;
  value: string;
  onChange: (value: string) => void;
}) {
  const total = counts?.sources.reduce((sum, source) => sum + source.count, 0);
  return (
    <Grid.Dropdown tooltip="Show" value={value} onChange={onChange}>
      <Grid.Dropdown.Section>
        <Grid.Dropdown.Item
          title={total ? `All Libraries (${total})` : "All Libraries"}
          value={ALL}
          icon={Icon.Layers}
        />
        <Grid.Dropdown.Item title="Favorites" value={FAVOURITES} icon={Icon.Star} />
        <Grid.Dropdown.Item title="With Clips" value={CLIPS} icon={Icon.Video} />
        {/* Raycast needs an item for the current value, also before its library has loaded. */}
        {!isOffered(value, counts) && <Grid.Dropdown.Item title="Loading…" value={value} />}
      </Grid.Dropdown.Section>
      {counts && frameworkChoices(counts).length > 0 && (
        <Grid.Dropdown.Section title="Frameworks">
          {frameworkChoices(counts).map(({ framework, count }) => (
            <Grid.Dropdown.Item
              key={framework}
              title={`${frameworkName(framework) ?? "Unknown Framework"} (${count})`}
              value={filterForFramework(framework)}
              icon={Icon.Code}
            />
          ))}
        </Grid.Dropdown.Section>
      )}
      {counts && (
        <Grid.Dropdown.Section title="Categories">
          {categoryTotals(counts).map(([category, count]) => (
            <Grid.Dropdown.Item
              key={category}
              title={`${categoryTitle(category)} (${count})`}
              value={filterFor("", category)}
              icon={Icon.Tag}
            />
          ))}
        </Grid.Dropdown.Section>
      )}
      {counts?.sources.map((source) => (
        <Grid.Dropdown.Section key={source.id} title={source.name}>
          <Grid.Dropdown.Item title={`${source.name} (${source.count})`} value={filterFor(source.id)} icon={Icon.Box} />
          {counts.categories
            .filter((row) => row.sourceId === source.id)
            .map((row) => (
              <Grid.Dropdown.Item
                key={row.category}
                title={`${source.name} · ${categoryTitle(row.category)} (${row.count})`}
                value={filterFor(source.id, row.category)}
              />
            ))}
        </Grid.Dropdown.Section>
      ))}
    </Grid.Dropdown>
  );
}
