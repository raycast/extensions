import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  LaunchType,
  List,
  Toast,
  launchCommand,
  showToast,
} from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { ReactNode } from "react";
import { TemplateRow, templateKey } from "../components/template-rows";
import {
  TypeFilterActions,
  TypeFilterDropdown,
  matchesTypeFilter,
  searchPlaceholder,
  typeParam,
  useTypeFilter,
} from "../components/type-filter";
import { Favourite, useFavourites } from "../common/favourites";
import { Paginated, UnifiedJobTemplate, apiBase, authHeaders } from "../common/awx";

export default function FavouriteTemplates() {
  const [typeFilter, setTypeFilter] = useTypeFilter("favourite-templates-type-filter");
  const { favourites, isLoading: favouritesLoading, isFavourite, toggle, remove } = useFavourites();

  const ids = favourites.map((f) => f.id).join(",");
  const params = new URLSearchParams({
    id__in: ids,
    type: typeParam("all"),
    order_by: "name",
    page_size: "200",
  });

  // Fetch the favourites' live rows, so the list shows each one's current name and last run.
  const { isLoading, data, revalidate } = useFetch(`${apiBase()}/unified_job_templates/?${params.toString()}`, {
    headers: authHeaders(),
    execute: favourites.length > 0,
    keepPreviousData: true,
    mapResult(result: Paginated<UnifiedJobTemplate>) {
      return { data: result.results };
    },
    onError(error) {
      showToast({ style: Toast.Style.Failure, title: "Failed to load favourites", message: error.message });
    },
  });

  const filterActions = <TypeFilterActions value={typeFilter} onChange={setTypeFilter} />;

  const live = (data ?? []).filter((t) => isFavourite(t) && matchesTypeFilter(typeFilter, t.type));
  // Favourites AWX did not return: deleted, or no longer visible to this token.
  const missing = data
    ? favourites.filter(
        (f) => matchesTypeFilter(typeFilter, f.type) && !data.some((t) => t.id === f.id && t.type === f.type),
      )
    : [];

  return (
    <List
      isLoading={favouritesLoading || (favourites.length > 0 && isLoading)}
      searchBarPlaceholder={searchPlaceholder(typeFilter, "Filter")}
      searchBarAccessory={<TypeFilterDropdown value={typeFilter} onChange={setTypeFilter} />}
    >
      {favourites.length === 0 ? (
        <List.EmptyView
          icon={Icon.Star}
          title="No favourites yet"
          description="In Search Templates, press ⌘⇧P on a workflow or job template to add it here."
          actions={
            <ActionPanel>
              <Action
                title="Open Search Templates"
                icon={Icon.MagnifyingGlass}
                onAction={() => launchCommand({ name: "search-templates", type: LaunchType.UserInitiated })}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Star}
          title="No matching favourites"
          actions={<ActionPanel>{filterActions}</ActionPanel>}
        />
      )}
      {live.map((t) => (
        <TemplateRow
          key={templateKey(t)}
          template={t}
          isFavourite
          onToggleFavourite={() => toggle(t)}
          onRefresh={revalidate}
          extraActions={filterActions}
        />
      ))}
      {missing.length > 0 && (
        <List.Section title="Unavailable" subtitle="Deleted in AWX, or no longer visible to your token">
          {missing.map((f) => (
            <MissingRow key={templateKey(f)} favourite={f} onRemove={() => remove(f)} filterActions={filterActions} />
          ))}
        </List.Section>
      )}
    </List>
  );
}

function MissingRow({
  favourite,
  onRemove,
  filterActions,
}: {
  favourite: Favourite;
  onRemove: () => void;
  filterActions: ReactNode;
}) {
  return (
    <List.Item
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title={favourite.name}
      subtitle={favourite.type === "workflow_job_template" ? "Workflow" : "Job Template"}
      actions={
        <ActionPanel>
          <Action
            title="Remove from Favourites"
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
