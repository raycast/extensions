import { getApplications, Icon, List } from "@raycast/api";
import { useCallback, useMemo } from "react";
import type { EntryRowData } from "$lib/components/entry";
import { FailureView } from "$lib/components/shared/failure-view";
import { useBridgeQuery } from "$lib/use-voyager";
import { asFailure, callBridge, homeDirectory, type BridgeDeps, type BridgeOutcome } from "$lib/voyager/bridge";
import { fillMissingLocationIcons } from "$lib/voyager/location-icons";
import { parseCatalog, parseLocations, type CatalogItem, type VoyagerLocation } from "$lib/voyager/protocol";
import { groupCatalog, browsablePinned } from "$lib/voyager/sections";
import { getThumbnail } from "$lib/voyager/thumbnails";
import { CollectionBrowser } from "../collection-browser";
import { DirectoryBrowser } from "../directory-browser";
import { ItemBrowserPresenter, type ItemBrowserSectionInput } from "../shared/item-browser";
import { pinnedEntry } from "../shared/pinned-entry";
import { useStoredViewMode } from "../shared/use-stored-view-mode";
import { EntryDetailPage } from "../entry-detail";
import { showOpenFailed, useVoyagerSession, VoyagerSessionProvider } from "../shared/voyager-session-context";

type RootData = { locations: VoyagerLocation[]; pinned: CatalogItem[] };

/** Loads locations and pinned tabs (folders and collections) in turn over the same connection. */
async function loadRoot(deps: BridgeDeps): Promise<BridgeOutcome<RootData>> {
  const locations = await callBridge("location.list", {}, parseLocations, deps);
  const locationFailure = asFailure(locations);
  if (locationFailure) return locationFailure;
  const catalog = await callBridge("work_catalog.list", {}, parseCatalog, deps);
  const catalogFailure = asFailure(catalog);
  if (catalogFailure) return catalogFailure;
  return {
    kind: "ok",
    value: {
      locations:
        locations.kind === "ok"
          ? await fillMissingLocationIcons(locations.value, homeDirectory(), getApplications, (path) =>
              getThumbnail(path, 256, { compact: true, iconOnly: true }),
            )
          : [],
      pinned: catalog.kind === "ok" ? browsablePinned(catalog.value) : [],
    },
  };
}

function locationEntry(location: VoyagerLocation): EntryRowData {
  return {
    id: `location:${location.path}`,
    name: location.name,
    kind: "folder",
    path: location.path,
    icon: location.icon,
  };
}

/** Browse Entries start list: group sections of pinned tabs (folders and collections) after the "Locations" section. */
export function LocationBrowser() {
  const session = useVoyagerSession();
  const query = useBridgeQuery<RootData>(() => loadRoot(session.deps));
  const { reload } = query;
  const reloadLocations = useCallback(() => reload(true), [reload]);
  const failure = asFailure(query.outcome);
  const data = query.outcome?.kind === "ok" ? query.outcome.value : undefined;

  const [viewMode, setViewMode] = useStoredViewMode();
  const { sections, pinnedItems } = useMemo(() => {
    const pinnedItems = new Map<string, CatalogItem>();
    const locations = data?.locations ?? [];
    const locationIcons = new Map(locations.map(({ path, icon }) => [path, icon]));
    const result: ItemBrowserSectionInput[] = [
      { key: "locations", title: "Locations", entries: locations.map(locationEntry) },
    ];
    for (const section of groupCatalog(data?.pinned ?? [])) {
      const entries = section.items.map((item) => {
        const entry = pinnedEntry(item);
        if (entry.path && !entry.icon) entry.icon = locationIcons.get(entry.path);
        pinnedItems.set(entry.id, item);
        return entry;
      });
      result.push({ key: section.key, title: section.title, entries });
    }
    return { sections: result, pinnedItems };
  }, [data]);

  const emptyView = failure ? (
    <FailureView failure={failure} address={session.address} onRetry={() => query.reload()} viewMode={viewMode} />
  ) : data ? (
    <List.EmptyView title="No Locations" icon={Icon.Folder} />
  ) : null;

  async function openInVoyager(entry: EntryRowData) {
    const pinned = pinnedItems.get(entry.id);
    if (!pinned) {
      if (entry.path) await session.openPath(entry.path, entry.kind);
      return;
    }
    const decision = await session.openPinned(pinned.targetToken);
    if (decision.kind === "target_missing" || decision.kind === "stale_target") {
      query.reload(true);
    } else if (
      decision.kind !== "opened" &&
      decision.kind !== "open_failed" &&
      decision.kind !== "failed" &&
      decision.kind !== "timed_out"
    ) {
      // Open failures were already reported by openPinned. Connection and setup problems are reported as a plain failure here too.
      await showOpenFailed();
    }
  }

  return (
    <ItemBrowserPresenter
      sections={failure ? [] : sections}
      isLoading={query.isLoading}
      searchBarPlaceholder="Search locations and pinned tabs"
      emptyView={emptyView}
      viewMode={viewMode}
      onViewModeChange={setViewMode}
      createDetailTarget={(entry) =>
        entry.path ? (
          <EntryDetailPage
            onOpenInVoyager={() => void openInVoyager(entry)}
            deps={session.deps}
            entry={{
              name: entry.name,
              path: entry.path,
              kind: entry.kind,
              size: entry.size,
              modifiedAt: entry.modifiedAt,
              tags: entry.tags,
            }}
          />
        ) : undefined
      }
      createDirectoryTarget={(entry) => {
        const pinned = pinnedItems.get(entry.id);
        if (pinned?.kind === "collection") {
          return (
            <VoyagerSessionProvider>
              <CollectionBrowser collection={pinned} onMissing={reloadLocations} />
            </VoyagerSessionProvider>
          );
        }
        return entry.path ? (
          // Pushed screens do not inherit the parent context, so wrap again.
          <VoyagerSessionProvider>
            <DirectoryBrowser path={entry.path} onMissing={() => query.reload(true)} />
          </VoyagerSessionProvider>
        ) : undefined;
      }}
      onOpenInVoyager={(entry) => void openInVoyager(entry)}
    />
  );
}
