import { getQuotation, textCard } from "../text-card";
import { usePinnedObjects } from "../use-pins";
import { Action, ActionPanel, Color, Grid, Icon, List, getPreferenceValues } from "@raycast/api";
import { getFavicon, showFailureToast, useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import { getObjectScreenshotUrls, getObjectThumbnailUrls, listObjects } from "../api";
import {
  getObjectUrl,
  getObjectListIcon,
  getObjectPreviewSource,
  getObjectSubtitle,
  getObjectTypeLabel,
  getUserTagNames,
} from "../helpers";
import { getObjectDisplayTitle } from "../display-title";
import { getErrorEmptyView } from "../error-utils";
import { buildObjectQuery, TypeFilter } from "../object-query";
import { ObjectActions } from "./ObjectActions";
import { getObjectKind, matchesTypeFilter } from "../object-kind";

// Grid.Fit.Fill applies to every tile. Pad only the favicon, leaving previews full size.
async function loadGridFavicons(_scope: string, origins: string[]): Promise<Record<string, string>> {
  const icons: Record<string, string> = {};
  await Promise.all(
    origins.map(async (origin) => {
      const icon = getFavicon(origin);
      if (
        typeof icon !== "object" ||
        !("source" in icon) ||
        typeof icon.source !== "string" ||
        !icon.source.startsWith("https://")
      )
        return;
      try {
        const response = await fetch(icon.source, { signal: AbortSignal.timeout(5000) });
        const type = response.headers.get("content-type")?.split(";")[0];
        if (
          !response.ok ||
          !type ||
          !["image/png", "image/jpeg", "image/webp", "image/x-icon", "image/vnd.microsoft.icon"].includes(type)
        )
          return;
        const data = Buffer.from(await response.arrayBuffer()).toString("base64");
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="320" height="240"><image x="125" y="85" width="70" height="70" xlink:href="data:${type};base64,${data}"/></svg>`;
        icons[origin] = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      } catch {
        // Keep the bookmark when the provider is unavailable.
      }
    }),
  );
  return icons;
}

const OBJECT_FETCH_LIMIT = 200;

export type ObjectListLoaderArgs = {
  query: string | undefined;
  searchText: string;
  typeFilter: TypeFilter;
};

const GRID_TYPES = new Set<TypeFilter>(["image", "video", "pdf"]);
const GRID_COLUMN_OPTIONS = new Set([3, 4, 5, 6]);

function isGridType(typeFilter: TypeFilter): boolean {
  return GRID_TYPES.has(typeFilter);
}

function getMediaGridColumns(): number {
  const value = Number(getPreferenceValues<Preferences>().mediaGridColumns ?? "3");
  return GRID_COLUMN_OPTIONS.has(value) ? value : 3;
}

function getTypeFilterIcon(typeFilter: TypeFilter): Icon {
  switch (typeFilter) {
    case "image":
      return Icon.Image;
    case "article":
      return Icon.Globe;
    case "note":
      return Icon.Pencil;
    case "video":
      return Icon.Video;
    case "pdf":
      return Icon.Document;
    default:
      return Icon.List;
  }
}

export function ObjectList(props: {
  topOfMind?: boolean;
  datasetKey?: string;
  hiddenAccessoryTagNames?: string[];
  searchBarPlaceholder: string;
  emptyTitle: string;
  emptyDescription: string;
  initialType?: TypeFilter;
  loadObjects?: (
    args: ObjectListLoaderArgs,
  ) => Promise<ReturnType<typeof listObjects> extends Promise<infer T> ? T : never>;
  errorTitle?: string;
  errorEmptyView?: (error: unknown) => { title: string; description: string } | undefined;
}) {
  const pins = usePinnedObjects(!!props.topOfMind);
  const datasetKey = pins.scope + ":" + (props.topOfMind ? "pins" : (props.datasetKey ?? "global"));
  const hiddenAccessoryTagNames = new Set((props.hiddenAccessoryTagNames ?? []).map((name) => name.toLowerCase()));
  const [searchText, setSearchText] = useState("");
  const [selectedType, setSelectedType] = useState<TypeFilter>(props.initialType ?? "all");
  const [deletedObjectIds, setDeletedObjectIds] = useState<Set<string>>(new Set());

  const {
    data: results = [],
    isLoading: searching,
    error: searchError,
    revalidate: reloadResults,
  } = useCachedPromise(
    async (scopeKey: string, query: string, typeFilter: TypeFilter) => {
      const builtQuery = buildObjectQuery(query, typeFilter);
      const loadObjects =
        props.loadObjects ??
        (async ({ query }: ObjectListLoaderArgs) =>
          await listObjects({
            q: query,
            limit: OBJECT_FETCH_LIMIT,
          }));

      return await loadObjects({
        query: builtQuery,
        searchText: query,
        typeFilter,
      });
    },
    [datasetKey, searchText, selectedType],
    {
      execute: !props.topOfMind,
      onError: (error) => {
        if (props.errorEmptyView?.(error)) {
          return;
        }

        void showFailureToast(error, { title: props.errorTitle ?? "Couldn't load your mymind items" });
      },
    },
  );

  const objects = props.topOfMind ? pins.objects : results;
  const error = props.topOfMind ? pins.error : searchError;
  const isLoading = props.topOfMind ? pins.isLoading : searching;
  const revalidate = props.topOfMind ? pins.refresh : reloadResults;
  const filter = props.topOfMind ? searchText.trim().toLowerCase() : "";
  const hasFilter = filter || selectedType !== "all";
  const emptyTitle = props.topOfMind && hasFilter ? "No Matching Items" : props.emptyTitle;
  const emptyDescription = props.topOfMind && hasFilter ? "Try another search or type filter." : props.emptyDescription;
  const retry =
    props.topOfMind && error ? (
      <ActionPanel>
        <Action title="Retry" icon={Icon.ArrowClockwise} onAction={pins.refresh} />
      </ActionPanel>
    ) : undefined;

  async function handleObjectDeleted(objectId: string) {
    setDeletedObjectIds((current) => new Set(current).add(objectId));
    if (!props.topOfMind) await revalidate();
  }

  const filteredObjects = useMemo(
    () =>
      objects.filter(
        (item) =>
          !item.deleted &&
          !deletedObjectIds.has(item.id) &&
          matchesTypeFilter(item, selectedType) &&
          (!filter ||
            [
              getObjectDisplayTitle(item),
              item.url,
              item.summary,
              getQuotation(item)?.body,
              typeof item.content?.body === "string" ? item.content.body : "",
              ...item.tags.map((tag) => tag.name),
            ].some((value) => value?.toLowerCase().includes(filter))),
      ),
    [deletedObjectIds, objects, selectedType, filter],
  );
  const errorEmptyView = error
    ? (props.errorEmptyView?.(error) ?? getErrorEmptyView(error, props.errorTitle ?? "Couldn't load your mymind items"))
    : undefined;
  const shouldUseGrid = props.topOfMind || isGridType(selectedType);
  const mediaGridColumns = getMediaGridColumns();
  // Keep the preview requests stable while filtering the saved pins locally.
  const previewObjects = props.topOfMind ? objects : filteredObjects;
  const mediaObjectIds = useMemo(
    () =>
      previewObjects
        .filter((item) => {
          const kind = getObjectKind(item);
          return (
            kind === "image" ||
            kind === "video" ||
            kind === "pdf" ||
            (props.topOfMind && kind !== "note" && !getQuotation(item))
          );
        })
        .map((item) => item.id),
    [previewObjects, props.topOfMind],
  );
  const { data: thumbnailUrls = {}, isLoading: loadingThumbnails } = useCachedPromise(
    async (scopeKey: string, ids: string[]) => await getObjectThumbnailUrls(ids, "1000x1000"),
    [datasetKey, mediaObjectIds],
    {
      initialData: {},
    },
  );
  const { data: screenshotUrls = {}, isLoading: loadingScreenshots } = useCachedPromise(
    async (scopeKey: string, ids: string[]) => await getObjectScreenshotUrls(ids),
    [datasetKey, mediaObjectIds],
    {
      initialData: {},
    },
  );
  const linkOrigins = useMemo(() => {
    const origins: Record<string, string> = {};
    if (props.topOfMind && !loadingThumbnails && !loadingScreenshots) {
      for (const item of objects) {
        if (thumbnailUrls[item.id] || screenshotUrls[item.id] || getObjectKind(item) !== "link") continue;
        const url = getObjectUrl(item);
        if (url) origins[item.id] = new URL(url).origin;
      }
    }
    return origins;
  }, [props.topOfMind, objects, loadingThumbnails, loadingScreenshots, thumbnailUrls, screenshotUrls]);
  const origins = [...new Set(Object.values(linkOrigins))];
  const { data: favicons = {} } = useCachedPromise(loadGridFavicons, [datasetKey, origins], {
    execute: origins.length > 0,
  });
  const dropdown = (
    <List.Dropdown
      tooltip="Filter Results"
      value={selectedType}
      onChange={(value) => setSelectedType(value as TypeFilter)}
    >
      <List.Dropdown.Section title="Type">
        <List.Dropdown.Item title="All Types" value="all" icon={getTypeFilterIcon("all")} />
        <List.Dropdown.Item title="Images" value="image" icon={getTypeFilterIcon("image")} />
        <List.Dropdown.Item title="Articles" value="article" icon={getTypeFilterIcon("article")} />
        <List.Dropdown.Item title="Notes" value="note" icon={getTypeFilterIcon("note")} />
        <List.Dropdown.Item title="Videos" value="video" icon={getTypeFilterIcon("video")} />
        <List.Dropdown.Item title="PDFs" value="pdf" icon={getTypeFilterIcon("pdf")} />
      </List.Dropdown.Section>
    </List.Dropdown>
  );

  if (shouldUseGrid) {
    return (
      <Grid
        key={`grid:${datasetKey}`}
        columns={mediaGridColumns}
        aspectRatio="4/3"
        fit={Grid.Fit.Fill}
        filtering={false}
        isLoading={isLoading}
        onSearchTextChange={setSearchText}
        searchBarPlaceholder={props.searchBarPlaceholder}
        searchBarAccessory={dropdown}
        throttle
      >
        {filteredObjects.length === 0 && !isLoading ? (
          <Grid.EmptyView
            title={errorEmptyView?.title ?? emptyTitle}
            actions={retry}
            description={errorEmptyView?.description ?? emptyDescription}
          />
        ) : null}
        {filteredObjects.map((item) => {
          const quote = props.topOfMind ? getQuotation(item) : undefined;
          const note =
            props.topOfMind && getObjectKind(item) === "note" && typeof item.content?.body === "string"
              ? item.content.body
              : undefined;
          const card = quote ? textCard(quote.body, true) : note ? textCard(note, false) : undefined;
          const subtitle = quote
            ? "Quote"
            : (getObjectSubtitle(item) ?? (props.topOfMind ? getObjectTypeLabel(item) : undefined));
          const userTagNames = getUserTagNames(item, 2).filter(
            (tagName) => !hiddenAccessoryTagNames.has(tagName.toLowerCase()),
          );

          const thumbnailUrl = thumbnailUrls[item.id];
          const screenshotUrl = screenshotUrls[item.id];
          const preview = props.topOfMind
            ? (card ??
              thumbnailUrl ??
              screenshotUrl ??
              favicons[linkOrigins[item.id]] ?? {
                source: getObjectKind(item) === "note" ? "grid-pencil.svg" : "grid-bookmark.svg",
                tintColor: Color.SecondaryText,
              })
            : getObjectPreviewSource(item, { screenshotUrl, thumbnailUrl });

          return (
            <Grid.Item
              key={item.id}
              content={preview}
              title={quote?.name ?? getObjectDisplayTitle(item)}
              subtitle={subtitle}
              keywords={[getObjectTypeLabel(item), ...item.tags.map((tag) => tag.name), subtitle ?? ""]}
              accessory={
                !props.topOfMind && pins.ids?.has(item.id)
                  ? { icon: Icon.Pin, tooltip: ["Top of Mind", ...userTagNames].join(", ") }
                  : userTagNames.length > 0
                    ? { tooltip: userTagNames.join(", ") }
                    : undefined
              }
              actions={
                <ObjectActions
                  pinned={pins.ids?.has(item.id)}
                  object={item}
                  onDeleted={() => handleObjectDeleted(item.id)}
                  onRefetch={revalidate}
                />
              }
            />
          );
        })}
      </Grid>
    );
  }

  return (
    <List
      key={`list:${datasetKey}`}
      filtering={false}
      isLoading={isLoading}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={props.searchBarPlaceholder}
      throttle
      searchBarAccessory={dropdown}
    >
      {filteredObjects.length === 0 && !isLoading ? (
        <List.EmptyView
          title={errorEmptyView?.title ?? emptyTitle}
          actions={retry}
          description={errorEmptyView?.description ?? emptyDescription}
        />
      ) : null}
      {filteredObjects.map((item) => {
        const subtitle = getObjectSubtitle(item);
        const userTagNames = getUserTagNames(item).filter(
          (tagName) => !hiddenAccessoryTagNames.has(tagName.toLowerCase()),
        );

        return (
          <List.Item
            key={item.id}
            icon={getObjectListIcon(item, {
              screenshotUrl: screenshotUrls[item.id],
              thumbnailUrl: thumbnailUrls[item.id],
            })}
            title={getObjectDisplayTitle(item)}
            subtitle={subtitle}
            accessories={[
              ...userTagNames.map((tagName) => ({ tag: tagName })),
              ...(!props.topOfMind && pins.ids?.has(item.id) ? [{ icon: Icon.Pin, tooltip: "Top of Mind" }] : []),
            ]}
            keywords={[getObjectTypeLabel(item), ...item.tags.map((tag) => tag.name), subtitle ?? ""]}
            actions={
              <ObjectActions
                pinned={pins.ids?.has(item.id)}
                object={item}
                onDeleted={() => handleObjectDeleted(item.id)}
                onRefetch={revalidate}
              />
            }
          />
        );
      })}
    </List>
  );
}
