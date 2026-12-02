import { Icon, List } from "@raycast/api";
import { useMemo, useState } from "react";
import type { EntryRowData } from "$lib/components/entry";
import { EntryList } from "$lib/components/entry";
import { FailureView } from "$lib/components/shared/failure-view";
import { SharedActionPanel } from "$lib/components/shared/action-panel";
import { useBridgeQuery } from "$lib/use-voyager";
import { asFailure, callBridge } from "$lib/voyager/bridge";
import { planRowActions } from "$lib/voyager/browse";
import { parseCatalog, type CatalogItem } from "$lib/voyager/protocol";
import { filterCatalog, groupCatalog } from "$lib/voyager/sections";
import { pinnedEntry } from "../shared/pinned-entry";
import { showOpenFailed, useVoyagerSession } from "../shared/voyager-session-context";

/** Shows pinned tabs in app order and groups, and opens the selected tab in Voyager. */
export function PinnedTabSearch() {
  const session = useVoyagerSession();
  const query = useBridgeQuery<CatalogItem[]>(() => callBridge("work_catalog.list", {}, parseCatalog, session.deps));
  const failure = asFailure(query.outcome);
  const items = query.outcome?.kind === "ok" ? query.outcome.value : [];
  const [removedTokens, setRemovedTokens] = useState<Set<string>>(new Set());
  const [searchText, setSearchText] = useState("");

  const { sections, tokens, hasPinnedTabs } = useMemo(() => {
    const tokens = new Map<string, string>();
    const visible = items.filter((item) => !removedTokens.has(item.targetToken));
    const grouped = groupCatalog(filterCatalog(visible, searchText));
    const sections = grouped.map((group) => ({
      key: group.key,
      title: group.title,
      entries: group.items.map((item) => {
        const entry = pinnedEntry(item);
        tokens.set(entry.id, item.targetToken);
        return entry;
      }),
    }));
    return { sections, tokens, hasPinnedTabs: visible.length > 0 };
  }, [items, removedTokens, searchText]);

  async function openPinnedTab(entry: EntryRowData) {
    const token = tokens.get(entry.id);
    if (!token) return;
    const decision = await session.openPinned(token);
    if (decision.kind === "target_missing" || decision.kind === "stale_target") {
      if (decision.kind === "target_missing") setRemovedTokens((current) => new Set([...current, token]));
      query.reload(true);
    } else if (
      decision.kind !== "opened" &&
      decision.kind !== "open_failed" &&
      decision.kind !== "failed" &&
      decision.kind !== "timed_out"
    ) {
      await showOpenFailed();
    }
  }

  if (failure) {
    return <FailureView failure={failure} address={session.address} onRetry={() => query.reload()} />;
  }

  const emptyView =
    query.isLoading || sections.length > 0 ? null : hasPinnedTabs ? (
      <List.EmptyView title="No Matching Pinned Tabs" icon={Icon.MagnifyingGlass} />
    ) : (
      <List.EmptyView title="No Pinned Tabs" />
    );

  return (
    <EntryList
      isLoading={query.isLoading}
      navigationTitle="Search Pinned Tabs"
      searchBarPlaceholder="Search pinned tabs"
      filtering={false}
      onSearchTextChange={setSearchText}
      sections={sections.map((s) => ({
        key: s.key,
        title: s.title,
        children: s.entries.map((entry) => (
          <EntryList.Row
            key={entry.id}
            entry={entry}
            actions={
              <SharedActionPanel
                plan={planRowActions({ kind: "pinned", hasPath: entry.path !== undefined })}
                path={entry.path}
                copyTitle={entry.name}
                onOpenInVoyager={() => void openPinnedTab(entry)}
              />
            }
          />
        )),
      }))}
      emptyView={emptyView}
    />
  );
}
