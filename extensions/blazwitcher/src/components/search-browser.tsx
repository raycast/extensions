import {
  Action,
  ActionPanel,
  BrowserExtension,
  Color,
  Icon,
  List,
  LocalStorage,
  Toast,
  environment,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { captureChromeContext } from "../browser/chrome";
import {
  browserDefinition,
  browserIds,
  browserSettingsKey,
} from "../browser/registry";
import { isScope } from "../browser/service-types";
import { readBrowserSelection } from "../browser/selection";
import { BrowserSettings } from "./browser-settings";
import { BrowserActions } from "./browser-actions";
import { useShortcuts } from "../hooks/use-shortcuts";
import type { CapturedContext } from "../actions";
import { parseHistoryDays, parseHistoryLimit } from "../browser/history";
import { useBrowserSearch } from "../hooks/use-browser-search";
import { useFavicons } from "../hooks/use-favicons";
import { usePagePreview } from "../hooks/use-page-preview";
import { ResultDetail } from "./result-detail";
import {
  BrowserResultItem,
  compactLabel,
  spaceDisplayTitle,
  tabCountLabel,
} from "./browser-result-item";
import { raycastShortcut } from "../shortcuts";
import { parseQuery, switchScope } from "../search/query";
import { createResultSections } from "../search/result-sections";
import {
  parseBookmarkDisplayCount,
  parseHistoryDisplayCount,
  parseTopSuggestionsCount,
} from "../search/config";
import {
  sourceNames,
  type BrowserId,
  type BrowserSelection,
  type SearchScope,
  type SearchResult,
  type Source,
} from "../types";

const scopeNames: Record<SearchScope, string> = {
  all: "All Sources",
  tab: "Open Tabs",
  space: "ego lite Spaces",
  bookmark: "Bookmarks",
  history: "History",
};

interface Session {
  browsers?: BrowserSelection;
  captures: Partial<Record<BrowserId, CapturedContext>>;
}

interface SearchInput {
  input: string;
  scope: SearchScope;
}

function startSession(
  browsers?: BrowserSelection,
  previous?: Session,
): Session {
  const captures: Session["captures"] = {};
  for (const id of browserIds) {
    if (browsers ? !browsers[id] : id !== "chrome") continue;
    captures[id] =
      previous?.captures[id] ??
      captureChromeContext(id).then(
        (context) => ({ context }),
        (error: unknown) => ({ error }),
      );
  }
  return { browsers, captures };
}

export default function SearchBrowser() {
  const [session, setSession] = useState<Session | null>();
  // 配置改变时保留原生 List 实例。重新挂载会让 Raycast 来源下拉框停留在旧值。
  const [search, setSearch] = useState<SearchInput>({
    input: "",
    scope: "all",
  });
  useEffect(() => {
    let live = true;
    void LocalStorage.getItem<string>(browserSettingsKey)
      .then((raw) => {
        if (live) setSession(startSession(readBrowserSelection(raw)));
      })
      .catch(() => {
        if (live) setSession(null);
      });
    return () => {
      live = false;
    };
  }, []);
  const save = async (selection: BrowserSelection, resetView?: () => void) => {
    const raw = JSON.stringify(selection);
    const browsers = readBrowserSelection(raw);
    // 相同设置保留当前服务和结果引用，避免暂停后让现有操作失效。
    if (
      session &&
      JSON.stringify(session.browsers) === JSON.stringify(browsers)
    )
      return;
    await LocalStorage.setItem(browserSettingsKey, raw);
    resetView?.();
    if (session?.browsers?.egolite && !browsers?.egolite) {
      setSearch(({ input, scope }) => {
        const query = parseQuery(input, scope, true);
        return {
          input: query.scope === "space" ? query.text : input,
          scope: scope === "space" ? "all" : scope,
        };
      });
    }
    setSession(startSession(browsers, session ?? undefined));
  };
  if (session === undefined)
    return (
      <List
        isLoading={true}
        searchText={search.input}
        onSearchTextChange={(input) => setSearch({ input, scope: "all" })}
      />
    );
  if (!session) return <BrowserSettings onSave={save} recovery />;
  return (
    <BrowserSearch
      session={session}
      search={search}
      setSearch={setSearch}
      onSave={save}
    />
  );
}

function BrowserSearch({
  session,
  search: { input, scope: selectedScope },
  setSearch,
  onSave,
}: {
  session: Session;
  search: SearchInput;
  setSearch: (search: SearchInput) => void;
  onSave: (selection: BrowserSelection, resetView: () => void) => Promise<void>;
}) {
  const { browsers, captures } = session;
  const preferences = getPreferenceValues<Preferences>();
  const options = useMemo(
    () => ({
      browsers,
      scope: "all" as const,
      historyLimit: parseHistoryLimit(preferences.historyLimit),
      includeIncognito: preferences.includeIncognito ?? false,
      startupPreview: preferences.startupPreview ?? true,
      searchStrategy:
        preferences.searchStrategy === "full-url"
          ? ("full-url" as const)
          : ("chrome" as const),
      historyDays: parseHistoryDays(preferences.historyDays),
      historyDisplayCount: parseHistoryDisplayCount(
        preferences.historyDisplayCount,
      ),
      bookmarkDisplayCount: parseBookmarkDisplayCount(
        preferences.bookmarkDisplayCount,
      ),
      topSuggestionsCount: parseTopSuggestionsCount(
        preferences.topSuggestionsCount,
      ),
      enableConsecutiveSearch: preferences.enableConsecutiveSearch ?? false,
    }),
    [
      browsers,
      preferences.historyLimit,
      preferences.includeIncognito,
      preferences.startupPreview,
      preferences.searchStrategy,
      preferences.historyDays,
      preferences.historyDisplayCount,
      preferences.bookmarkDisplayCount,
      preferences.topSuggestionsCount,
      preferences.enableConsecutiveSearch,
    ],
  );
  const shortcuts = useShortcuts();
  const [browserId, setBrowserId] = useState<BrowserId>();
  const [spaceId, setSpaceId] = useState<number>();
  const [selectedId, setSelectedId] = useState<string | null>();
  const [showDetail, setShowDetail] = useState(false);
  // 不注册不可用能力的动作和快捷键，避免进入只有安装提示的详情栏。
  const detailAvailable =
    Boolean(browsers?.egolite) || environment.canAccess(BrowserExtension);
  const detailVisible = detailAvailable && showDetail;
  const spaces = Boolean(browsers?.egolite);
  const multipleBrowsers = Boolean(browsers?.chrome && browsers.egolite);
  const browserName = browserId && browserDefinition(browserId).name;
  const query = parseQuery(input, selectedScope, spaces);
  const state = useBrowserSearch(
    options,
    query.text,
    query.scope,
    browserId,
    spaceId,
  );
  const { page, snapshot } = state;
  const availableSpaces = spaces ? state.service.listSpaces() : [];
  const selectedSpace = availableSpaces.find(
    (space) => space.spaceId === spaceId,
  );
  useEffect(() => {
    if (spaceId !== undefined && !selectedSpace) setSpaceId(undefined);
  }, [spaceId, selectedSpace]);
  const duplicateProfiles = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const profile of snapshot?.profiles ?? []) {
      const key = `${profile.browserId ?? "chrome"}:${compactLabel(profile.name)}`;
      if (seen.has(key)) duplicates.add(key);
      seen.add(key);
    }
    return duplicates;
  }, [snapshot?.profiles]);
  const activeEntry =
    page?.results.find(({ entry }) => entry.id === selectedId)?.entry ??
    page?.results[0]?.entry;
  const preview = usePagePreview(
    activeEntry,
    page?.version ?? -1,
    detailVisible,
    !browsers?.egolite,
  );
  const favicons = useFavicons(
    page?.results,
    page?.version ?? -1,
    !browsers?.egolite,
  );
  const states =
    (browserId && snapshot?.browserStates?.[browserId]) ?? snapshot?.states;
  const cached = Object.entries(states ?? {}).some(
    ([source, state]) =>
      state.cached && (query.scope === "all" || query.scope === source),
  );
  const busy =
    state.searching ||
    Object.values(states ?? {}).some((source) => source.loading);
  const warnings = Object.entries(states ?? {}).flatMap(([source, status]) =>
    status.warnings.map(
      (warning) => `${sourceNames[source as Source]}: ${warning}`,
    ),
  );
  if (state.error) warnings.push(state.error);
  if (shortcuts.error) warnings.push(shortcuts.error);
  const updateSearch = (next: SearchInput) => {
    const nextQuery = parseQuery(next.input, next.scope, spaces);
    if (nextQuery.scope === "space" && browserId === "chrome")
      setBrowserId(undefined);
    if (nextQuery.text !== query.text || nextQuery.scope !== query.scope) {
      state.cancel();
      setSelectedId(undefined);
    }
    setSearch(next);
  };
  const saveBrowsers = (selection: BrowserSelection) =>
    onSave(selection, () => {
      state.resetSelection();
      setBrowserId(undefined);
      setSelectedId(undefined);
      setSpaceId(undefined);
      setShowDetail(false);
    });
  const selectScope = (scope: SearchScope) => {
    updateSearch(switchScope(input, scope, spaces));
  };
  const selectBrowser = (id?: BrowserId) => {
    if (id === browserId) return;
    state.cancel();
    setSelectedId(undefined);
    if (id === "chrome" && spaceId !== undefined) setSpaceId(undefined);
    setBrowserId(id);
    if (
      id === "chrome" &&
      (query.scope === "space" || selectedScope === "space")
    ) {
      setSearch({
        input: query.scope === "space" ? query.text : input,
        scope: "all",
      });
    }
  };
  const selectSpace = (next?: number) => {
    if (next === spaceId && (query.scope !== "space" || next === undefined))
      return;
    if (next !== undefined && query.scope === "space")
      setSearch({
        input: /^#\d+$/.test(query.text) ? "" : query.text,
        scope: "all",
      });
    state.cancel();
    setSelectedId(undefined);
    if (next !== undefined && browserId !== undefined) setBrowserId(undefined);
    setSpaceId(next);
  };

  const failed = browserIds.filter(
    (id) =>
      (!browserId || browserId === id) && snapshot?.tabWarnings?.[id]?.length,
  );
  const recheck =
    (browserId?: BrowserId, refreshAll = false) =>
    async () => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: refreshAll
          ? "Refreshing Tabs and Spaces…"
          : "Checking Tab Access…",
      });
      try {
        await state.service.recheckTabs(browserId, refreshAll);
        const refreshed = state.service.snapshot();
        const warning = browserId
          ? refreshed.tabWarnings?.[browserId]?.[0]
          : refreshed.states.tab.warnings[0];
        toast.style = warning ? Toast.Style.Failure : Toast.Style.Success;
        toast.title = refreshAll
          ? warning
            ? "Some Sources Could Not Refresh"
            : "Tabs and Spaces Refreshed"
          : warning
            ? "Tab Access Still Unavailable"
            : "Tab Access Restored";
        toast.message = warning;
      } catch {
        toast.style = Toast.Style.Failure;
        toast.title = refreshAll
          ? "Could Not Refresh Tabs and Spaces"
          : "Could Not Check Tab Access";
      }
    };
  const commonActions = (
    <>
      {multipleBrowsers && (
        <ActionPanel.Submenu
          title="Filter by Browser"
          icon={Icon.AppWindow}
          shortcut={raycastShortcut(shortcuts.bindings.filterBrowser)}
        >
          <Action
            title="All Selected Browsers"
            icon={!browserId ? Icon.Checkmark : Icon.AppWindow}
            onAction={() => selectBrowser()}
          />
          {browserIds.map((id) => (
            <Action
              key={id}
              title={browserDefinition(id).name}
              icon={browserId === id ? Icon.Checkmark : Icon.AppWindow}
              onAction={() => selectBrowser(id)}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {availableSpaces.length > 0 && (
        <ActionPanel.Submenu title="Filter by Space" icon={Icon.Layers}>
          <Action
            title="All Spaces"
            icon={spaceId === undefined ? Icon.Checkmark : Icon.Layers}
            onAction={() => selectSpace()}
          />
          {availableSpaces.map((space) => (
            <Action
              key={space.id}
              title={
                space.spaceTabCount
                  ? `${spaceDisplayTitle(space)} · ${tabCountLabel(space.spaceTabCount)}`
                  : spaceDisplayTitle(space)
              }
              icon={space.spaceId === spaceId ? Icon.Checkmark : Icon.Layers}
              onAction={() => selectSpace(space.spaceId)}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {spaces && snapshot && !snapshot.states.tab.loading && (
        <Action
          title="Refresh Tabs and Spaces"
          icon={Icon.ArrowClockwise}
          onAction={recheck(undefined, true)}
        />
      )}
      {!busy &&
        failed.map((id) => (
          <Action
            key={id}
            title={`Recheck ${browserDefinition(id).name} Tab Access`}
            icon={Icon.ArrowClockwise}
            onAction={recheck(id)}
          />
        ))}
      <Action.Push
        title="Browsers and Profiles"
        icon={Icon.AppWindow}
        target={<BrowserSettings selection={browsers} onSave={saveBrowsers} />}
      />
      {!browsers && (
        <ActionPanel.Submenu title="Switch Chrome Profile" icon={Icon.Person}>
          <Action
            title="All Profiles"
            onAction={() => state.selectProfile("all")}
          />
          {snapshot?.profiles.map((profile) => (
            <Action
              key={profile.id}
              title={
                duplicateProfiles.has(`chrome:${compactLabel(profile.name)}`)
                  ? `${profile.name} (${profile.id})`
                  : profile.name
              }
              icon={
                profile.id === snapshot.profileId ? Icon.Checkmark : Icon.Person
              }
              onAction={() => state.selectProfile(profile.id)}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      <Action
        title="Clear Startup Cache"
        icon={Icon.Trash}
        onAction={async () => {
          const cleared = state.service.clearPreviewCache();
          await showToast({
            style: cleared ? Toast.Style.Success : Toast.Style.Failure,
            title: cleared
              ? "Startup Cache Cleared"
              : "Could Not Clear Startup Cache",
          });
        }}
      />
    </>
  );
  const actions = (result?: SearchResult) => {
    const resolve = () => {
      if (!page || !result)
        throw new Error("Results changed. Select a result again.");
      return state.service.entry({
        id: result.entry.id,
        requestId: page.requestId,
        version: page.version,
      });
    };
    return (
      <BrowserActions
        entry={result?.entry}
        resolve={resolve}
        captured={captures[result?.entry.browserId ?? "chrome"]}
        shortcuts={shortcuts}
        scope={query.scope}
        selectScope={selectScope}
        browseSpace={(id) => {
          state.cancel();
          setSelectedId(undefined);
          setBrowserId(undefined);
          setSpaceId(id);
          setSearch({ input: "", scope: "space" });
        }}
        spacesAvailable={spaces}
        browserFilterAvailable={multipleBrowsers}
        recheckTabs={
          !busy && states?.tab.warnings.length && !failed.length
            ? recheck()
            : undefined
        }
        previewActions={
          detailAvailable && (
            <>
              <Action
                title={detailVisible ? "Collapse Preview" : "Expand Preview"}
                icon={Icon.Sidebar}
                shortcut={raycastShortcut(shortcuts.bindings.toggleDetail)}
                onAction={() => setShowDetail((value) => !value)}
              />
              {detailVisible &&
                !browsers?.egolite &&
                result?.entry.source === "tab" && (
                  <Action
                    title="Refresh Preview"
                    icon={Icon.ArrowClockwise}
                    onAction={preview.refresh}
                  />
                )}
            </>
          )
        }
      >
        {commonActions}
      </BrowserActions>
    );
  };
  const activeId = activeEntry?.id;
  const exactSpace = query.scope === "space" && /^#\d+$/.test(query.text);
  const sections = page
    ? createResultSections(
        page.results,
        exactSpace ? "" : query.text,
        options.topSuggestionsCount,
      )
    : [];
  const spaceTabs =
    query.scope === "space" && page && page.results.length === page.total
      ? page.results.filter(({ entry }) => entry.tabId).length
      : undefined;
  const resultSummary = page
    ? spaceTabs !== undefined
      ? `${tabCountLabel(spaceTabs)} · ${page.total - spaceTabs} ${page.total - spaceTabs === 1 ? "Space" : "Spaces"}`
      : `${page.total.toLocaleString("en-US")} ${page.total === 1 ? "result" : "results"}${cached ? " · Cached preview" : ""}`
    : "Searching…";
  return (
    <List
      isShowingDetail={detailVisible}
      filtering={false}
      isLoading={busy}
      searchText={input}
      onSearchTextChange={(text) => {
        if (text === input) return;
        updateSearch({ input: text, scope: selectedScope });
      }}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder={
        selectedSpace
          ? `Search ${browsers?.chrome && browserId !== "egolite" && query.scope !== "space" ? "Chrome + " : ""}${spaceDisplayTitle(selectedSpace)}…`
          : browserName
            ? `Search ${browserName}…`
            : browsers?.egolite
              ? "Search Spaces, tabs, bookmarks, and history…"
              : "Search tabs, bookmarks, and history with Pinyin…"
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="Search Sources"
          value={query.scope}
          onChange={(value) => {
            if (value === query.scope) return;
            if (isScope(value) || (spaces && value === "space"))
              selectScope(value);
          }}
        >
          {Object.entries(scopeNames)
            .filter(([value]) => spaces || value !== "space")
            .map(([value, title]) => (
              <List.Dropdown.Item
                key={value}
                value={value}
                title={
                  value === "tab" && spaces && browserId !== "chrome"
                    ? "Tabs and Spaces"
                    : title
                }
              />
            ))}
        </List.Dropdown>
      }
      pagination={{
        pageSize: 50,
        hasMore: Boolean(page && page.results.length < page.total),
        onLoadMore: state.loadMore,
      }}
    >
      {sections.map((section, index) => (
        <List.Section
          key={section.key}
          title={section.title}
          subtitle={
            index === 0
              ? `${browserName ? browserName + " · " : ""}${selectedSpace ? spaceDisplayTitle(selectedSpace) + " · " : ""}${resultSummary}${cached ? " · Loading full data" : ""}`
              : undefined
          }
        >
          {section.results.map((result) => (
            <BrowserResultItem
              key={result.entry.id}
              entry={result.entry}
              compactSource={!spaces && snapshot?.profiles.length === 1}
              disambiguateProfile={duplicateProfiles.has(
                `${result.entry.browserId ?? "chrome"}:${compactLabel(result.entry.profile?.name ?? "")}`,
              )}
              favicon={favicons?.get(result.entry.id)}
              showDetail={detailVisible}
              detail={
                detailVisible && result.entry.id === activeId ? (
                  <ResultDetail
                    result={result}
                    preview={preview}
                    isLoading={preview.isLoading}
                  />
                ) : undefined
              }
              actions={actions(result)}
            />
          ))}
        </List.Section>
      ))}
      {warnings.length > 0 && (
        <List.Section title="Source Status">
          {warnings.map((warning, index) => (
            <List.Item
              key={`${index}:${warning}`}
              title={warning}
              icon={{ source: Icon.Warning, tintColor: Color.Orange }}
              actions={actions()}
            />
          ))}
        </List.Section>
      )}
      <List.EmptyView
        title={
          busy
            ? "Loading browser data…"
            : browserName
              ? `No Matches in ${browserName}`
              : "No Matching Results"
        }
        description={
          spaceId !== undefined
            ? "Try another keyword or choose Filter by Space → All Spaces from ⌘K."
            : query.scope === "space"
              ? "Try a tab title, a Space name, or /s #4. Space search needs ego-browser and a running ego lite."
              : browserName
                ? "Press ⌘K → Filter by Browser → All Selected Browsers to search both browsers."
                : "Try Pinyin or a URL. Press ⌘K to choose Browsers and Profiles."
        }
        icon={Icon.MagnifyingGlass}
        actions={actions()}
      />
    </List>
  );
}
