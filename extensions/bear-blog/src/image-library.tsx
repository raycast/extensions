import {
  Action,
  ActionPanel,
  Detail,
  Grid,
  Icon,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import { BlogImage, imageMarkdown } from "./bear-api";
import { bear } from "./connection";
import { DeleteAction } from "./delete-action";
import { useSearchAll } from "./use-search-all";
import { UploadImage } from "./upload-image";

function ImageLinks({ image }: { image: BlogImage }) {
  return (
    <>
      <Action.CopyToClipboard title="Copy Image URL" content={image.url} />
      <Action.CopyToClipboard
        title="Copy Image Markdown"
        content={imageMarkdown(image)}
      />
      <Action.OpenInBrowser title="Open Image in Browser" url={image.url} />
    </>
  );
}

export function ImageLibrary({
  onInsert,
  pickTitle = "Insert Image",
}: {
  onInsert?: (image: BlogImage) => void;
  pickTitle?: string;
}) {
  const { pop } = useNavigation();
  const [search, setSearch] = useState("");
  const [total, setTotal] = useState<number>();
  const { data, isLoading, pagination, error, revalidate } = usePromise(
    () =>
      async ({ cursor }: { cursor?: number }) => {
        const page = await bear().images(cursor ?? 1);
        setTotal(page.count);
        return {
          data: page.media,
          cursor: page.next_page,
          hasMore: page.next_page !== null,
        };
      },
    [],
  );
  const { searchAll, setSearchAll, hasMore } = useSearchAll(
    pagination,
    isLoading,
    error,
  );
  const term = search.trim().toLowerCase();
  const images = data?.filter(
    (image) =>
      !term ||
      [image.name, ...image.tags].some((text) =>
        text.toLowerCase().includes(term),
      ),
  );
  const uploadAction = (
    <Action.Push
      title="Upload Image…"
      icon={Icon.Upload}
      shortcut={{
        macOS: { modifiers: ["cmd"], key: "u" },
        Windows: { modifiers: ["ctrl"], key: "u" },
      }}
      target={
        <UploadImage
          onUploaded={() => {
            pop();
            setSearch("");
            void revalidate();
          }}
        />
      }
    />
  );
  return (
    <Grid
      navigationTitle={onInsert ? pickTitle : undefined}
      columns={4}
      fit={Grid.Fit.Contain}
      searchBarPlaceholder="Search by filename or tag…"
      searchText={search}
      onSearchTextChange={(value) => {
        setSearch(value);
        if (!value.trim()) setSearchAll(false);
      }}
      filtering={false}
      isLoading={isLoading}
      pagination={term ? undefined : pagination}
    >
      <Grid.EmptyView
        title={
          error
            ? "Could Not Load Images"
            : isLoading
              ? "Loading Images…"
              : search
                ? "No Matching Images"
                : "No Images in This Blog"
        }
        description={
          error?.message ??
          (total === 0
            ? "0 uploaded images. Upload an image to your Bear Blog media library to see it here."
            : undefined)
        }
        actions={
          <ActionPanel>
            {uploadAction}
            <Action
              title="Refresh Images"
              icon={Icon.RotateClockwise}
              onAction={revalidate}
            />
          </ActionPanel>
        }
      />
      {images && images.length > 0 && (
        <Grid.Section title="Images" subtitle={String(total ?? images.length)}>
          {images.map((image) => (
            <Grid.Item
              key={image.id}
              id={String(image.id)}
              content={{ source: image.url }}
              title={image.name}
              subtitle={
                image.created_at
                  ? new Date(image.created_at).toLocaleDateString()
                  : undefined
              }
              keywords={image.tags}
              actions={
                <ActionPanel>
                  {onInsert && (
                    <Action
                      title={pickTitle}
                      icon={Icon.Image}
                      onAction={() => {
                        onInsert(image);
                        pop();
                      }}
                    />
                  )}
                  <Action.Push
                    title="View Image"
                    icon={Icon.Eye}
                    target={
                      <Detail
                        navigationTitle={image.name}
                        markdown={imageMarkdown(image)}
                        metadata={
                          <Detail.Metadata>
                            <Detail.Metadata.Label
                              title="Filename"
                              text={image.name}
                            />
                            <Detail.Metadata.Label
                              title="Type"
                              text={image.type}
                            />
                            {image.created_at && (
                              <Detail.Metadata.Label
                                title="Uploaded"
                                text={new Date(
                                  image.created_at,
                                ).toLocaleString()}
                              />
                            )}
                            {image.tags.length > 0 && (
                              <Detail.Metadata.TagList title="Tags">
                                {image.tags.map((tag) => (
                                  <Detail.Metadata.TagList.Item
                                    key={tag}
                                    text={tag}
                                  />
                                ))}
                              </Detail.Metadata.TagList>
                            )}
                            <Detail.Metadata.Link
                              title="Source"
                              text={new URL(image.url).hostname}
                              target={image.url}
                            />
                          </Detail.Metadata>
                        }
                        actions={
                          <ActionPanel>
                            <ImageLinks image={image} />
                            <DeleteAction
                              kind="Image"
                              name={image.name}
                              remove={() => bear().deleteImage(image.id)}
                              onDeleted={() => {
                                pop();
                                void revalidate();
                              }}
                            />
                          </ActionPanel>
                        }
                      />
                    }
                  />
                  <ImageLinks image={image} />
                  {uploadAction}
                  <Action
                    title="Refresh Images"
                    icon={Icon.RotateClockwise}
                    onAction={revalidate}
                  />
                  <DeleteAction
                    kind="Image"
                    name={image.name}
                    remove={() => bear().deleteImage(image.id)}
                    onDeleted={revalidate}
                  />
                </ActionPanel>
              }
            />
          ))}
        </Grid.Section>
      )}
      {term && hasMore && !searchAll && !isLoading && (
        <Grid.Item
          id="search-all"
          title="Search All Images"
          content={Icon.MagnifyingGlass}
          actions={
            <ActionPanel>
              <Action
                title="Search All Images"
                icon={Icon.MagnifyingGlass}
                onAction={() => setSearchAll(true)}
              />
            </ActionPanel>
          }
        />
      )}
    </Grid>
  );
}
