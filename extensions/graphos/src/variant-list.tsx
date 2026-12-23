import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, List, LocalStorage } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { ExploreVariantActions } from "./explore-variant";
import { fetchOrganizations } from "./graphs";
import { usePlatformList } from "./use-platform-list";

const FAVORITES_KEY = "favorite-variants";

async function loadFavorites(): Promise<string[]> {
  const stored = await LocalStorage.getItem<string>(FAVORITES_KEY);
  return stored ? JSON.parse(stored) : [];
}

async function openSearchGraphs() {
  try {
    await launchCommand({ name: "search-graphs", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open Search Graphs" });
  }
}

export function VariantList({ favoritesOnly = false }: { favoritesOnly?: boolean }) {
  const [organizationId, setOrganizationId] = useState("");
  const updatingFavorites = useRef(false);
  const favorites = usePromise(loadFavorites, [], {
    failureToastOptions: { title: "Couldn't load favorites" },
  });
  const {
    data = [],
    isLoading,
    errorView,
    revalidate,
  } = usePlatformList(fetchOrganizations, [], "Couldn't load graphs");
  if (errorView) {
    return errorView;
  }

  const selected = data.find((org) => org.id === organizationId);
  const organizations = selected ? [selected] : data;
  const hasVariants = organizations.some((org) => org.variantCount > 0);
  const pinnedRefs = new Set(favorites.data);

  async function toggleFavorite(graphRef: string) {
    if (!favorites.data || updatingFavorites.current) return;
    updatingFavorites.current = true;
    try {
      const next = pinnedRefs.has(graphRef)
        ? favorites.data.filter((ref) => ref !== graphRef)
        : [...favorites.data, graphRef];
      await favorites.mutate(LocalStorage.setItem(FAVORITES_KEY, JSON.stringify(next)), {
        optimisticUpdate: () => next,
        shouldRevalidateAfter: false,
      });
    } catch (error) {
      await showFailureToast(error, { title: "Couldn't update favorites" });
    } finally {
      updatingFavorites.current = false;
    }
  }

  const groups = organizations.map((org) => {
    const items = org.graphs.flatMap((graph) =>
      graph.variants.flatMap((variant) => {
        const graphRef = `${graph.id}@${variant.name}`;
        const pinned = pinnedRefs.has(graphRef);
        if (favoritesOnly && !pinned) return [];
        const row = (
          <List.Item
            key={graphRef}
            id={graphRef}
            icon={pinned ? Icon.Pin : { source: Icon.Layers, tintColor: Color.SecondaryText }}
            title={graph.title}
            subtitle={graphRef}
            keywords={[graph.id, variant.name, graphRef, org.name]}
            accessories={pinned ? [{ text: org.name }, { tag: variant.name }] : [{ tag: variant.name }]}
            actions={
              <ExploreVariantActions graphRef={graphRef} variants={graph.variants}>
                {favorites.data && (
                  <Action
                    title={pinned ? "Unpin Variant" : "Pin Variant"}
                    icon={pinned ? Icon.PinDisabled : Icon.Pin}
                    onAction={() => toggleFavorite(graphRef)}
                  />
                )}
                {favorites.error && (
                  <Action title="Reload Favorites" icon={Icon.ArrowClockwise} onAction={() => favorites.revalidate()} />
                )}
              </ExploreVariantActions>
            }
          />
        );
        return { pinned, row };
      }),
    );
    return { id: org.id, name: org.name, items };
  });
  const pinned = groups.flatMap(({ items }) => items.filter((item) => item.pinned).map((item) => item.row));

  if (favoritesOnly) {
    const loading = isLoading || favorites.isLoading;
    return (
      <List isLoading={loading} searchBarPlaceholder="Search favorite variants">
        {!loading && (
          <List.EmptyView
            icon={Icon.Pin}
            title={
              favorites.error
                ? "Couldn't load favorites"
                : pinned.length
                  ? "No matching favorites"
                  : "No favorites available"
            }
            description={
              favorites.error
                ? "Reload favorites to try again."
                : pinned.length
                  ? "Try a graph name or variant."
                  : "In Search Graphs, select a variant and choose Pin Variant from Actions."
            }
            actions={
              <ActionPanel>
                {favorites.error && (
                  <Action title="Reload Favorites" icon={Icon.ArrowClockwise} onAction={() => favorites.revalidate()} />
                )}
                <Action title="Search Graphs" icon={Icon.MagnifyingGlass} onAction={openSearchGraphs} />
              </ActionPanel>
            }
          />
        )}
        {pinned}
      </List>
    );
  }

  return (
    <List
      filtering={{ keepSectionOrder: true }}
      isLoading={isLoading || favorites.isLoading}
      searchBarPlaceholder="Search graphs and variants"
      searchBarAccessory={
        data.length > 1 ? (
          <List.Dropdown
            tooltip="Filter by Organization"
            value={selected?.id ?? ""}
            onChange={setOrganizationId}
            storeValue={false}
          >
            <List.Dropdown.Item title="All Organizations" value="" />
            <List.Dropdown.Section title="Organizations">
              {data.map((org) => (
                <List.Dropdown.Item key={org.id} value={org.id} title={`${org.name} (${org.variantCount})`} />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {!isLoading && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title={hasVariants ? "No matching variants" : "No variants available"}
          description={
            hasVariants
              ? "Try a graph name, variant, or graph ref."
              : "Check that your GraphOS account has access to a graph variant."
          }
          actions={
            <ActionPanel>
              {selected && (
                <Action title="Show All Organizations" icon={Icon.Layers} onAction={() => setOrganizationId("")} />
              )}
              <Action title="Refresh Graphs" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
            </ActionPanel>
          }
        />
      )}
      {pinned.length > 0 && <List.Section title="Favorites">{pinned}</List.Section>}
      {groups.map(({ id, name, items }) => (
        <List.Section key={id} title={name}>
          {items.filter((item) => !item.pinned).map((item) => item.row)}
        </List.Section>
      ))}
    </List>
  );
}
