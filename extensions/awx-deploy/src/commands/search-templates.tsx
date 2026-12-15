import { ActionPanel, Icon, List, Toast, showToast } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { useState } from "react";
import { TemplateRow, templateKey } from "../components/template-rows";
import {
  TypeFilterActions,
  TypeFilterDropdown,
  searchPlaceholder,
  typeParam,
  useTypeFilter,
} from "../components/type-filter";
import { useFavourites } from "../common/favourites";
import { Paginated, UnifiedJobTemplate, apiBase, authHeaders } from "../common/awx";

const PAGE_SIZE = 30;

export default function SearchTemplates() {
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useTypeFilter("search-templates-type-filter");
  const { isFavourite, toggle } = useFavourites();

  const { isLoading, data, pagination, revalidate } = useFetch(
    (options: { page: number }) => {
      const params = new URLSearchParams({
        page: String(options.page + 1),
        page_size: String(PAGE_SIZE),
        order_by: "name",
        type: typeParam(typeFilter),
      });
      if (searchText.trim()) params.set("search", searchText.trim());
      return `${apiBase()}/unified_job_templates/?${params.toString()}`;
    },
    {
      headers: authHeaders(),
      keepPreviousData: true,
      mapResult(result: Paginated<UnifiedJobTemplate>) {
        return { data: result.results, hasMore: Boolean(result.next) };
      },
      onError(error) {
        showToast({ style: Toast.Style.Failure, title: "Failed to load", message: error.message });
      },
    },
  );

  const filterActions = <TypeFilterActions value={typeFilter} onChange={setTypeFilter} />;

  return (
    <List
      isLoading={isLoading}
      pagination={pagination}
      throttle
      searchBarPlaceholder={searchPlaceholder(typeFilter)}
      onSearchTextChange={setSearchText}
      searchBarAccessory={<TypeFilterDropdown value={typeFilter} onChange={setTypeFilter} />}
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="Nothing found"
        actions={<ActionPanel>{filterActions}</ActionPanel>}
      />
      {data?.map((t) => (
        <TemplateRow
          key={templateKey(t)}
          template={t}
          isFavourite={isFavourite(t)}
          onToggleFavourite={() => toggle(t)}
          onRefresh={revalidate}
          extraActions={filterActions}
        />
      ))}
    </List>
  );
}
