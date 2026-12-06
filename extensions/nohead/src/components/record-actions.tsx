import type { Collection, NoheadRecord } from "@nohead/sdk"
import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  showHUD,
  showToast,
  Toast,
} from "@raycast/api"
import { createDeeplink } from "@raycast/utils"
import { may } from "../lib/auth"
import { showFailure } from "../lib/data"
import { deleteWithRestore } from "../lib/delete"
import { recordTitle } from "../lib/fields"
import { nohead, web, type Project } from "../lib/nohead"
import { collectionUrl, newRecordUrl } from "../lib/urls"
import type { QuicklinkContext } from "./quicklink"
import { RecordForm } from "./record-form"
import { RecordPreview } from "./record-preview"
import { ScheduleForm } from "./schedule-form"
import { SignOutAction } from "./sign-out-action"
import { shortcut } from "../lib/shortcuts"

export function RecordActions(props: {
  project: Project
  record: NoheadRecord
  collection?: Collection
  collections: Collection[]
  onChange: () => void
  /** In the list: whether its details panel shows, and how to toggle it. */
  showingDetail?: boolean
  onToggleDetail?: () => void
  /** In Show Record, where ↵ edits and a delete closes it. */
  inPreview?: boolean
  onDeleted?: () => void
}) {
  const { record, project, collection } = props
  const projectId = project.id
  const title = recordTitle(collection?.fields, record)
  const published = Boolean(record.published_at)
  const canPublish = may("records:publish", project)
  const canChange = may("records:write", project)

  /**
   * The record's data as JSON, read again for it: a list's records hold
   * rich text as plain text, where JSON keeps it as Markdown.
   */
  async function copyJson() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Copying JSON",
    })
    try {
      const { data } = await nohead(projectId).records.get(record.id, {
        rich_text: "markdown",
      })
      await Clipboard.copy(JSON.stringify(data, null, 2))
      await showHUD("Copied to Clipboard")
    } catch (error) {
      await toast.hide()
      await showFailure("Couldn’t copy JSON", error)
    }
  }

  async function setPublished(publish: boolean) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: publish ? "Publishing" : "Unpublishing",
    })
    try {
      const client = nohead(projectId)
      if (publish) await client.records.publish(record.id)
      else await client.records.unpublish(record.id)
      toast.style = Toast.Style.Success
      toast.title = publish ? "Published" : "Unpublished"
      toast.message = title
      props.onChange()
    } catch (error) {
      await toast.hide()
      await showFailure(
        publish ? "Couldn’t publish" : "Couldn’t unpublish",
        error
      )
    }
  }

  function remove() {
    const records = nohead(projectId).records
    return deleteWithRestore({
      name: title,
      message: "Nohead keeps it for 30 days, when it can be restored.",
      // No revision check: a search hit's revision can trail the record's,
      // and the person has just confirmed the delete.
      remove: () => records.delete(record.id),
      onDeleted: props.onDeleted ?? props.onChange,
      restore: () => records.restore(record.id),
      onRestored: props.onChange,
    })
  }

  // Nohead's editor first (↵ in Show Record, ⌘↵ in the list), then a
  // form here for quick changes.
  const edit = (
    <>
      <Action.OpenInBrowser
        title="Open in Nohead"
        icon={canChange ? Icon.Pencil : Icon.Globe}
        url={record.editor_url}
      />
      {canChange && collection && (
        <Action.Push
          title="Edit Record"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={
            <RecordForm
              project={project}
              collection={collection}
              collections={props.collections}
              record={record}
              onSaved={props.onChange}
            />
          }
        />
      )}
    </>
  )

  return (
    <ActionPanel title={title}>
      <ActionPanel.Section>
        {props.inPreview ? (
          edit
        ) : (
          <>
            <Action.Push
              title="Show Record"
              icon={Icon.Eye}
              target={
                <RecordPreview
                  project={project}
                  record={record}
                  collection={collection}
                  collections={props.collections}
                  onChange={props.onChange}
                />
              }
            />
            {edit}
            {props.onToggleDetail && (
              <Action
                title={props.showingDetail ? "Hide Details" : "Show Details"}
                icon={Icon.Sidebar}
                shortcut={shortcut("d")}
                onAction={props.onToggleDetail}
              />
            )}
          </>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy ID"
          content={record.id}
          shortcut={shortcut(".")}
        />
        <Action
          title="Copy JSON"
          icon={Icon.CopyClipboard}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onAction={() => void copyJson()}
        />
        <Action.CopyToClipboard
          title="Copy Link"
          content={record.editor_url}
          shortcut={shortcut(".", "shift")}
        />
      </ActionPanel.Section>
      <ActionPanel.Section>
        {canPublish && (
          <Action
            title={published ? "Unpublish" : "Publish"}
            icon={published ? Icon.EyeDisabled : Icon.Eye}
            shortcut={shortcut("p", "opt")}
            onAction={() => void setPublished(!published)}
          />
        )}
        {canPublish && (
          <Action.Push
            title="Schedule"
            icon={Icon.Calendar}
            shortcut={shortcut("s", "opt")}
            target={
              <ScheduleForm
                projectId={projectId}
                record={record}
                title={title}
                onChange={props.onChange}
              />
            }
          />
        )}
        {canChange && (
          <Action
            title="Delete Record"
            icon={Icon.Trash}
            style={Action.Style.Destructive}
            shortcut={Keyboard.Shortcut.Common.Remove}
            onAction={() => void remove()}
          />
        )}
      </ActionPanel.Section>
      {collection && (
        <CollectionActions
          project={project}
          collection={collection}
          collections={props.collections}
          onCreated={props.onChange}
        />
      )}
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={props.onChange}
        />
        <SignOutAction />
      </ActionPanel.Section>
    </ActionPanel>
  )
}

/** A collection's own actions: a new record, and quicklinks to it. */
export function CollectionActions(props: {
  project: Project
  collection: Collection
  collections: Collection[]
  /** After a record is created here. */
  onCreated?: () => void
  /** Whether to offer opening it in Nohead, when nothing else does. */
  withOpen?: boolean
}) {
  const { collection, project, withOpen = true } = props
  const projectId = project.id
  const context: QuicklinkContext = { projectId, collectionId: collection.id }
  const newRecord = newRecordUrl(web(), projectId, collection.id)
  const canCreate = may("records:write", project)
  return (
    <ActionPanel.Section title={collection.name}>
      {canCreate && (
        <>
          <Action.Push
            title="Create Record"
            icon={Icon.Plus}
            shortcut={Keyboard.Shortcut.Common.New}
            target={
              <RecordForm
                project={project}
                collection={collection}
                collections={props.collections}
                onSaved={props.onCreated ?? (() => {})}
              />
            }
          />
          <Action.OpenInBrowser
            title="Create Record in Nohead"
            icon={Icon.Plus}
            shortcut={shortcut("n", "shift")}
            url={newRecord}
          />
        </>
      )}
      <Action.CreateQuicklink
        title={`Create Quicklink to ${collection.name}`}
        icon={Icon.Link}
        quicklink={{
          name: collection.name,
          link: createDeeplink({ command: "records", context }),
        }}
      />
      {canCreate && (
        <Action.CreateQuicklink
          title="Create Quicklink to New Record"
          icon={Icon.Link}
          quicklink={{
            name: `New Record in ${collection.name}`,
            link: newRecord,
          }}
        />
      )}
      {withOpen && (
        <Action.OpenInBrowser
          title="Open Collection in Nohead"
          url={collectionUrl(web(), projectId, collection.id)}
        />
      )}
    </ActionPanel.Section>
  )
}
