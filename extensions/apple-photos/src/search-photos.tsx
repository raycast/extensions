import {
  Action,
  ActionPanel,
  Color,
  Grid,
  Icon,
  List,
  Toast,
  getFrontmostApplication,
  getPreferenceValues,
  open,
  showToast,
} from "@raycast/api";
import { useCachedPromise, useCachedState, usePromise } from "@raycast/utils";
import { type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setTimeout as sleep } from "timers/promises";

import { exportThumbnail, removeLegacyCache } from "./api/export";
import {
  LibraryAccessError,
  LibraryMissingError,
  OtherLibraryError,
  LibrarySchemaError,
  type LibraryFiles,
  findAssets,
  forgetFiles,
  libraryFiles,
  namedPeople,
  photosMatches,
  userAlbums,
} from "./api/library";
import { systemLocale } from "./api/locale";
import {
  type Asset,
  type Choice,
  type Choices,
  type Filter,
  LIBRARY_FILTERS,
  MEDIA_TYPE_FILTERS,
  type MediaFilter,
  dateSections,
  filterValue,
  formatDate,
  formatDuration,
  ignore,
  parseFilter,
  sortChoices,
  whole,
} from "./api/model";
import { PhotosAutomationError } from "./api/photos-app";
import { AssetActions } from "./asset-actions";
import { ListItemDetail, PhotoDetails } from "./photo-details";

/** A shorter query matches too much to be worth a search in Photos. */
const MIN_QUERY_LENGTH = 2;
/** The pause in typing before Photos searches: a search takes seconds, and the next keystroke cancels it. */
const PHOTOS_SEARCH_DELAY_MS = 300;
/** Photos' latest answers kept, so going back to a query needs no new search. */
const KEPT_SEARCHES = 5;
/** Photos without Photos' own thumbnail that get one exported, slowly, each time more items come in. */
const MAX_EXPORTED_THUMBNAILS = 12;
/** Thumbnails per row: Larger Thumbnails shows fewer, Smaller Thumbnails more. */
const COLUMNS = { fewest: 3, most: 8, initial: 4 };
const FULL_DISK_ACCESS = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";
const AUTOMATION = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

const FILTER_ICONS: Record<MediaFilter, Icon> = {
  all: Icon.AppWindowGrid3x3,
  photos: Icon.Image,
  videos: Icon.Video,
  favorites: Icon.Heart,
  live: Icon.BullsEye,
  portraits: Icon.PersonCircle,
  selfies: Icon.Emoji,
  panoramas: Icon.ArrowsExpand,
  slomo: Icon.Gauge,
  timelapse: Icon.Clock,
  screenshots: Icon.Desktop,
};

type Item = { asset: Asset; files: LibraryFiles };
type Pagination = { pageSize: number; hasMore: boolean; onLoadMore: () => void };
type Results = {
  assets: Asset[];
  isLoading: boolean;
  error?: Error;
  /** Photos' search failed while the library's own matches are shown. */
  photosError?: Error;
  pagination?: Pagination;
  /** No item will join the ones read so far but those of later pages: Photos has answered, or there is no search. */
  settled: boolean;
  refresh: () => void;
  /** Asks Photos again for the current search, leaving the items on screen. */
  retryPhotos: () => void;
};

const NOTHING: Asset[] = [];

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

export default function Command() {
  const { photoCount, layout } = getPreferenceValues<Preferences>();
  const pageSize = whole(Number(photoCount), 1);
  const [searchText, setSearchText] = useState("");
  const [storedFilter, setFilter] = useCachedState("filter", "all");
  const [storedColumns, setColumns] = useCachedState("columns", COLUMNS.initial);
  const [selected, setSelected] = useState<string | null>(null);
  const { data: previousApp } = usePromise(async () => (await getFrontmostApplication()).name, [], {
    onError: ignore,
  });
  const { data: locale, isLoading: readingLocale } = usePromise(systemLocale, []);
  // Never fails: an album or a person it can't read is left out. Kept from the last launch, so the
  // dropdown shows at once, and read again.
  const { data: choices, revalidate: readChoicesAgain } = useCachedPromise(readChoices, []);

  useEffect(removeLegacyCache, []);

  const filter = useMemo(() => parseFilter(storedFilter, choices), [storedFilter, choices]);
  const value = filterValue(filter);
  const query = searchText.trim().length >= MIN_QUERY_LENGTH ? searchText.trim() : "";
  const searching = query !== "";
  const results = useResults(query, filter, pageSize);
  const { items, forget } = useLibraryItems(results.assets);
  // Dates wait for the Mac's language, so no title changes under the user.
  const sections = useMemo(
    () => (readingLocale ? [] : dateSections(items, (item) => item.asset.date, locale)),
    [items, locale, readingLocale],
  );
  const selectedId = useMemo(
    () => (items.some((item) => item.asset.uuid === selected) ? selected : items[0]?.asset.uuid),
    [items, selected],
  );
  const columns = Math.min(COLUMNS.most, whole(storedColumns, COLUMNS.fewest));
  // One node and one callback for every item, so items that didn't change skip their render.
  const viewActions = useMemo(
    () => (layout === "grid" ? <ThumbnailSizeActions columns={columns} onChange={setColumns} /> : undefined),
    [layout, columns, setColumns],
  );
  const { refresh: reload, retryPhotos } = results;
  const refresh = useCallback(() => {
    forget();
    reload();
    readChoicesAgain();
  }, [forget, reload, readChoicesAgain]);

  // Photos' search failed but filename and date matches are on screen: say so without hiding them.
  const { photosError } = results;
  useEffect(() => {
    if (!photosError) return;
    const automation = photosError instanceof PhotosAutomationError;
    const toast = showToast({
      style: Toast.Style.Failure,
      title: automation ? "Raycast may not control Photos" : "Photos didn't answer",
      message: automation ? "Showing filename and date matches only." : photosError.message,
      primaryAction: automation
        ? { title: "Open Automation Settings", onAction: () => open(AUTOMATION) }
        : { title: "Try Again", onAction: retryPhotos },
    });
    // Another query, or Photos' answer, makes it old news.
    return () => void toast.then((shown) => shown.hide());
  }, [photosError, retryPhotos]);

  const Kit = layout === "list" ? List : Grid;
  // Sections before this index are whole and show their count: none until the list holds Photos'
  // answer, and the last may go on in the next page.
  const countedThrough = !results.settled ? 0 : results.pagination?.hasMore ? sections.length - 1 : sections.length;
  const isLoading = results.isLoading || readingLocale;
  const searchBar = {
    isLoading,
    filtering: false,
    throttle: true,
    onSearchTextChange: setSearchText,
    searchBarPlaceholder: "Search your library as in Photos…",
    pagination: results.pagination,
    // The dropdown waits for the albums and people, so a remembered one is there when it opens.
    searchBarAccessory: choices ? (
      <FilterDropdown Dropdown={Kit.Dropdown} value={value} choices={choices} onChange={setFilter} />
    ) : undefined,
  };
  const content = results.error ? (
    <ErrorView EmptyView={Kit.EmptyView} error={results.error} onRetry={refresh} />
  ) : items.length === 0 ? (
    <EmptyStates EmptyView={Kit.EmptyView} isLoading={isLoading} searching={searching} filtered={value !== "all"} />
  ) : (
    sections.map((section, index) => (
      <Kit.Section
        key={section.key}
        title={section.title}
        subtitle={index < countedThrough ? String(section.items.length) : undefined}
      >
        {section.items.map(({ asset, files }) => (
          <AssetItem
            key={asset.uuid}
            asset={asset}
            files={files}
            locale={locale}
            previousApp={previousApp}
            selected={layout === "list" ? asset.uuid === selectedId : undefined}
            viewActions={viewActions}
            onRefresh={refresh}
          />
        ))}
      </Kit.Section>
    ))
  );

  return layout === "list" ? (
    <List {...searchBar} isShowingDetail onSelectionChange={setSelected}>
      {content}
    </List>
  ) : (
    <Grid {...searchBar} columns={columns} inset={Grid.Inset.Small}>
      {content}
    </Grid>
  );
}

/** The user's albums and named people for the dropdown, in their language's order; none of either it can't read. */
async function readChoices(): Promise<Choices> {
  const [albums, people, locale] = await Promise.all([
    userAlbums().catch(() => []),
    namedPeople().catch(() => []),
    systemLocale(),
  ]);
  return { albums: sortChoices(albums, locale), people: sortChoices(people, locale) };
}

/**
 * What the view shows, a page at a time from the library, newest first and each item once: Recent,
 * or a search, whose filename and date matches come at once and Photos' own answer joins when it comes.
 */
function useResults(query: string, filter: Filter, pageSize: number): Results {
  const searching = query !== "";
  const photosAbort = useRef<AbortController | null>(null);
  const pagesAbort = useRef<AbortController | null>(null);
  const answers = useRef(new Map<string, string[]>());
  const lastAnswer = useRef<{ text: string; uuids: string[] } | undefined>(undefined);

  // Photos' answer depends on the query alone: another filter reads the same answer again.
  // An answer, or a failure, belongs to its query: a later query never shows an earlier one's.
  const photos = usePromise(
    async (text: string): Promise<{ text: string; uuids?: string[]; error?: Error; at: number }> => {
      const signal = photosAbort.current?.signal;
      try {
        let uuids = answers.current.get(text);
        answers.current.delete(text);
        if (!uuids) {
          await sleep(PHOTOS_SEARCH_DELAY_MS, undefined, { signal });
          const found = await photosMatches(text, signal);
          // Asked again (Refresh, or the same text typed again): an unchanged answer stays the same
          // array, so the pages read with it, which won't be read again, count as read with this one.
          const last = lastAnswer.current;
          uuids = last?.text === text && sameIds(last.uuids, found) ? last.uuids : found;
        }
        lastAnswer.current = { text, uuids };
        answers.current.set(text, uuids);
        const [oldest] = answers.current.keys();
        if (answers.current.size > KEPT_SEARCHES) answers.current.delete(oldest);
        return { text, uuids, at: performance.now() };
      } catch (error) {
        if (signal?.aborted) throw error;
        return { text, error: error instanceof Error ? error : new Error(String(error)), at: performance.now() };
      }
    },
    [query],
    { abortable: photosAbort, execute: searching, onError: ignore },
  );
  // Until Photos answers this query, the library's own matches are all there is.
  const answer = photos.data?.text === query ? photos.data : undefined;
  const uuids = answer?.uuids;
  // A failure counts only for the search that met it: the same text typed again asks Photos afresh.
  const typedAt = useMemo(() => performance.now(), [query]);
  const failure = answer?.error && answer.at >= typedAt ? answer.error : undefined;

  // How many items are on screen, and which search the last first page was for: when Photos'
  // answer joins the same search, or it is read again, the first page covers what was scrolled into view.
  const shown = useRef(0);
  const firstPageOf = useRef("");
  // The answer the list on screen was read with: until the list is read again with Photos' answer, more may join.
  const readWith = useRef<string[] | undefined>(undefined);
  const pages = usePromise(
    (filter: Filter, text: string, uuids: string[] | undefined, limit: number) =>
      async ({ page, lastItem }: { page: number; lastItem?: Asset }) => {
        const key = JSON.stringify([filter, text]);
        if (page === 0 && key !== firstPageOf.current) {
          // Another search or filter: what the previous list scrolled into view says nothing about this one.
          firstPageOf.current = key;
          shown.current = 0;
        }
        const size = page === 0 ? Math.max(limit, shown.current) : limit;
        const search = text ? { text, uuids } : {};
        const assets = await findAssets(
          { filter, ...search, limit: size, after: lastItem?.uuid },
          pagesAbort.current?.signal,
        );
        if (page === 0) readWith.current = uuids;
        return { data: assets, hasMore: assets.length === size };
      },
    [filter, query, uuids, pageSize],
    { abortable: pagesAbort, onError: ignore },
  );
  useEffect(() => {
    shown.current = pages.data?.length ?? 0;
  }, [pages.data]);

  // A page asked for while another read is running would follow the list being replaced.
  const { pagination: nextPages, isLoading: readingPages } = pages;
  const pagination = useMemo(
    () => nextPages && { ...nextPages, onLoadMore: () => (readingPages ? undefined : nextPages.onLoadMore()) },
    [nextPages, readingPages],
  );

  const { revalidate: reloadPages } = pages;
  const { revalidate: searchAgain } = photos;
  const refresh = useCallback(() => {
    answers.current.clear();
    reloadPages();
    if (searching) searchAgain();
  }, [searching, reloadPages, searchAgain]);
  // Called from a toast that may outlive its search: Photos is asked only while there is one.
  const current = useRef(query);
  useEffect(() => {
    current.current = query;
  }, [query]);
  const retryPhotos = useCallback(() => {
    if (current.current) searchAgain();
  }, [searchAgain]);

  return {
    assets: pages.data ?? NOTHING,
    isLoading: pages.isLoading || photos.isLoading,
    // Photos' failure takes the view only when the library has no match of its own to show.
    error: pages.error ?? (failure && !pages.data?.length ? failure : undefined),
    photosError: failure && pages.data?.length ? failure : undefined,
    pagination,
    settled: !searching || Boolean(failure) || (uuids !== undefined && readWith.current === uuids),
    refresh,
    retryPhotos,
  };
}

/** Each item with Photos' own files for it, and a thumbnail exported for the rare photo that has none. */
function useLibraryItems(assets: Asset[]): { items: Item[]; forget: () => void } {
  const [exported, setExported] = useState<Record<string, string>>({});
  // Photos an export was started for, so a new page doesn't start them over.
  const tried = useRef(new Set<string>());
  const items = useMemo(
    () =>
      assets.map((asset) => {
        const files = libraryFiles(asset);
        const fallback = exported[asset.uuid];
        if (!fallback) return { asset, files };
        return {
          asset,
          files: { ...files, thumbnail: files.thumbnail ?? fallback, preview: files.preview ?? fallback },
        };
      }),
    [assets, exported],
  );

  // Photos keeps a thumbnail of nearly every item; export one for the rare photo it has none for,
  // and stop as soon as the results change, so an export never holds up the next search.
  useEffect(() => {
    const controller = new AbortController();
    const missing = assets
      .filter((asset) => asset.kind === "photo" && !tried.current.has(asset.uuid) && !libraryFiles(asset).thumbnail)
      .slice(0, MAX_EXPORTED_THUMBNAILS);
    let exporting: string | undefined;
    (async () => {
      for (const asset of missing) {
        if (controller.signal.aborted) return;
        exporting = asset.uuid;
        tried.current.add(asset.uuid);
        try {
          const path = await exportThumbnail(asset, controller.signal);
          setExported((current) => ({ ...current, [asset.uuid]: path }));
        } catch {
          // The placeholder icon stays.
        }
        exporting = undefined;
      }
    })();
    return () => {
      controller.abort();
      // Cut short by new results: forgotten before the next batch is chosen, so that batch tries it again.
      if (exporting) tried.current.delete(exporting);
    };
  }, [assets]);

  const forget = useCallback(() => {
    forgetFiles();
    tried.current.clear();
  }, []);
  return { items, forget };
}

type AssetItemProps = Item & {
  locale?: string;
  previousApp?: string;
  /** In the List layout, whether this is the selected item, the one whose details are read; undefined in the grid. */
  selected?: boolean;
  /** Actions on the view rather than the item, such as the grid's thumbnail size. */
  viewActions?: ReactNode;
  onRefresh: () => void;
};

/** One item in the grid or the list; memoised, so a new page or a new selection renders only what changed. */
const AssetItem = memo(function AssetItem(props: AssetItemProps) {
  const { asset, files, locale, previousApp, selected, viewActions, onRefresh } = props;
  const quickLookPath = files.movie ?? files.preview;
  const quickLook = quickLookPath ? { path: quickLookPath, name: asset.filename } : undefined;
  const thumbnail = files.thumbnail ?? (asset.kind === "video" ? Icon.Video : Icon.Image);
  const title = formatDate(asset.date, locale);
  const actions = (
    <AssetActions
      asset={asset}
      previousApp={previousApp}
      quickLook={Boolean(quickLook)}
      details={<PhotoDetails asset={asset} files={files} previousApp={previousApp} locale={locale} />}
      onRefresh={onRefresh}
      viewActions={viewActions}
    />
  );
  if (selected !== undefined) {
    return (
      <List.Item
        id={asset.uuid}
        icon={thumbnail}
        title={title}
        accessories={listAccessories(asset)}
        quickLook={quickLook}
        detail={<ListItemDetail asset={asset} files={files} locale={locale} selected={selected} />}
        actions={actions}
      />
    );
  }
  return (
    <Grid.Item
      content={thumbnail}
      title={title}
      subtitle={asset.kind === "video" ? formatDuration(asset.duration) : asset.filename}
      accessory={badge(asset)}
      quickLook={quickLook}
      actions={actions}
    />
  );
});

function badge(asset: Asset): Grid.Item.Accessory | undefined {
  if (asset.kind === "video") return { icon: Icon.Video, tooltip: "Video" };
  if (asset.favorite) return { icon: { source: Icon.Heart, tintColor: Color.Red }, tooltip: "Favorite" };
  if (asset.screenshot) return { icon: Icon.Desktop, tooltip: "Screenshot" };
  return undefined;
}

/** The list has no subtitle: a video shows its length beside its badge. */
function listAccessories(asset: Asset): List.Item.Accessory[] {
  const shown = badge(asset);
  if (asset.kind === "video") return [{ ...shown, text: formatDuration(asset.duration) }];
  return shown ? [shown] : [];
}

function FilterDropdown({
  Dropdown,
  value,
  choices,
  onChange,
}: {
  /** `Grid.Dropdown` or `List.Dropdown`: the same component under two names. */
  Dropdown: typeof List.Dropdown;
  value: string;
  choices: Choices;
  onChange: (value: string) => void;
}) {
  const media = (filter: (typeof LIBRARY_FILTERS | typeof MEDIA_TYPE_FILTERS)[number]) => ({
    value: filter.value,
    title: filter.title,
    icon: FILTER_ICONS[filter.value],
  });
  const chosen =
    (type: "album" | "person", icon: Icon) =>
    ({ id, title }: Choice) => ({ value: filterValue({ type, id }), title, icon });
  const sections = [
    { title: undefined, items: LIBRARY_FILTERS.map(media) },
    { title: "Media Types", items: MEDIA_TYPE_FILTERS.map(media) },
    { title: "Albums", items: choices.albums.map(chosen("album", Icon.Layers)) },
    { title: "People", items: choices.people.map(chosen("person", Icon.Person)) },
  ];
  return (
    <Dropdown tooltip="Show" value={value} onChange={onChange}>
      {sections
        .filter((section) => section.items.length > 0)
        .map((section) => (
          <Dropdown.Section key={section.title ?? ""} title={section.title}>
            {section.items.map((item) => (
              <Dropdown.Item key={item.value} {...item} />
            ))}
          </Dropdown.Section>
        ))}
    </Dropdown>
  );
}

function ThumbnailSizeActions({ columns, onChange }: { columns: number; onChange: (columns: number) => void }) {
  return (
    <>
      {columns > COLUMNS.fewest ? (
        <Action
          title="Larger Thumbnails"
          icon={Icon.PlusCircle}
          shortcut={{ modifiers: ["cmd"], key: "+" }}
          onAction={() => onChange(columns - 1)}
        />
      ) : null}
      {columns < COLUMNS.most ? (
        <Action
          title="Smaller Thumbnails"
          icon={Icon.MinusCircle}
          shortcut={{ modifiers: ["cmd"], key: "-" }}
          onAction={() => onChange(columns + 1)}
        />
      ) : null}
    </>
  );
}

type EmptyViewComponent = typeof List.EmptyView;

/** What an empty view says: still reading, nothing found, or nothing to show. */
function EmptyStates({
  EmptyView,
  isLoading,
  searching,
  filtered,
}: {
  EmptyView: EmptyViewComponent;
  isLoading: boolean;
  searching: boolean;
  filtered: boolean;
}) {
  if (isLoading) {
    return (
      <EmptyView
        icon={Icon.Hourglass}
        title={searching ? "Searching Photos…" : "Reading your library…"}
        description={
          searching ? "The first search opens Photos in the background, which takes a few seconds." : undefined
        }
      />
    );
  }
  if (searching) {
    return (
      <EmptyView
        icon={Icon.MagnifyingGlass}
        title="No results in Photos"
        description="Photos found nothing for this search with the current filter."
      />
    );
  }
  return (
    <EmptyView
      icon={Icon.MagnifyingGlass}
      title={filtered ? "Nothing matches this filter" : "Your library has no items to show"}
    />
  );
}

function ErrorView({
  EmptyView,
  error,
  onRetry,
}: {
  EmptyView: EmptyViewComponent;
  error: Error;
  onRetry: () => void;
}) {
  const retry = <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />;
  const settings = (title: string, url: string) => (
    <ActionPanel>
      <Action title={title} icon={Icon.Gear} onAction={() => open(url)} />
      {retry}
    </ActionPanel>
  );
  if (error instanceof LibraryAccessError) {
    return (
      <EmptyView
        icon={Icon.Lock}
        title="Raycast needs Full Disk Access"
        description="macOS lets only apps with Full Disk Access read the Photos library, where the extension finds your items and their thumbnails."
        actions={settings("Open Privacy Settings", FULL_DISK_ACCESS)}
      />
    );
  }
  if (error instanceof PhotosAutomationError) {
    return (
      <EmptyView
        icon={Icon.Lock}
        title="Raycast may not control Photos"
        description="Allow Raycast to control Photos in System Settings › Privacy & Security › Automation."
        actions={settings("Open Automation Settings", AUTOMATION)}
      />
    );
  }
  if (error instanceof OtherLibraryError) {
    return (
      <EmptyView
        icon={Icon.Folder}
        title="Photos is showing another library"
        description={`${error.message} Open the System Photo Library in Photos (hold ⌥ while opening Photos), or make this one the System Photo Library in Photos › Settings › General.`}
        actions={<ActionPanel>{retry}</ActionPanel>}
      />
    );
  }
  const known = error instanceof LibraryMissingError || error instanceof LibrarySchemaError;
  return (
    <EmptyView
      icon={Icon.ExclamationMark}
      title={known ? "Can't read your Photos library" : "Photos didn't answer"}
      description={known ? error.message : "Photos didn't return the search. Try again, or open Photos once."}
      actions={<ActionPanel>{retry}</ActionPanel>}
    />
  );
}
