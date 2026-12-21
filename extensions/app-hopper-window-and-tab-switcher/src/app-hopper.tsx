import { ActionPanel, Icon, List } from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { useMemo } from "react";
import { useRaycastReappear } from "./helpers/use-raycast-reappear";
import { useWindowSearch } from "./use-window-search";
import { useApplicationSearch } from "./use-application-search";
import { groupApplications } from "./app-groups";
import { useRuntimeEnvironment } from "./runtime-environment";
import { RuntimeSetupView } from "./runtime-setup";
import { SearchResultItem } from "./search-result-item";
import { ManageBrowserIntegrationsAction } from "./manage-zen-integration";
import { createWindowActions, RefreshWindowsAction } from "./window-actions";

type CommandProps = Pick<LaunchProps<{ launchContext: { preview?: "loading" } }>, "launchContext">;

function emptySearchState(preparing: boolean, hasQuery: boolean, error?: string) {
  if (preparing)
    return { title: "Getting things ready…", description: "Your apps, windows and browser tabs will appear here." };
  if (error) return { title: "Failed to Load Applications", description: error };
  if (hasQuery) return { title: "No Results", description: "Try another app name, window title or URL." };
  return { title: "No Running Applications", description: "Open an app, then refresh the list." };
}

export default function Command({ launchContext }: CommandProps = {}) {
  const previewLoading = launchContext?.preview === "loading";
  const { status: runtimeStatus, revalidate: checkSetup } = useRuntimeEnvironment();
  const {
    windows,
    applications = [],
    applicationOrder = [],
    removeWindow,
    metadataByPid,
    browserCounts,
    browserTabs,
    searchPreview,
    axWindowsByPid,
    isApplicationPreview = false,
    isLoading,
    isFromCache = false,
    error,
    refreshWindows: reloadWindows,
  } = useWindowSearch(runtimeStatus.kind === "ready" && !previewLoading);
  const isCheckingSetup = previewLoading || runtimeStatus.kind === "checking";
  const isPreparing = isCheckingSetup || isLoading;

  const apps = useMemo(
    () =>
      (runtimeStatus.kind === "ready" || runtimeStatus.kind === "checking") && !previewLoading
        ? groupApplications(windows, metadataByPid, applicationOrder, applications)
        : [],
    [runtimeStatus.kind, previewLoading, windows, metadataByPid, applicationOrder, applications],
  );
  const rowData = useMemo(
    () => ({ browserTabs, browserCounts, axWindowsByPid, isFromCache, isLoading, searchPreview }),
    [browserTabs, browserCounts, axWindowsByPid, isFromCache, isLoading, searchPreview],
  );
  const search = useApplicationSearch({ apps, data: rowData, isPreparing, onRefresh: reloadWindows });
  useRaycastReappear(search.refresh, runtimeStatus.kind === "ready" && !previewLoading);

  if (runtimeStatus.kind !== "ready" && !isCheckingSetup) {
    return <RuntimeSetupView status={runtimeStatus} onCheck={checkSetup} />;
  }

  const actions = createWindowActions(removeWindow, search.refresh);
  const refreshAction = <RefreshWindowsAction onRefresh={search.refresh} />;
  const emptyState = emptySearchState(isPreparing, search.hasQuery, error);
  function renderSection(section: (typeof search.groups)[number]) {
    const items = section.items.map((row) => (
      <SearchResultItem
        key={row.id}
        result={row}
        data={rowData}
        evidence={search.evidenceByAppId?.get(row.app.id)}
        actions={actions}
        searchText={search.listProps.searchText}
        actionsEnabled={!isCheckingSetup && !isApplicationPreview}
      />
    ));
    if (section.title)
      return (
        <List.Section key={section.id} title={section.title}>
          {items}
        </List.Section>
      );
    return items;
  }

  return (
    <List
      // Raycast hides EmptyView while its loading bar is active.
      isLoading={isPreparing && search.hasResults}
      filtering={false}
      {...search.listProps}
      searchBarPlaceholder="Search apps, windows, tabs or URLs..."
      searchBarAccessory={
        <List.Dropdown
          {...search.arrangement}
          tooltip={search.hasQuery ? "Search results are ranked by relevance" : "Arrange Applications"}
          onChange={search.hasQuery ? undefined : search.arrangement.onChange}
        >
          {search.hasQuery ? (
            // Keep the native selection value stable so clearing search preserves the saved arrangement.
            <List.Dropdown.Item title="Relevance" value={search.arrangement.value} />
          ) : (
            <>
              <List.Dropdown.Item title="Recently Used" value="recent" />
              <List.Dropdown.Item title="Name A–Z" value="name" />
              <List.Dropdown.Item title="Browsers & Apps" value="type" />
              <List.Dropdown.Item title="By Space" value="space" />
            </>
          )}
        </List.Dropdown>
      }
    >
      {!search.hasResults ? (
        <List.EmptyView
          icon={!isPreparing && search.hasQuery ? Icon.MagnifyingGlass : Icon.AppWindow}
          {...emptyState}
          actions={
            isCheckingSetup ? undefined : (
              <ActionPanel>
                {refreshAction}
                <ManageBrowserIntegrationsAction />
              </ActionPanel>
            )
          }
        />
      ) : (
        search.groups.map(renderSection)
      )}
    </List>
  );
}
