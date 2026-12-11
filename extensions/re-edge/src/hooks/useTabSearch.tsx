import { usePromise } from "@raycast/utils";
import { getOpenTabs } from "../actions";
import { NotInstalledError } from "../components";
import { SearchResult, Tab } from "../types/interfaces";
import { geNotInstalledMessage } from "../utils/messageUtils";

async function fetchTabs(query?: string): Promise<Tab[]> {
  let tabs = await getOpenTabs();

  if (query) {
    const q = query.toLowerCase();
    tabs = tabs.filter(
      (tab) => tab.title.toLowerCase().includes(q) || tab.urlWithoutScheme().toLowerCase().includes(q),
    );
  }
  return tabs;
}

export function useTabSearch(query?: string): SearchResult<Tab> {
  const { data, isLoading, error, revalidate } = usePromise(fetchTabs, [query]);

  const errorView = error?.message === geNotInstalledMessage() ? <NotInstalledError /> : undefined;

  return {
    data: data ?? [],
    isLoading,
    error: errorView ? undefined : error,
    errorView,
    revalidate,
  };
}
