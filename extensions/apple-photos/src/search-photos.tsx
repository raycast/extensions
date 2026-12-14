import {
  Action,
  ActionPanel,
  Color,
  Grid,
  Icon,
  getFrontmostApplication,
  getPreferenceValues,
  open,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useRef, useState } from "react";

import { exportThumbnail, removeLegacyCache } from "./api/export";
import {
  LibraryAccessError,
  LibraryMissingError,
  OtherLibraryError,
  LibrarySchemaError,
  assetsByUuid,
  libraryFiles,
  recentAssets,
} from "./api/library";
import { systemLocale } from "./api/locale";
import { type Asset, MEDIA_FILTERS, type MediaFilter, formatDate, formatDuration } from "./api/model";
import { PhotosAutomationError, searchPhotos } from "./api/photos-app";
import { AssetActions } from "./asset-actions";
import { PhotoDetails } from "./photo-details";

/** A shorter query matches too much to be worth a search in Photos. */
const MIN_QUERY_LENGTH = 2;
/** Photos without Photos' own thumbnail that get one exported, slowly, per result set. */
const MAX_EXPORTED_THUMBNAILS = 12;
const FULL_DISK_ACCESS = "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles";
const AUTOMATION = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";

type Shown = { assets: Asset[]; query: string; locale?: string };

export default function Command() {
  const { photoCount } = getPreferenceValues<Preferences>();
  const recentCount = Math.max(1, parseInt(photoCount, 10) || 24);
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState<MediaFilter>("all");
  const [exported, setExported] = useState<Record<string, string>>({});
  const abortable = useRef<AbortController | null>(null);
  // Photos' answer per query, so switching the filter or going back to a query needs no new search.
  const searches = useRef(new Map<string, string[]>());
  const { data: previousApp } = usePromise(async () => (await getFrontmostApplication()).name, [], {
    onError: () => undefined,
  });

  useEffect(removeLegacyCache, []);

  const query = searchText.trim().length >= MIN_QUERY_LENGTH ? searchText.trim() : "";
  const { data, isLoading, error, revalidate } = usePromise(
    async (text: string, media: MediaFilter, limit: number): Promise<Shown> => {
      const signal = abortable.current?.signal;
      const locale = systemLocale();
      if (!text) return { assets: await recentAssets(limit, media, signal), query: "", locale: await locale };
      let uuids = searches.current.get(text);
      if (!uuids) {
        uuids = await searchPhotos(text, signal);
        searches.current.set(text, uuids);
      }
      return { assets: await assetsByUuid(uuids, media, signal), query: text, locale: await locale };
    },
    [query, filter, recentCount],
    { abortable, onError: () => undefined },
  );

  const found = useMemo(() => (data?.assets ?? []).map((asset) => ({ asset, files: libraryFiles(asset) })), [data]);
  // A thumbnail exported for an item the library keeps none for stands in for Photos' own.
  const items = useMemo(
    () =>
      found.map(({ asset, files }) => {
        const fallback = exported[asset.uuid];
        if (!fallback) return { asset, files };
        return {
          asset,
          files: { ...files, thumbnail: files.thumbnail ?? fallback, preview: files.preview ?? fallback },
        };
      }),
    [found, exported],
  );

  // Photos keeps a thumbnail of nearly every item; export one for the rare photo it has none for,
  // and stop as soon as the results change, so an export never holds up the next search.
  useEffect(() => {
    const controller = new AbortController();
    const missing = found
      .filter((item) => !item.files.thumbnail && item.asset.kind === "photo")
      .slice(0, MAX_EXPORTED_THUMBNAILS);
    (async () => {
      for (const { asset } of missing) {
        if (controller.signal.aborted) return;
        try {
          const path = await exportThumbnail(asset, controller.signal);
          if (!controller.signal.aborted) setExported((current) => ({ ...current, [asset.uuid]: path }));
        } catch {
          // the placeholder icon stays
        }
      }
    })();
    return () => controller.abort();
  }, [found]);

  const refresh = () => {
    searches.current.clear();
    revalidate();
  };

  const searching = query !== "";
  return (
    <Grid
      columns={4}
      inset={Grid.Inset.Small}
      isLoading={isLoading}
      filtering={false}
      throttle
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search your library as in Photos…"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Show" storeValue onChange={(value) => setFilter(value as MediaFilter)}>
          {MEDIA_FILTERS.map((item) => (
            <Grid.Dropdown.Item key={item.value} value={item.value} title={item.title} />
          ))}
        </Grid.Dropdown>
      }
    >
      {error ? (
        <ErrorView error={error} onRetry={refresh} />
      ) : (
        <>
          <Grid.Section
            title={searching ? `Results for “${data?.query ?? query}”` : "Recent"}
            subtitle={data && !isLoading ? String(items.length) : undefined}
          >
            {items.map(({ asset, files }) => {
              const quickLook = files.movie ?? files.preview;
              return (
                <Grid.Item
                  key={asset.uuid}
                  content={files.thumbnail ?? (asset.kind === "video" ? Icon.Video : Icon.Image)}
                  title={formatDate(asset.date, data?.locale)}
                  subtitle={asset.kind === "video" ? formatDuration(asset.duration) : asset.filename}
                  accessory={badge(asset)}
                  quickLook={quickLook ? { path: quickLook, name: asset.filename } : undefined}
                  actions={
                    <AssetActions
                      asset={asset}
                      previousApp={previousApp}
                      quickLook={Boolean(quickLook)}
                      details={
                        <PhotoDetails asset={asset} files={files} previousApp={previousApp} locale={data?.locale} />
                      }
                      onRefresh={refresh}
                    />
                  }
                />
              );
            })}
          </Grid.Section>
          {!isLoading && (
            <Grid.EmptyView
              icon={Icon.MagnifyingGlass}
              title={searching ? "No results in Photos" : "Your library has no items to show"}
              description={searching ? "Photos found nothing for this search with the current filter." : undefined}
            />
          )}
          {isLoading && items.length === 0 && (
            <Grid.EmptyView
              icon={Icon.Hourglass}
              title={searching ? "Searching Photos…" : "Reading your library…"}
              description={
                searching ? "The first search opens Photos in the background, which takes a few seconds." : undefined
              }
            />
          )}
        </>
      )}
    </Grid>
  );
}

function badge(asset: Asset): Grid.Item.Accessory | undefined {
  if (asset.kind === "video") return { icon: Icon.Video, tooltip: "Video" };
  if (asset.favorite) return { icon: { source: Icon.Heart, tintColor: Color.Red }, tooltip: "Favorite" };
  if (asset.screenshot) return { icon: Icon.Desktop, tooltip: "Screenshot" };
  return undefined;
}

function ErrorView({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const retry = <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />;
  const settings = (title: string, url: string) => (
    <ActionPanel>
      <Action title={title} icon={Icon.Gear} onAction={() => open(url)} />
      {retry}
    </ActionPanel>
  );
  if (error instanceof LibraryAccessError) {
    return (
      <Grid.EmptyView
        icon={Icon.Lock}
        title="Raycast needs Full Disk Access"
        description="macOS lets only apps with Full Disk Access read the Photos library, where the extension finds your items and their thumbnails."
        actions={settings("Open Privacy Settings", FULL_DISK_ACCESS)}
      />
    );
  }
  if (error instanceof PhotosAutomationError) {
    return (
      <Grid.EmptyView
        icon={Icon.Lock}
        title="Raycast may not control Photos"
        description="Allow Raycast to control Photos in System Settings › Privacy & Security › Automation."
        actions={settings("Open Automation Settings", AUTOMATION)}
      />
    );
  }
  if (error instanceof OtherLibraryError) {
    return (
      <Grid.EmptyView
        icon={Icon.Folder}
        title="Photos is showing another library"
        description={`${error.message} Open the System Photo Library in Photos (hold ⌥ while opening Photos), or make this one the System Photo Library in Photos › Settings › General.`}
        actions={<ActionPanel>{retry}</ActionPanel>}
      />
    );
  }
  const known = error instanceof LibraryMissingError || error instanceof LibrarySchemaError;
  return (
    <Grid.EmptyView
      icon={Icon.ExclamationMark}
      title={known ? "Can't read your Photos library" : "Photos didn't answer"}
      description={known ? error.message : "Photos didn't return the search. Try again, or open Photos once."}
      actions={<ActionPanel>{retry}</ActionPanel>}
    />
  );
}
