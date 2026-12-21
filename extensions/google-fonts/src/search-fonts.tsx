import { useMemo, useState } from "react";
import { Action, ActionPanel, Grid, Icon, Keyboard, openExtensionPreferences, type LaunchProps } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { FontActions } from "./actions/FontActions";
import { cmdShift, CopyErrorAction } from "./components/actions";
import { previewContent, stateBadge, TINT } from "./components/badges";
import { useCatalog } from "./hooks/useCatalog";
import { useInstalled } from "./hooks/useInstalled";
import { usePreviews } from "./hooks/usePreviews";
import type { Category, Family } from "./types/catalog";
import { formatCount, plural } from "./utils/format";
import type { InstallState } from "./utils/installState";
import type { PreviewState } from "./utils/preview";
import {
  decodeFilter,
  encodeFilter,
  isNew,
  NEW_WINDOW_DAYS,
  searchFamilies,
  SORT_LABELS,
  sortLabel,
  type Filter,
  type SortOrder,
} from "./utils/search";
import { tagGroups } from "./utils/tags";
import { ManageFonts } from "./views/ManageFonts";
import { StylePicker } from "./views/StylePicker";

const CATEGORIES: Category[] = ["Sans Serif", "Serif", "Display", "Handwriting", "Monospace"];

const DIM = { light: "#00000059", dark: "#FFFFFF59", adjustContrast: false };

function tileContent(family: Family, preview: PreviewState | undefined, install?: InstallState) {
  const inactive = install?.kind === "library" && install.active === false;
  return previewContent(family, preview, { tint: inactive ? DIM : TINT });
}

function stateAccessory(install?: InstallState): Grid.Item.Props["accessory"] {
  if (!install) return undefined;
  const { source, tintColor, tooltip } = stateBadge(install);
  return { icon: { source, tintColor }, tooltip };
}

function withStatus(subtitle: string, install?: InstallState): string {
  if (!install) return subtitle;
  if (install.kind === "system") return `${subtitle} · ${install.homebrew.length > 0 ? "Homebrew" : "Always On"}`;
  if (install.outdated) return `${subtitle} · Update`;
  if (install.active === undefined) return `${subtitle} · Status Unknown`;
  return `${subtitle} · ${install.active ? "Active" : "Inactive"}`;
}

const ADDED = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function tileSubtitle(family: Family, filter: Filter): string {
  if (filter.kind === "new" && family.dateAdded)
    return `Added ${ADDED.format(new Date(`${family.dateAdded}T00:00:00Z`))}`;
  return family.axes.length > 0 ? "Variable" : plural(family.styles.length, "style", "styles");
}

export default function Command(props: LaunchProps) {
  const { families, isLoading, error, refresh, retry } = useCatalog();
  // Opened from Manage Google Fonts with a query ("Search Google Fonts for …"): start with it typed in.
  const [query, setQuery] = useState(props.fallbackText ?? "");
  const [filterValue, setFilterValue] = useState("all");
  const [sort, setSort] = useCachedState<SortOrder>("sort", "popular");
  const installed = useInstalled(families);

  const filter = decodeFilter(filterValue);
  const results = useMemo(() => searchFamilies(families, query, filter, sort), [families, query, filterValue, sort]);
  const groups = useMemo(() => tagGroups(families), [families]);
  const newCount = useMemo(() => families.filter((f) => isNew(f)).length, [families]);
  const categoryCounts = useMemo(
    () => new Map(CATEGORIES.map((c) => [c, families.filter((f) => f.category === c).length])),
    [families],
  );
  const previews = usePreviews(families, results);

  const catalogActions = (
    <>
      <ActionPanel.Submenu title="Sort by…" icon={Icon.ArrowUp} shortcut={cmdShift("p")}>
        {(Object.keys(SORT_LABELS) as SortOrder[]).map((order) => (
          <Action
            key={order}
            title={SORT_LABELS[order]}
            icon={order === sort ? Icon.CheckCircle : Icon.Circle}
            onAction={() => setSort(order)}
          />
        ))}
      </ActionPanel.Submenu>
      <Action
        title="Refresh Catalog"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={refresh}
      />
    </>
  );

  const rendering =
    previews.total > 0 && previews.done < previews.total
      ? `Rendering previews ${formatCount(previews.done)} of ${formatCount(previews.total)}`
      : undefined;

  return (
    <Grid
      columns={4}
      aspectRatio="3/2"
      fit={Grid.Fit.Contain}
      inset={Grid.Inset.Medium}
      isLoading={isLoading}
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search families and designers…"
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Filter"
          // Opened from Manage with a query: search everything, and leave the remembered filter untouched.
          storeValue={!props.fallbackText}
          defaultValue={props.fallbackText ? "all" : undefined}
          onChange={setFilterValue}
        >
          <Grid.Dropdown.Item
            title={`All Fonts (${formatCount(families.length)})`}
            value="all"
            icon={Icon.AppWindowGrid3x3}
          />
          {newCount > 0 ? (
            <Grid.Dropdown.Item
              title={`What's New (${formatCount(newCount)})`}
              value="new"
              icon={Icon.Stars}
              keywords={["new", "recent", "latest"]}
            />
          ) : null}
          <Grid.Dropdown.Section title="Category">
            {CATEGORIES.map((category) => (
              <Grid.Dropdown.Item
                key={category}
                title={`${category} (${formatCount(categoryCounts.get(category) ?? 0)})`}
                value={encodeFilter({ kind: "category", category })}
              />
            ))}
          </Grid.Dropdown.Section>
          {groups.map((group) => (
            <Grid.Dropdown.Section key={group.label} title={group.label}>
              {group.tags.map((tag) => (
                <Grid.Dropdown.Item
                  key={tag.path}
                  title={`${tag.label} (${formatCount(tag.count)})`}
                  value={encodeFilter({ kind: "tag", path: tag.path })}
                />
              ))}
            </Grid.Dropdown.Section>
          ))}
        </Grid.Dropdown>
      }
    >
      {error && families.length === 0 ? (
        <Grid.EmptyView
          icon={Icon.WifiDisabled}
          title="Couldn't Load Google Fonts"
          description="Check your connection, then try again."
          actions={
            <ActionPanel>
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
              <CopyErrorAction message={error} />
              <Action title="Add a Google Fonts API Key" icon={Icon.Key} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      ) : families.length > 0 && results.length === 0 ? (
        <Grid.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Fonts Match"
          description={
            query
              ? `Nothing matches "${query}" with this filter.`
              : filter.kind === "new"
                ? `Google hasn't added a family in the last ${NEW_WINDOW_DAYS} days.`
                : "No families have this tag yet."
          }
          actions={<ActionPanel>{catalogActions}</ActionPanel>}
        />
      ) : null}
      <Grid.Section
        title={
          filter.kind === "new"
            ? `${plural(results.length, "family", "families")} added in the last ${NEW_WINDOW_DAYS} days · ${sortLabel(filter, sort)}`
            : `${plural(results.length, "family", "families")} · ${sortLabel(filter, sort)}`
        }
        subtitle={rendering}
      >
        {results.map((family) => (
          <Grid.Item
            key={family.family}
            title={family.family}
            subtitle={withStatus(tileSubtitle(family, filter), installed.states.get(family.family))}
            content={tileContent(family, previews.states.get(family.family), installed.states.get(family.family))}
            accessory={stateAccessory(installed.states.get(family.family))}
            actions={
              <FontActions
                childrenTitle="Catalog"
                family={family}
                stylePicker={<StylePicker family={family} />}
                lifecycle={{
                  state: installed.states.get(family.family),
                  onChanged: installed.refresh,
                  manage: <ManageFonts families={families} select={family.family} onChanged={installed.refresh} />,
                }}
              >
                {catalogActions}
              </FontActions>
            }
          />
        ))}
      </Grid.Section>
    </Grid>
  );
}
