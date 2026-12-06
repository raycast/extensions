import {
  PreconditionFailedError,
  ValidationError,
  type Asset,
  type Collection,
  type Field,
  type NoheadRecord,
} from "@nohead/sdk"
import {
  Action,
  ActionPanel,
  Form,
  Icon,
  open,
  showToast,
  Toast,
  useNavigation,
  type Image,
} from "@raycast/api"
import { useCachedPromise, usePromise } from "@raycast/utils"
import { useRef, useState } from "react"
import { accepts } from "../lib/assets"
import { may } from "../lib/auth"
import { showFailure } from "../lib/data"
import { coverField, liveFields, recordTitle } from "../lib/fields"
import {
  editable,
  placeholder,
  toFormValue,
  writtenData,
  type FormValue,
} from "../lib/form-values"
import { nohead, type Project } from "../lib/nohead"
import { picturesOf } from "../lib/preview"
import { assetIcon } from "./assets"

/** How many records or assets a relation or asset field offers to pick. */
const CHOICES = 100

interface FormProps {
  project: Project
  collection: Collection
  collections: Collection[]
  /** The record to edit; a new one without. */
  record?: NoheadRecord
  onSaved: () => void
}

/**
 * A record's fields as a form, to create one or edit one. An edit reads the
 * record again: a list holds rich text as plain text, and the save is
 * checked against the revision it opened.
 */
export function RecordForm(props: FormProps) {
  const { project, record } = props
  const { data, isLoading, error } = usePromise(
    async (projectId: string, id?: string) =>
      id ? nohead(projectId).records.get(id, { rich_text: "markdown" }) : null,
    [project.id, record?.id]
  )
  if (error)
    return (
      <Form
        actions={
          <ActionPanel>
            <Action.OpenInBrowser
              title="Open in Nohead"
              url={record!.editor_url}
            />
          </ActionPanel>
        }
      >
        <Form.Description
          title="Couldn’t load the record"
          text={error.message}
        />
      </Form>
    )
  if (isLoading || data === undefined) return <Form isLoading />
  return <RecordFields {...props} record={data ?? undefined} />
}

function RecordFields(props: FormProps) {
  const { pop } = useNavigation()
  const { project, collection, record } = props
  // A field the form can't edit is left out, and so never rewritten.
  const shown = liveFields(collection.fields)
  const fields = shown.filter((f) => editable(f, record?.data[f.key]))
  // The record as last saved, and each field's value as it had it, to
  // write only what changed: after a save whose publish failed, a retry
  // starts from what was saved.
  const [base, setBase] = useState(() => ({
    record,
    original: record
      ? Object.fromEntries(
          fields.map((f) => [f.key, toFormValue(f, record.data[f.key])])
        )
      : undefined,
  }))
  const [values, setValues] = useState<Record<string, FormValue>>(
    () =>
      base.original ??
      Object.fromEntries(fields.map((f) => [f.key, toFormValue(f, null)]))
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const choices = useChoices(props, values)
  const canPublish = may("records:publish", project)

  async function save(publish: boolean) {
    if (busy.current) return
    const current = base.record
    const written = writtenData(fields, values, base.original)
    if (written.errors) return setErrors(written.errors)
    const changed = Object.keys(written.data).length > 0
    if (current && !changed && !publish) return pop()
    busy.current = true
    setSaving(true)
    const verb = record ? "Saved" : "Created"
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: record ? "Saving" : "Creating",
    })
    const records = nohead(project.id).records
    let saved: NoheadRecord | undefined
    let step: "save" | "publish" = "save"
    try {
      if (!current)
        saved = await records.create(collection.id, {
          data: written.data,
          publish,
        })
      else {
        saved = current
        if (changed) {
          saved = await records.update(
            current.id,
            { data: written.data },
            { ifMatch: current.revision }
          )
          setBase({ record: saved, original: values })
        }
        if (publish) {
          step = "publish"
          saved = await records.publish(current.id, {
            ifMatch: saved.revision,
          })
        }
      }
      const done = saved
      toast.style = Toast.Style.Success
      toast.title = publish ? `${verb} and published` : verb
      toast.message = recordTitle(collection.fields, done)
      toast.primaryAction = {
        title: "Open in Nohead",
        onAction: () => void open(done.editor_url),
      }
      props.onSaved()
      pop()
    } catch (error) {
      await toast.hide()
      if (error instanceof ValidationError) setErrors(error.fieldErrors)
      // An edit saved before publishing failed stays saved.
      const savedFirst = step === "publish" && saved !== current
      if (savedFirst) props.onSaved()
      if (step === "publish")
        await showFailure(
          savedFirst ? "Saved, but couldn’t publish" : "Couldn’t publish",
          error
        )
      else if (error instanceof PreconditionFailedError)
        await showToast({
          style: Toast.Style.Failure,
          title: "Changed since you opened it",
          message:
            "Close the form and edit the record again to start from the latest.",
        })
      else
        await showFailure(current ? "Couldn’t save" : "Couldn’t create", error)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const title = record
    ? `Edit ${recordTitle(collection.fields, record)}`
    : `New Record in ${collection.name}`
  return (
    <Form
      navigationTitle={title}
      isLoading={saving || choices.isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={record ? "Save" : "Create Record"}
            icon={Icon.Check}
            onSubmit={() => void save(false)}
          />
          {canPublish && (
            <Action.SubmitForm
              title={record ? "Save and Publish" : "Create and Publish"}
              icon={Icon.Upload}
              onSubmit={() => void save(true)}
            />
          )}
        </ActionPanel>
      }
    >
      {shown.map((field) =>
        fields.includes(field) ? (
          <FieldItem
            key={field.id}
            field={field}
            value={values[field.key] ?? null}
            error={errors[field.key]}
            choices={choices.data?.[field.key] ?? []}
            onChange={(value) => {
              setValues((current) => ({ ...current, [field.key]: value }))
              if (errors[field.key])
                setErrors((current) => {
                  const rest = { ...current }
                  delete rest[field.key]
                  return rest
                })
            }}
          />
        ) : (
          <Form.Description
            key={field.id}
            title={field.name}
            text="A value has a line break, which a list here can’t hold: edit it in Nohead."
          />
        )
      )}
    </Form>
  )
}

interface Choice {
  value: string
  title: string
  icon?: Image.ImageLike
}

/** The fields picked from records or assets. */
const pickable = (fields: Field[]) =>
  liveFields(fields).filter((f) => f.type === "relation" || f.type === "asset")

/**
 * What relation and asset fields offer: the newest records of the
 * collection a relation points at, and the newest assets an asset field
 * takes, and before them what the field already holds that isn't among
 * those.
 */
function useChoices(props: FormProps, values: Record<string, FormValue>) {
  const { project, collection, collections } = props
  // What each field opened with; picks made in the form come from the choices.
  const [held] = useState(() =>
    Object.fromEntries(
      pickable(collection.fields).map((f) => [
        f.key,
        [values[f.key] ?? []].flat().map(String),
      ])
    )
  )
  return useCachedPromise(
    async (
      projectId: string,
      collectionId: string,
      held: Record<string, string[]>
    ) => {
      const client = nohead(projectId)
      const fields = pickable(
        collections.find((c) => c.id === collectionId)?.fields ?? []
      )
      const targetOf = (field: Field) =>
        field.type === "relation"
          ? collections.find(
              (c) => c.id === field.configuration.target_collection_id
            )
          : undefined
      const targets = [
        ...new Set(
          fields.map((f) => targetOf(f)).filter((c) => c !== undefined)
        ),
      ]
      // Each record with its cover, as the lists show it.
      const expandOf = (target: Collection) =>
        [coverField(target.fields)?.key ?? []].flat()
      // Each list once, however many fields offer it.
      const [assets, newest] = await Promise.all([
        fields.some((f) => f.type === "asset")
          ? client.assets.list({ limit: CHOICES }).then((page) => page.data)
          : [],
        Promise.all(
          targets.map((target) =>
            client.records
              .list(target.id, {
                limit: CHOICES,
                sort: "-updated_at",
                rich_text: "text",
                expand: expandOf(target),
              })
              .then((page) => [target.id, page.data] as const)
          )
        ).then((pages) => new Map(pages)),
      ])
      const entries = await Promise.all(
        fields.map(async (field) => {
          const ids = held[field.key] ?? []
          if (field.type === "asset") {
            const offered = assets.filter((a) =>
              accepts(field.configuration.accepted_types, a.content_type)
            )
            const extra = await Promise.all(
              ids
                .filter((id) => !offered.some((a) => a.id === id))
                .map((id) => client.assets.get(id).catch(() => null))
            )
            return [
              field.key,
              [...extra, ...offered]
                .filter((a): a is Asset => a !== null)
                .map((a) => ({
                  value: a.id,
                  title: a.alt || a.filename,
                  icon: assetIcon(a),
                })),
            ] as const
          }
          const target = targetOf(field)
          if (!target) return [field.key, []] as const
          const offered = newest.get(target.id) ?? []
          const cover = coverField(target.fields)
          const extra = await Promise.all(
            ids
              .filter((id) => !offered.some((r) => r.id === id))
              .map((id) =>
                client.records
                  .get(id, { expand: expandOf(target) })
                  .catch(() => null)
              )
          )
          return [
            field.key,
            [...extra, ...offered]
              .filter((r): r is NoheadRecord => r !== null)
              .map((r) => {
                const picture = cover && picturesOf(r, cover)[0]?.asset
                return {
                  value: r.id,
                  title: recordTitle(target.fields, r),
                  icon: picture ? assetIcon(picture) : undefined,
                }
              }),
          ] as const
        })
      )
      return Object.fromEntries(entries) as Record<string, Choice[]>
    },
    [project.id, collection.id, held],
    { execute: pickable(collection.fields).length > 0 }
  )
}

/** One field's form item, by its type. */
function FieldItem(props: {
  field: Field
  value: FormValue
  error?: string
  choices: Choice[]
  onChange: (value: FormValue) => void
}) {
  const { field, value, error, onChange } = props
  const common = {
    id: field.key,
    title: field.name,
    error,
    info: hint(field),
    placeholder: placeholder(field),
  }
  switch (field.type) {
    case "boolean":
      return (
        <Form.Checkbox
          id={field.key}
          label={field.name}
          info={common.info}
          error={error}
          value={value === true}
          onChange={onChange}
        />
      )
    case "date":
      if (!field.multiple)
        return (
          <Form.DatePicker
            id={field.key}
            title={field.name}
            error={error}
            info={common.info}
            type={
              field.configuration.include_time
                ? Form.DatePicker.Type.DateTime
                : Form.DatePicker.Type.Date
            }
            value={value instanceof Date ? value : null}
            onChange={onChange}
          />
        )
      break
    case "enum":
    case "relation":
    case "asset": {
      const offered: Choice[] =
        field.type === "enum"
          ? field.configuration.options.map((o) => ({ value: o, title: o }))
          : props.choices
      // What the field holds is always an item, by its ID until the
      // choices load or if it's gone: a value matching none would be
      // reset to the first item, and saved as cleared.
      const held = [value]
        .flat()
        .filter(
          (v): v is string =>
            typeof v === "string" &&
            v !== "" &&
            !offered.some((o) => o.value === v)
        )
      const options = [...held.map((v) => ({ value: v, title: v })), ...offered]
      if (field.multiple)
        return (
          <Form.TagPicker
            {...common}
            value={Array.isArray(value) ? value : []}
            onChange={onChange}
          >
            {options.map((o) => (
              <Form.TagPicker.Item key={o.value} {...o} />
            ))}
          </Form.TagPicker>
        )
      return (
        <Form.Dropdown
          {...common}
          value={typeof value === "string" ? value : ""}
          onChange={onChange}
        >
          <Form.Dropdown.Item value="" title="None" />
          {options.map((o) => (
            <Form.Dropdown.Item key={o.value} {...o} />
          ))}
        </Form.Dropdown>
      )
    }
    case "rich_text":
      return (
        <Form.TextArea
          {...common}
          enableMarkdown
          value={typeof value === "string" ? value : ""}
          onChange={onChange}
        />
      )
  }
  const text = typeof value === "string" ? value : ""
  const long =
    field.type === "long_text" ||
    field.type === "json" ||
    (field.multiple && field.type === "text")
  return long ? (
    <Form.TextArea {...common} value={text} onChange={onChange} />
  ) : (
    <Form.TextField {...common} value={text} onChange={onChange} />
  )
}

/** The field's description, and how to type rich text or JSON. */
function hint(field: Field): string | undefined {
  const how =
    field.type === "rich_text"
      ? "Formatted with Markdown."
      : field.type === "json"
        ? "JSON."
        : undefined
  const parts = [field.configuration.description, how].filter(Boolean)
  return parts.length ? parts.join(" ") : undefined
}
