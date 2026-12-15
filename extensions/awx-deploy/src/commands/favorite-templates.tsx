import { Action, ActionPanel, Color, Icon, Keyboard, LaunchType, List, launchCommand } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { ReactNode } from "react";
import { TemplateRow, templateKey } from "../components/template-rows";
import {
  TypeFilterActions,
  TypeFilterDropdown,
  matchesTypeFilter,
  searchPlaceholder,
  useTypeFilter,
} from "../components/type-filter";
import { Favorite, useFavorites } from "../common/favorites";
import { awxOrigin, fetchTemplatesByIds } from "../common/awx";

export default function FavoriteTemplates() {
  const [typeFilter, setTypeFilter] = useTypeFilter("favorite-templates-type-filter");
  const { favorites, isLoading: favoritesLoading, isFavorite, toggle, remove } = useFavorites();

  const ids = favorites.map((f) => f.id).sort((a, b) => a - b);

  // Fetch the favorites' live rows, so the list shows each one's current name and last run.
  // The AWX URL is part of the arguments, so each instance has its own cached rows.
  const { isLoading, data, error, revalidate } = useCachedPromise(fetchTemplatesByIds, [awxOrigin(), ids], {
    execute: ids.length > 0,
    keepPreviousData: true,
    failureToastOptions: { title: "Failed to load favorites" },
  });

  const filterActions = <TypeFilterActions value={typeFilter} onChange={setTypeFilter} />;

  const live = (data ?? [])
    .filter((t) => isFavorite(t) && matchesTypeFilter(typeFilter, t.type))
    .sort((a, b) => a.name.localeCompare(b.name));
  // Favorites AWX did not return: deleted, or no longer visible to this token.
  // Only known once every requested ID has been looked up, so not while a load failed.
  const missing =
    data && !error
      ? favorites.filter(
          (f) => matchesTypeFilter(typeFilter, f.type) && !data.some((t) => t.id === f.id && t.type === f.type),
        )
      : [];

  return (
    <List
      isLoading={favoritesLoading || (ids.length > 0 && isLoading)}
      searchBarPlaceholder={searchPlaceholder(typeFilter, "Filter")}
      searchBarAccessory={<TypeFilterDropdown value={typeFilter} onChange={setTypeFilter} />}
    >
      <EmptyView
        hasFavorites={favorites.length > 0}
        error={data ? undefined : error}
        onRetry={revalidate}
        filterActions={filterActions}
      />
      {live.map((t) => (
        <TemplateRow
          key={templateKey(t)}
          template={t}
          isFavorite
          onToggleFavorite={() => toggle(t)}
          onRefresh={revalidate}
          extraActions={filterActions}
        />
      ))}
      {missing.length > 0 && (
        <List.Section title="Unavailable" subtitle="Deleted in AWX, or no longer visible to your token">
          {missing.map((f) => (
            <MissingRow key={templateKey(f)} favorite={f} onRemove={() => remove(f)} filterActions={filterActions} />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function EmptyView({
  hasFavorites,
  error,
  onRetry,
  filterActions,
}: {
  hasFavorites: boolean;
  error?: Error;
  onRetry: () => void;
  filterActions: ReactNode;
}) {
  if (!hasFavorites) {
    return (
      <List.EmptyView
        icon={Icon.Star}
        title="No favorites yet"
        description="In Search Templates, press ⌘⇧P on a workflow or job template to add it here."
        actions={
          <ActionPanel>
            <Action title="Open Search Templates" icon={Icon.MagnifyingGlass} onAction={openSearchTemplates} />
          </ActionPanel>
        }
      />
    );
  }
  if (error) {
    return (
      <List.EmptyView
        icon={{ source: Icon.Warning, tintColor: Color.Red }}
        title="Couldn't load favorites"
        description={error.message}
        actions={
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List.EmptyView
      icon={Icon.Star}
      title="No matching favorites"
      actions={<ActionPanel>{filterActions}</ActionPanel>}
    />
  );
}

async function openSearchTemplates() {
  try {
    await launchCommand({ name: "search-templates", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Search Templates" });
  }
}

function MissingRow({
  favorite,
  onRemove,
  filterActions,
}: {
  favorite: Favorite;
  onRemove: () => void;
  filterActions: ReactNode;
}) {
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title={favorite.name}
      subtitle={favorite.type === "workflow_job_template" ? "Workflow" : "Job Template"}
      actions={
        <ActionPanel>
          <Action
            title="Remove from Favorites"
            icon={Icon.StarDisabled}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Pin}
            onAction={onRemove}
          />
          {filterActions}
        </ActionPanel>
      }
    />
  );
}
