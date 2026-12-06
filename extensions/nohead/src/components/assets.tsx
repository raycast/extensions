import type { Asset, AssetKind } from "@nohead/sdk"
import {
  Action,
  ActionPanel,
  Detail,
  Form,
  Grid,
  Icon,
  Image,
  Keyboard,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api"
import {
  createDeeplink,
  useCachedPromise,
  useCachedState,
  useForm,
} from "@raycast/utils"
import { useRef, useState } from "react"
import type { QuicklinkContext } from "./quicklink"
import { Failure } from "./problem"
import { SignOutAction } from "./sign-out-action"
import { UploadForm } from "./upload-form"
import {
  assetMarkdown,
  assetUrl,
  formatBytes,
  previewMarkdown,
  resizeWidths,
  resizedUrl,
  thumbnailUrl,
} from "../lib/assets"
import { may } from "../lib/auth"
import { dateTime } from "../lib/format"
import { showFailure } from "../lib/data"
import { deleteWithRestore } from "../lib/delete"
import { nohead, web, type Project } from "../lib/nohead"
import { assetsUrl } from "../lib/urls"
import { shortcut } from "../lib/shortcuts"

const LIMIT = 60
const KINDS: { value: AssetKind | "all"; title: string; icon: Icon }[] = [
  { value: "all", title: "All Assets", icon: Icon.AppWindowGrid3x3 },
  { value: "image", title: "Images", icon: Icon.Image },
  { value: "video", title: "Videos", icon: Icon.Video },
  { value: "audio", title: "Audio", icon: Icon.Music },
  { value: "document", title: "Documents", icon: Icon.Document },
  { value: "other", title: "Other Files", icon: Icon.Paperclip },
]

/** A project's assets as a grid, filtered by kind. */
export function Assets(props: {
  project: Project
  /** The command's first screen, which Raycast titles. */
  root?: boolean
}) {
  const { project } = props
  const projectId = project.id
  const [query, setQuery] = useState("")
  const [kind, setKind] = useCachedState<AssetKind | "all">(
    "assets-kind",
    "all"
  )
  const abortable = useRef<AbortController>(null)

  const {
    data: assets = [],
    isLoading,
    error,
    revalidate,
    pagination,
  } = useCachedPromise(
    // A page at a time, the next as the grid scrolls to its end.
    (projectId: string, q: string, kind: AssetKind | "all") =>
      async ({ cursor }: { cursor?: string }) => {
        const page = await nohead(projectId).assets.list(
          {
            q: q.trim() || undefined,
            kind: kind === "all" ? undefined : kind,
            limit: LIMIT,
            cursor,
          },
          { signal: abortable.current?.signal }
        )
        return {
          data: page.data,
          hasMore: page.meta.has_more,
          cursor: page.meta.next_cursor ?? undefined,
        }
      },
    [projectId, query, kind],
    { keepPreviousData: true, abortable }
  )

  return (
    <Grid
      columns={5}
      // Square crops filling each cell, as in Nohead's own asset grid.
      fit={Grid.Fit.Fill}
      navigationTitle={props.root ? undefined : project.name}
      isLoading={isLoading}
      pagination={pagination}
      searchBarPlaceholder={`Search assets in ${project.name}`}
      onSearchTextChange={setQuery}
      throttle
      searchBarAccessory={
        <Grid.Dropdown
          tooltip="Kind"
          value={kind}
          onChange={(value) => setKind(value as AssetKind | "all")}
        >
          {KINDS.map((k) => (
            <Grid.Dropdown.Item
              key={k.value}
              value={k.value}
              title={k.title}
              icon={k.icon}
            />
          ))}
        </Grid.Dropdown>
      }
    >
      {error ? (
        <Failure title="Couldn’t load assets" error={error} />
      ) : (
        <Grid.EmptyView
          icon={Icon.Image}
          title={query ? "No matching assets" : "No assets yet"}
          actions={
            <ActionPanel>
              <UploadAction project={project} onUploaded={revalidate} />
            </ActionPanel>
          }
        />
      )}
      {assets.map((asset) => (
        <Grid.Item
          key={asset.id}
          content={
            asset.preview_url
              ? {
                  value: asset.preview_url,
                  tooltip: asset.alt || asset.filename,
                }
              : { value: kindIcon(asset), tooltip: asset.filename }
          }
          title={asset.filename}
          subtitle={formatBytes(asset.byte_size)}
          actions={
            <AssetActions
              asset={asset}
              project={project}
              onChange={revalidate}
            />
          }
        />
      ))}
    </Grid>
  )
}

/** An asset as an icon: a square of its image, else its kind of file. */
export function assetIcon(asset: Asset): Image.ImageLike {
  const url = thumbnailUrl(asset)
  return url
    ? { source: url, mask: Image.Mask.RoundedRectangle }
    : kindIcon(asset)
}

/** An asset's kind of file, for one with no preview. */
function kindIcon(asset: Asset): Icon {
  const type = asset.content_type
  if (type.startsWith("image/")) return Icon.Image
  if (type.startsWith("video/")) return Icon.Video
  if (type.startsWith("audio/")) return Icon.Music
  if (type === "application/pdf" || type.startsWith("text/"))
    return Icon.Document
  return Icon.Paperclip
}

interface AssetProps {
  asset: Asset
  project: Project
  /** After a change, with the asset as it is now when it's still there. */
  onChange: (asset?: Asset) => void
}

/** An asset larger, with its details; ↵ there copies its URL. */
function AssetPreview(props: AssetProps) {
  const { pop } = useNavigation()
  const [asset, setAsset] = useState(props.asset)
  const url = assetUrl(asset)
  return (
    <Detail
      navigationTitle={asset.filename}
      markdown={previewMarkdown(asset)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Type" text={asset.content_type} />
          <Detail.Metadata.Label
            title="Size"
            text={formatBytes(asset.byte_size)}
          />
          {asset.width && asset.height ? (
            <Detail.Metadata.Label
              title="Dimensions"
              text={`${asset.width} × ${asset.height} px`}
            />
          ) : null}
          <Detail.Metadata.Label title="Alt Text" text={asset.alt || "None"} />
          <Detail.Metadata.Label
            title="Uploaded"
            text={dateTime(asset.uploaded_at ?? asset.created_at)}
          />
          {url && <Detail.Metadata.Link title="URL" text="Open" target={url} />}
          <Detail.Metadata.Label title="ID" text={asset.id} />
        </Detail.Metadata>
      }
      actions={
        <AssetActions
          {...props}
          asset={asset}
          inPreview
          onChange={(changed) => {
            if (changed) setAsset(changed)
            else pop()
            props.onChange()
          }}
        />
      }
    />
  )
}

function AssetActions(props: AssetProps & { inPreview?: boolean }) {
  const { asset, project } = props
  const url = assetUrl(asset)
  const markdown = assetMarkdown(asset)

  function remove() {
    const assets = nohead(project.id).assets
    return deleteWithRestore({
      name: asset.filename,
      message:
        "Records that use it keep pointing at it, but it stops being served. Nohead keeps it for 30 days, when it can be restored.",
      remove: () => assets.delete(asset.id),
      onDeleted: () => props.onChange(),
      restore: () => assets.restore(asset.id),
      onRestored: (restored) => props.onChange(restored),
    })
  }

  return (
    <ActionPanel title={asset.filename}>
      <ActionPanel.Section>
        {!props.inPreview && (
          <Action.Push
            title="Show Asset"
            icon={Icon.Eye}
            target={<AssetPreview {...props} />}
          />
        )}
        {url && (
          <>
            {/* ⌘↵ pastes in the grid and the preview alike; ↵ in the
                preview copies, as the cursor may be nowhere to paste. */}
            {props.inPreview ? (
              <>
                <Action.CopyToClipboard title="Copy URL" content={url} />
                <Action.Paste title="Paste URL" content={url} />
              </>
            ) : (
              <>
                <Action.Paste title="Paste URL" content={url} />
                <Action.CopyToClipboard title="Copy URL" content={url} />
              </>
            )}
            {markdown && (
              <Action.CopyToClipboard
                title="Copy Markdown"
                content={markdown}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            )}
            {asset.image_url && (
              <ActionPanel.Submenu
                title="Copy Resized URL…"
                icon={Icon.Maximize}
                shortcut={shortcut("r", "shift")}
              >
                {resizeWidths(asset).map((width) => {
                  const resized = resizedUrl(asset, width)
                  return resized ? (
                    <Action.CopyToClipboard
                      key={width}
                      title={`${width} Pixels Wide`}
                      content={resized}
                    />
                  ) : null
                })}
              </ActionPanel.Submenu>
            )}
            <Action.OpenInBrowser
              title="Open URL"
              url={url}
              shortcut={Keyboard.Shortcut.Common.Open}
            />
          </>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.OpenInBrowser
          title="Open Assets in Nohead"
          url={assetsUrl(web(), project.id)}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
        />
        <Action.CopyToClipboard
          title="Copy ID"
          content={asset.id}
          shortcut={shortcut(".")}
        />
        {may("assets:write", project) && (
          <Action.Push
            title="Edit Alt Text"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            target={
              <AltTextForm
                asset={asset}
                projectId={project.id}
                onSaved={(saved) => props.onChange(saved)}
              />
            }
          />
        )}
        <UploadAction
          project={project}
          onUploaded={() => props.onChange(asset)}
        />
        <AssetsQuicklinkAction project={project} />
        {may("assets:write", project) && (
          <Action
            title="Delete Asset"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => void remove()}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => props.onChange(asset)}
        />
        <SignOutAction />
      </ActionPanel.Section>
    </ActionPanel>
  )
}

/** A quicklink that opens the project's assets, such as "Website Assets". */
function AssetsQuicklinkAction(props: { project: Project }) {
  const context: QuicklinkContext = { projectId: props.project.id }
  return (
    <Action.CreateQuicklink
      title="Create Quicklink to Assets"
      icon={Icon.Link}
      quicklink={{
        name: `${props.project.name} Assets`,
        link: createDeeplink({ command: "assets", context }),
      }}
    />
  )
}

function UploadAction(props: { project: Project; onUploaded: () => void }) {
  return (
    <Action.Push
      title="Upload Asset"
      icon={Icon.Upload}
      shortcut={shortcut("u")}
      target={<UploadForm {...props} />}
    />
  )
}

function AltTextForm(props: {
  asset: Asset
  projectId: string
  onSaved: (asset: Asset) => void
}) {
  const { pop } = useNavigation()
  const { handleSubmit, itemProps } = useForm<{ alt: string }>({
    initialValues: { alt: props.asset.alt ?? "" },
    async onSubmit({ alt }) {
      try {
        const saved = await nohead(props.projectId).assets.update(
          props.asset.id,
          { alt: alt.trim() || null }
        )
        await showToast({ style: Toast.Style.Success, title: "Saved alt text" })
        props.onSaved(saved)
        pop()
      } catch (error) {
        await showFailure("Couldn’t save the alt text", error)
      }
    },
  })
  return (
    <Form
      navigationTitle={props.asset.filename}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Alt Text"
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        {...itemProps.alt}
        title="Alt Text"
        placeholder="What the image shows"
        info="Used wherever the asset appears, unless a record gives its own."
      />
    </Form>
  )
}
