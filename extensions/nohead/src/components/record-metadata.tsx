import type { NoheadRecord } from "@nohead/sdk"
import { Color, Detail, Icon, open } from "@raycast/api"
import { dateTime } from "../lib/format"
import type { FieldLabel } from "../lib/preview"
import { assetIcon } from "./assets"

// The same component as List.Item.Detail.Metadata, so both panels use it.
const Metadata = Detail.Metadata

/**
 * A record's fields beside it, in the list's details and in Show Record,
 * then whether it's live, when it changes on its own, and what names it.
 */
export function RecordMetadata(props: {
  record: NoheadRecord
  labels: FieldLabel[]
  scheduled: string | null
  /** Its collection's name, in a search whose titles name none. */
  collection?: string
}) {
  const { record } = props
  const published = Boolean(record.published_at)
  return (
    <Metadata>
      {props.collection && (
        <Metadata.Label
          title="Collection"
          text={props.collection}
          icon={Icon.Folder}
        />
      )}
      {props.labels.map((label, index) =>
        label.tags ? (
          <Metadata.TagList key={index} title={label.title}>
            {label.tags.map((tag, i) => (
              <Metadata.TagList.Item
                key={i}
                text={tag.name}
                icon={tag.asset && assetIcon(tag.asset)}
                onAction={tag.link ? () => open(tag.link!) : undefined}
              />
            ))}
          </Metadata.TagList>
        ) : label.link ? (
          <Metadata.Link
            key={index}
            title={label.title}
            text={label.text}
            target={label.link}
          />
        ) : (
          <Metadata.Label key={index} title={label.title} text={label.text} />
        )
      )}
      <Metadata.TagList title="Status">
        <Metadata.TagList.Item
          text={published ? "Published" : "Unpublished"}
          color={published ? Color.Green : Color.SecondaryText}
        />
      </Metadata.TagList>
      {props.scheduled && (
        <Metadata.Label
          title="Schedule"
          text={props.scheduled}
          icon={Icon.Calendar}
        />
      )}
      <Metadata.Label title="Updated" text={dateTime(record.updated_at)} />
      <Metadata.Label title="ID" text={record.id} />
    </Metadata>
  )
}
