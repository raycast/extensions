import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useState } from "react";
import {
  ApiError,
  deleteLink,
  Link,
  listCollections,
  listLinks,
  listTags,
  showApiErrorToast,
  toLinkInput,
  updateLink,
} from "./api";
import { LinkForm } from "./link-form";
import { addToken, parseSearchQuery, tagToken } from "./search-query";
import { useDebouncedValue } from "./use-debounced-value";

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 250;

export default function Command(
  props: LaunchProps<{ arguments: Arguments.SearchLinks }>,
) {
  const [searchText, setSearchText] = useState(
    props.arguments.query || props.fallbackText || "",
  );
  const debouncedSearchText = useDebouncedValue(searchText, SEARCH_DEBOUNCE_MS);

  const onError = (error: Error) =>
    showApiErrorToast(error, "Could not load links");
  const tags = useCachedPromise(listTags, [], { onError });
  const collections = useCachedPromise(listCollections, [], { onError });

  const query = parseSearchQuery(
    debouncedSearchText,
    tags.data ?? [],
    collections.data ?? [],
  );

  const { data, error, isLoading, pagination, mutate, revalidate } =
    useCachedPromise(
      ({ text, ...filters }: ReturnType<typeof parseSearchQuery>) =>
        async ({ page }: { page: number }) => {
          const { data, pagination } = await listLinks({
            query: text,
            page: page + 1,
            pageSize: PAGE_SIZE,
            ...filters,
          });
          return {
            data,
            hasMore: pagination.currentPage < pagination.totalPages,
          };
        },
      [query],
      {
        keepPreviousData: true,
        execute: tags.data !== undefined && collections.data !== undefined,
        onError,
      },
    );

  const addFilter = (token: string) =>
    setSearchText((current) => addToken(current, token));

  async function setFlags(
    link: Link,
    changes: Partial<Pick<Link, "favourite" | "forLater">>,
    successTitle: string,
  ) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Saving link",
    });
    try {
      await mutate(updateLink(link.id, { ...toLinkInput(link), ...changes }), {
        optimisticUpdate: (links) =>
          links?.map((item) =>
            item.id === link.id ? { ...item, ...changes } : item,
          ),
      });
      toast.style = Toast.Style.Success;
      toast.title = successTitle;
    } catch (error) {
      await toast.hide();
      await showApiErrorToast(error, "Could not save link");
    }
  }

  async function remove(link: Link) {
    const confirmed = await confirmAlert({
      title: "Delete Link?",
      message: link.title || link.url,
      icon: Icon.Trash,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;

    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Deleting link",
    });
    try {
      await mutate(deleteLink(link.id), {
        optimisticUpdate: (links) =>
          links?.filter((item) => item.id !== link.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = "Link deleted";
    } catch (error) {
      await toast.hide();
      await showApiErrorToast(error, "Could not delete link");
    }
  }

  const reload = () => {
    revalidate();
    tags.revalidate();
    collections.revalidate();
  };
  const loadError = error ?? tags.error ?? collections.error;

  const [isShowingDetail, setIsShowingDetail] = useCachedState(
    "is-showing-detail",
    false,
  );
  const toggleDetail = () => setIsShowingDetail((current) => !current);

  return (
    <List
      isShowingDetail={isShowingDetail}
      isLoading={isLoading || tags.isLoading || collections.isLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder='Search, or filter with is:favourite, is:for-later, #tag, collection:"Name"'
      pagination={pagination}
      filtering={false}
    >
      {loadError ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load links"
          description={loadError.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={reload}
              />
              {loadError instanceof ApiError && loadError.status === 401 && (
                <Action
                  title="Open Extension Preferences"
                  icon={Icon.Gear}
                  onAction={openExtensionPreferences}
                />
              )}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView icon={Icon.Link} title="No links found" />
      )}
      {data?.map((link) => (
        <LinkItem
          key={link.id}
          link={link}
          onAddFilter={addFilter}
          onSetFlags={setFlags}
          onDelete={remove}
          onSaved={reload}
          isShowingDetail={isShowingDetail}
          onToggleDetail={toggleDetail}
        />
      ))}
    </List>
  );
}

function LinkItem({
  link,
  onAddFilter,
  onSetFlags,
  onDelete,
  onSaved,
  isShowingDetail,
  onToggleDetail,
}: {
  link: Link;
  onAddFilter: (token: string) => void;
  onSetFlags: (
    link: Link,
    changes: Partial<Pick<Link, "favourite" | "forLater">>,
    successTitle: string,
  ) => void;
  onDelete: (link: Link) => void;
  onSaved: () => void;
  isShowingDetail: boolean;
  onToggleDetail: () => void;
}) {
  const accessories: List.Item.Accessory[] = [
    ...(link.forLater ? [{ icon: Icon.Mug, tooltip: "For later" }] : []),
    ...(link.favourite ? [{ icon: Icon.Heart, tooltip: "Favorite" }] : []),
  ];

  return (
    <List.Item
      title={link.title || link.url}
      subtitle={
        isShowingDetail
          ? undefined
          : `${hostname(link.url)} · ${timeAgo(link.createdAt)}`
      }
      accessories={isShowingDetail ? undefined : accessories}
      detail={<LinkDetail link={link} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.OpenInBrowser url={link.url} />
            <Action.CopyToClipboard title="Copy URL" content={link.url} />
            <Action
              title={isShowingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "d" },
                Windows: { modifiers: ["ctrl"], key: "d" },
              }}
              onAction={onToggleDetail}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title={
                link.favourite ? "Remove from Favorites" : "Add to Favorites"
              }
              icon={Icon.Heart}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "f" },
                Windows: { modifiers: ["ctrl", "shift"], key: "f" },
              }}
              onAction={() =>
                onSetFlags(
                  link,
                  { favourite: !link.favourite },
                  link.favourite
                    ? "Removed from favorites"
                    : "Added to favorites",
                )
              }
            />
            <Action
              title={link.forLater ? "Unmark for Later" : "Mark for Later"}
              icon={Icon.Mug}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "l" },
                Windows: { modifiers: ["ctrl", "shift"], key: "l" },
              }}
              onAction={() =>
                onSetFlags(
                  link,
                  { forLater: !link.forLater },
                  link.forLater ? "Unmarked for later" : "Marked for later",
                )
              }
            />
            <Action.Push
              title="Edit Link"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              target={<LinkForm link={link} onSaved={onSaved} />}
            />
          </ActionPanel.Section>
          <ActionPanel.Section title="Filter">
            {link.tags.map((tag) => (
              <Action
                key={tag.id}
                title={`Filter by #${tag.name}`}
                icon={Icon.Tag}
                onAction={() => onAddFilter(tagToken(tag))}
              />
            ))}
          </ActionPanel.Section>
          <ActionPanel.Section>
            <Action
              title="Delete Link"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={Keyboard.Shortcut.Common.Remove}
              onAction={() => onDelete(link)}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function LinkDetail({ link }: { link: Link }) {
  return (
    <List.Item.Detail
      markdown={link.description || undefined}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Link
            title="URL"
            text={hostname(link.url)}
            target={link.url}
          />
          <List.Item.Detail.Metadata.Label
            title="Collection"
            text={link.collection?.name ?? "None"}
            icon={link.collection ? Icon.Folder : undefined}
          />
          {link.tags.length > 0 ? (
            <List.Item.Detail.Metadata.TagList title="Tags">
              {link.tags.map((tag) => (
                <List.Item.Detail.Metadata.TagList.Item
                  key={tag.id}
                  text={tag.name}
                />
              ))}
            </List.Item.Detail.Metadata.TagList>
          ) : (
            <List.Item.Detail.Metadata.Label title="Tags" text="None" />
          )}
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="Favorite"
            text={String(link.favourite)}
            icon={link.favourite ? Icon.Heart : undefined}
          />
          <List.Item.Detail.Metadata.Label
            title="For Later"
            text={String(link.forLater)}
            icon={link.forLater ? Icon.Mug : undefined}
          />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="Added"
            text={formatDate(link.createdAt)}
          />
          {link.updatedAt !== link.createdAt && (
            <List.Item.Detail.Metadata.Label
              title="Updated"
              text={formatDate(link.updatedAt)}
            />
          )}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

const TIME_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 60 * 60],
  ["month", 30 * 24 * 60 * 60],
  ["week", 7 * 24 * 60 * 60],
  ["day", 24 * 60 * 60],
  ["hour", 60 * 60],
  ["minute", 60],
];

function timeAgo(value: string) {
  const seconds = (new Date(value).getTime() - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const [unit, size] = TIME_UNITS.find(
    ([, size]) => Math.abs(seconds) >= size,
  ) ?? ["second", 1];
  return format.format(Math.round(seconds / size), unit);
}

function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
