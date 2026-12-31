import type { Media } from "@publishq/sdk";
import { Action, ActionPanel, Grid, Icon, Keyboard } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { ApiKeyRequired } from "./components/api-key-required";
import { launchCreatePost } from "./components/launch-create-post";
import { GridLoadError } from "./components/load-error";
import { ClientProps, withApiKey } from "./components/with-api-key";
import { MEDIA_URL, PublishQApiError, unwrap } from "./lib/api";
import { mediaTitle } from "./lib/media";
import { mediaFilterQuery, MediaFilter, ALL_MEDIA } from "./lib/media-filter";
import type { CreatePostLaunchContext } from "./create-post";

const PAGE_SIZE = 60;

function createPostWith(media: Media) {
  return launchCreatePost({ media: [{ id: media.id, type: media.type }] } satisfies CreatePostLaunchContext);
}

function SearchMedia({ client }: ClientProps) {
  const [filter, setFilter] = useState<MediaFilter>(ALL_MEDIA);

  const { data: folders = [] } = useCachedPromise(async () => (await unwrap(client.media.listFolders())).folders, [], {
    failureToastOptions: { title: "Could not load your media folders" },
  });

  const { data, isLoading, error, pagination, revalidate } = useCachedPromise(
    (current: MediaFilter) =>
      async (options: { page: number }): Promise<{ data: Media[]; hasMore: boolean }> => {
        const { media, pagination } = await unwrap(
          client.media.list({ page: options.page + 1, limit: PAGE_SIZE, ...mediaFilterQuery(current) }),
        );
        return { data: media, hasMore: pagination.hasNext };
      },
    [filter],
    { keepPreviousData: true, failureToastOptions: { title: "Could not load your media" } },
  );

  if (error instanceof PublishQApiError && error.isAuthError) {
    return <ApiKeyRequired reason={error.message} />;
  }

  return (
    <Grid
      isLoading={isLoading}
      pagination={pagination}
      columns={5}
      fit={Grid.Fit.Fill}
      aspectRatio="1"
      searchBarPlaceholder="Search media"
      searchBarAccessory={
        <Grid.Dropdown tooltip="Filter media" value={filter} onChange={(value) => setFilter(value as MediaFilter)}>
          <Grid.Dropdown.Section title="Type">
            <Grid.Dropdown.Item title="All Media" value={ALL_MEDIA} icon={Icon.AppWindowGrid3x3} />
            <Grid.Dropdown.Item title="Images" value="type:IMAGE" icon={Icon.Image} />
            <Grid.Dropdown.Item title="Videos" value="type:VIDEO" icon={Icon.Video} />
          </Grid.Dropdown.Section>
          {folders.length > 0 && (
            <Grid.Dropdown.Section title="Folder">
              {folders.map((folder) => (
                <Grid.Dropdown.Item
                  key={folder.path}
                  title={`${folder.path} (${folder.fileCount})`}
                  value={`folder:${folder.path}`}
                  icon={Icon.Folder}
                />
              ))}
            </Grid.Dropdown.Section>
          )}
        </Grid.Dropdown>
      }
    >
      {error && !data?.length ? (
        <GridLoadError title="Could not load your media" error={error} onRetry={revalidate} />
      ) : (
        <Grid.EmptyView
          icon={Icon.Image}
          title="No media"
          description="Upload images and videos in PublishQ or attach them in Create Post."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Media Library" url={MEDIA_URL} />
            </ActionPanel>
          }
        />
      )}
      {(data ?? []).map((item) => (
        <Grid.Item
          key={item.id}
          content={
            item.type === "VIDEO"
              ? { value: { source: Icon.Video }, tooltip: "Video" }
              : { value: { source: item.url }, tooltip: mediaTitle(item) }
          }
          title={mediaTitle(item)}
          subtitle={item.usageCount ? `In ${item.usageCount} post${item.usageCount === 1 ? "" : "s"}` : undefined}
          keywords={[item.type, item.folderPath ?? ""]}
          actions={
            <ActionPanel>
              <Action title="Create Post with This Media" icon={Icon.Plus} onAction={() => createPostWith(item)} />
              <Action.OpenInBrowser title={item.type === "VIDEO" ? "Open Video" : "Open Image"} url={item.url} />
              <Action.CopyToClipboard title="Copy URL" content={item.url} shortcut={Keyboard.Shortcut.Common.Copy} />
              <Action.CopyToClipboard title="Copy Media ID" content={item.id} />
              <Action.OpenInBrowser title="Open Media Library" url={MEDIA_URL} />
            </ActionPanel>
          }
        />
      ))}
    </Grid>
  );
}

export default withApiKey(SearchMedia);
