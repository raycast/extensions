import { countOf } from "@chrismessina/raycast-kit";
import { logger } from "@chrismessina/raycast-logger";
import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Action, ActionPanel, Icon, List, type LaunchProps } from "@raycast/api";
import { useCachedState, usePromise } from "@raycast/utils";
import { useRecentSearches } from "./hooks/use-recent-searches";
import { useYcVersionGate } from "./hooks/use-yc-version-gate";
import { SearchContext } from "./lib/csv-actions";
import { ErrorEmpty, MissingCliEmpty, NotAuthedEmpty, UpdateRequiredEmpty } from "./lib/empty-states";
import { RecordListItem } from "./lib/items";
import { modelKey, parseLaunchContext, type RecordModel, type SearchLaunchContext } from "./lib/model";
import { rememberRecords } from "./lib/record-cache";
import { modelFromItem } from "./lib/rich-models";
import { ALL_FILTER, exclusionLabel, filterLabel, parseFilterArgument, type FilterValue } from "./lib/search-filters";
import { runTypedSearch, TYPED_SEARCH } from "./lib/typed-search";
import {
  SEARCH_TYPE_ICONS,
  SEARCH_TYPE_LABELS,
  SEARCH_TYPE_ORDER,
  type SearchFilter,
  type SearchItem,
  type SearchItemType,
  type SearchResponse,
} from "./lib/types";
import { resolveYcPath, runYc, type VersionGate, type YcFailure, type YcResult } from "./lib/yc";
import { PartnerScreen, RecordScreen } from "./views/record";
import { UpdateYcCli } from "./views/updater";

const log = logger.child("[search]");

const RECENT_SEARCHES_KEY = "search-recents";
// Rows per typed-search page; Raycast loads the next page on scroll.
const TYPED_PAGE_SIZE = 50;

// The request a typed row or failure belongs to. usePromise keeps the previous
// data while a new request runs, so without this a slow response would leave
// one type's rows (or error) on screen, and actionable, under the next type's
// heading.
const generation = (filter: SearchFilter, query: string) => `${filter}\u0000${query}`;

// A failed typed-search page, carrying runYc's classification.
class TypedPageError extends Error {
  constructor(
    readonly failure: YcFailure,
    readonly gen: string,
  ) {
    super(failure.message);
    this.name = "TypedPageError";
  }
}

type TypedRow = RecordModel & { gen: string; total: number };

// A metadata link (Author, Partner) reopens Search YC with the record to show
// in its launch context; anything else is an ordinary search.
export default function Command(
  props: LaunchProps<{ arguments: Arguments.Search; launchContext?: SearchLaunchContext }>,
) {
  const context = parseLaunchContext(props.launchContext);
  if (context?.recordRef) return <RecordScreen recordRef={context.recordRef} root />;
  if (context?.partner) return <PartnerScreen name={context.partner} root />;
  return <SearchList {...props} />;
}

function SearchList(props: LaunchProps<{ arguments: Arguments.Search }>) {
  const initialQuery = props.arguments?.query?.trim() ?? "";
  const [query, setQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<FilterValue>(parseFilterArgument(props.arguments?.type));
  const [showDetail, setShowDetail] = useCachedState<boolean>("show-detail-search", false);
  const toggleDetail = () => setShowDetail((v) => !v);
  const ycPath = resolveYcPath();

  // 500ms: typing a multi-word query fires one search at the end rather than
  // one per keystroke, which keeps us under the YC server's rate limit.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 500);
    return () => clearTimeout(t);
  }, [query]);

  // collapsePrefixes: search-as-you-type, so fold "S"/"Stri"/"Stripe".
  const { recentSearches, addRecentSearch, removeRecentSearch, clearRecentSearches } = useRecentSearches(
    RECENT_SEARCHES_KEY,
    25,
    true,
  );

  // Probe the CLI version on mount so a too-old binary bounces to the update
  // screen before recent searches or any query.
  const versionGate = useYcVersionGate();

  const trimmed = query.trim();
  // A type with a typed search pages through every match; any other filter
  // (and "All") narrows the untyped search, which returns at most 10 items.
  const typedFilter: SearchFilter | undefined = filter !== ALL_FILTER && TYPED_SEARCH[filter] ? filter : undefined;
  const ready = debouncedQuery.length > 0 && ycPath !== null && versionGate.checked && !versionGate.updateRequired;
  const typedGen = typedFilter ? generation(typedFilter, debouncedQuery) : undefined;

  // usePromise, NOT useCachedPromise: caching persists each query's result, so
  // private Bookface results could resurface after logout.
  const rich = usePromise(
    async (q: string): Promise<{ query: string; result: YcResult<SearchResponse> }> => ({
      query: q,
      result: await runYc<SearchResponse>(["search", "--json", "--", q]),
    }),
    [debouncedQuery],
    {
      execute: ready && !typedFilter,
      // onData runs only for the latest request, so a late response can't
      // record a stale query.
      onData: ({ query: q, result }) => {
        if (result.ok && q) {
          // A search that worked proves a login; refresh a stale "not logged in" probe.
          if (versionGate.notAuthed) versionGate.revalidate();
          log.debug("search parsed", { items: result.data.items?.length ?? 0 });
          rememberRecords((result.data.items ?? []).map(modelFromItem), "rich");
          void addRecentSearch(q);
        }
      },
    },
  );

  const typed = usePromise(
    (q: string, f: SearchFilter | undefined) =>
      async ({ page }: { page: number }) => {
        const spec = f ? TYPED_SEARCH[f] : undefined;
        if (!f || !spec) return { data: [] as TypedRow[], hasMore: false };
        const gen = generation(f, q);
        const result = await runTypedSearch(spec, q, page, TYPED_PAGE_SIZE);
        if (!result.ok) throw new TypedPageError(result, gen);
        const { models, count, total } = result.data;
        log.debug("typed search page", { filter: f, page, rows: count, total });
        const hasMore = count === TYPED_PAGE_SIZE && (page + 1) * TYPED_PAGE_SIZE < total;
        return { data: models.map((m): TypedRow => ({ ...m, gen, total })), hasMore };
      },
    [debouncedQuery, typedFilter],
    {
      execute: ready && !!typedFilter,
      onData: (rows, pagination) => {
        if (versionGate.notAuthed) versionGate.revalidate();
        rememberRecords(rows, "typed");
        // onData fires only for the latest request, so this render's
        // debouncedQuery is the query that produced it, even with zero rows.
        if (pagination?.page === 0 && debouncedQuery) void addRecentSearch(debouncedQuery);
      },
      // The view renders failures as empty states, so no default toast.
      onError: () => {},
    },
  );

  const richCurrent = !typedFilter && rich.data && rich.data.query === debouncedQuery ? rich.data.result : undefined;
  const richItems = richCurrent?.ok ? richCurrent.data.items : undefined;
  const sections = useMemo(() => groupByType(richItems ?? [], filter), [richItems, filter]);
  const typedModels = useMemo(() => currentRows(typed.data, typedGen), [typed.data, typedGen]);

  // Both paths classify failures into a kind. The mount probe is a second
  // source of the update-required signal (it fires before any query).
  const failed = typedFilter ? typedFailure(typed.error, typed.isLoading, typedGen) : richFailure(richCurrent);
  const execGate = failed?.kind === "update-required" ? failed.gate : undefined;
  const retry = () => {
    versionGate.revalidate();
    if (typedFilter) typed.revalidate();
    else rich.revalidate();
  };

  const isDebouncing = trimmed !== debouncedQuery;
  const probePending = !versionGate.checked && versionGate.isLoading;
  const isLoading = (typedFilter ? typed.isLoading : rich.isLoading) || isDebouncing || probePending;
  const resultCount = typedFilter ? typedModels.length : sections.reduce((n, s) => n + s.models.length, 0);

  return (
    <SearchContext.Provider value={{ query: debouncedQuery, filterType: filter === ALL_FILTER ? undefined : filter }}>
      <List
        isLoading={isLoading}
        isShowingDetail={showDetail && resultCount > 0}
        searchText={query}
        onSearchTextChange={setQuery}
        searchBarPlaceholder="Search Bookface for people, companies, posts…"
        pagination={typedFilter ? typed.pagination : undefined}
        searchBarAccessory={<TypeDropdown value={filter} onChange={setFilter} />}
      >
        <SearchBody
          missingCli={!ycPath}
          updateRequired={versionGate.updateRequired || execGate !== undefined}
          updateGate={versionGate.gate ?? execGate}
          // The mount probe speaks only for the empty query; once there is a
          // query, that search's own result decides.
          notAuthed={failed?.kind === "not-authed" || (versionGate.notAuthed && trimmed.length === 0)}
          failed={failed}
          retry={retry}
          probePending={probePending}
          trimmed={trimmed}
          debouncedQuery={debouncedQuery}
          isLoading={isLoading}
          filter={filter}
          typedFilter={typedFilter}
          typedModels={typedModels}
          sections={sections}
          showDetail={showDetail}
          toggleDetail={toggleDetail}
          recents={
            <RecentSearches
              recentSearches={recentSearches}
              setQuery={setQuery}
              removeRecentSearch={removeRecentSearch}
              clearRecentSearches={clearRecentSearches}
            />
          }
        />
      </List>
    </SearchContext.Provider>
  );
}

// Typed rows from the current request only, each record once (a page boundary
// can repeat a row when matches shift while paging).
function currentRows(rows: TypedRow[] | undefined, gen: string | undefined): TypedRow[] {
  const seen = new Set<string>();
  const current: TypedRow[] = [];
  for (const row of rows ?? []) {
    const key = modelKey(row);
    if (row.gen !== gen || seen.has(key)) continue;
    seen.add(key);
    current.push(row);
  }
  return current;
}

function typedFailure(error: Error | undefined, isLoading: boolean, gen: string | undefined): YcFailure | undefined {
  if (error instanceof TypedPageError) return error.gen === gen ? error.failure : undefined;
  return error && !isLoading ? { ok: false, kind: "error", message: error.message } : undefined;
}

function richFailure(result: YcResult<SearchResponse> | undefined): YcFailure | undefined {
  return result && !result.ok ? result : undefined;
}

type Section = { type: SearchItemType; models: RecordModel[] };

type SearchBodyProps = {
  missingCli: boolean;
  updateRequired: boolean;
  updateGate: VersionGate | undefined;
  notAuthed: boolean;
  failed: YcFailure | undefined;
  retry: () => void;
  probePending: boolean;
  trimmed: string;
  debouncedQuery: string;
  isLoading: boolean;
  filter: FilterValue;
  typedFilter: SearchFilter | undefined;
  typedModels: TypedRow[];
  sections: Section[];
  showDetail: boolean;
  toggleDetail: () => void;
  recents: ReactElement;
};

function SearchBody(p: SearchBodyProps) {
  if (p.missingCli) return <MissingCliEmpty />;
  if (p.updateRequired) return <UpdateRequiredEmpty gate={p.updateGate} onRetry={p.retry} />;
  if (p.notAuthed) return <NotAuthedEmpty onRetry={p.retry} />;
  if (p.failed?.kind === "error") {
    return <ErrorEmpty message={p.failed.message} rateLimited={p.failed.rateLimited} onRetry={p.retry} />;
  }
  // Probe still resolving: the List spinner covers it, so recent searches
  // don't flash before a possible update-required screen.
  if (p.trimmed.length === 0) return p.probePending ? null : p.recents;

  const count = p.typedFilter ? p.typedModels.length : p.sections.reduce((n, s) => n + s.models.length, 0);
  if (count === 0) {
    const scope = p.filter !== ALL_FILTER ? ` in ${filterLabel(p.filter)}` : "";
    return p.isLoading ? (
      <List.EmptyView icon={Icon.MagnifyingGlass} title="Searching Bookface…" description={`"${p.trimmed}"${scope}`} />
    ) : (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="No Results"
        description={`Nothing matched "${p.debouncedQuery}"${scope}.`}
      />
    );
  }

  const excluding = exclusionLabel(p.debouncedQuery);
  const subtitle = (count: string | undefined) => [excluding, count].filter(Boolean).join(" · ") || undefined;
  const item = (m: RecordModel) => (
    <RecordListItem key={modelKey(m)} model={m} isShowingDetail={p.showDetail} toggleDetail={p.toggleDetail} />
  );
  if (p.typedFilter) {
    const total = p.typedModels[0]?.total;
    return (
      <List.Section
        title={filterLabel(p.typedFilter)}
        subtitle={subtitle(total !== undefined ? countOf(total, "match", { plural: "matches" }) : undefined)}
      >
        {p.typedModels.map(item)}
      </List.Section>
    );
  }
  return (
    <>
      {p.sections.map((s) => (
        <List.Section key={s.type} title={SEARCH_TYPE_LABELS[s.type]} subtitle={subtitle(String(s.models.length))}>
          {s.models.map(item)}
        </List.Section>
      ))}
    </>
  );
}

// Untyped results grouped by type, in SEARCH_TYPE_ORDER. A specific filter
// without a typed search keeps only its own group.
function groupByType(items: SearchItem[], filter: FilterValue): Section[] {
  return SEARCH_TYPE_ORDER.filter((t) => filter === ALL_FILTER || filter === t)
    .map((type) => ({ type, models: items.filter((i) => i.type === type).map(modelFromItem) }))
    .filter((s) => s.models.length > 0);
}

type RecentSearchesProps = {
  recentSearches: { query: string; timestamp: number }[];
  setQuery: (q: string) => void;
  removeRecentSearch: (q: string) => Promise<void>;
  clearRecentSearches: () => Promise<void>;
};

function RecentSearches(p: RecentSearchesProps) {
  const updateAction = (
    <Action.Push
      title="Update YC CLI"
      icon={Icon.Download}
      target={<UpdateYcCli />}
      shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
    />
  );
  if (p.recentSearches.length === 0) {
    return (
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title="Search Bookface"
        description="Type to search across people, companies, posts, deals, and more."
        actions={<ActionPanel>{updateAction}</ActionPanel>}
      />
    );
  }
  return (
    <List.Section title="Recent Searches">
      {p.recentSearches.map((r) => (
        <List.Item
          key={r.query}
          icon={Icon.Clock}
          title={r.query}
          accessories={[{ date: new Date(r.timestamp) }]}
          actions={
            <ActionPanel>
              <Action title="Search" icon={Icon.MagnifyingGlass} onAction={() => p.setQuery(r.query)} />
              <Action
                title="Remove from Recents"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl"], key: "x" }}
                onAction={() => p.removeRecentSearch(r.query)}
              />
              <Action
                title="Clear All Recents"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={{ modifiers: ["ctrl", "shift"], key: "x" }}
                onAction={p.clearRecentSearches}
              />
              {updateAction}
            </ActionPanel>
          }
        />
      ))}
    </List.Section>
  );
}

// No per-type counts: the untyped search returns only the top 10, so a count
// of zero there said nothing about how many matches a type really has (People
// showed none for "product hunt"; searching People found 11).
function TypeDropdown({ value, onChange }: { value: FilterValue; onChange: (v: FilterValue) => void }) {
  return (
    <List.Dropdown tooltip="Search a single type" value={value} onChange={(v) => onChange(v as FilterValue)}>
      <List.Dropdown.Item icon={Icon.MagnifyingGlass} title="All" value={ALL_FILTER} />
      <List.Dropdown.Section>
        {SEARCH_TYPE_ORDER.map((t) => (
          <List.Dropdown.Item key={t} icon={SEARCH_TYPE_ICONS[t]} title={SEARCH_TYPE_LABELS[t]} value={t} />
        ))}
        <List.Dropdown.Item icon={Icon.PersonCircle} title={filterLabel("staff")} value="staff" />
      </List.Dropdown.Section>
    </List.Dropdown>
  );
}
