import {
  ValidationError,
  type NoheadRecord,
  type RecordSchedule,
} from "@nohead/sdk"
import {
  Action,
  ActionPanel,
  Form,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api"
import { usePromise } from "@raycast/utils"
import { useRef, useState } from "react"
import { showFailure } from "../lib/data"
import { nohead, scheduleOf } from "../lib/nohead"
import { initialTimes, scheduleFailure } from "../lib/schedule"

interface Props {
  projectId: string
  record: NoheadRecord
  title: string
  onChange: () => void
}

/**
 * When a record publishes or unpublishes on its own, as Nohead's Schedule
 * dialog sets it. It reads the schedule first, as a list doesn't hold it,
 * and the record, as a list's can be out of date.
 */
export function ScheduleForm(props: Props) {
  // The record too: whether it's live now decides what can be scheduled.
  const { data, isLoading, error } = usePromise(
    (projectId: string, id: string) =>
      Promise.all([
        nohead(projectId).records.get(id),
        scheduleOf(projectId, id),
      ]),
    [props.projectId, props.record.id]
  )
  if (error)
    return (
      <Form>
        <Form.Description
          title="Couldn’t load the schedule"
          text={error.message}
        />
      </Form>
    )
  if (isLoading || data === undefined) return <Form isLoading />
  return <ScheduleFields {...props} record={data[0]} schedule={data[1]} />
}

function ScheduleFields(props: Props & { schedule: RecordSchedule | null }) {
  const { pop } = useNavigation()
  const { schedule, record } = props
  const published = Boolean(record.published_at)
  const scheduled = Boolean(schedule?.publish_at || schedule?.unpublish_at)
  const [times, setTimes] = useState(() => initialTimes(schedule, published))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const busy = useRef(false)
  const records = nohead(props.projectId).records

  async function change(
    run: () => Promise<unknown>,
    doing: string,
    done: string,
    failed: string
  ) {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    const toast = await showToast({ style: Toast.Style.Animated, title: doing })
    try {
      await run()
      toast.style = Toast.Style.Success
      toast.title = done
      toast.message = props.title
      props.onChange()
      pop()
    } catch (error) {
      await toast.hide()
      if (error instanceof ValidationError) setErrors(error.fieldErrors)
      await showFailure(failed, error)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  const save = () =>
    // No times: nothing to schedule, so the schedule is cancelled.
    !times.publishAt && !times.unpublishAt
      ? scheduled
        ? cancel()
        : pop()
      : change(
          () =>
            records.schedule(record.id, {
              // A live record has no publish to schedule.
              ...(published ? {} : { publish_at: times.publishAt }),
              unpublish_at: times.unpublishAt,
            }),
          "Saving schedule",
          "Schedule saved",
          "Couldn’t save the schedule"
        )
  const cancel = () =>
    change(
      () => records.unschedule(record.id),
      "Cancelling schedule",
      "Schedule cancelled",
      "Couldn’t cancel the schedule"
    )

  function set(key: "publishAt" | "unpublishAt", errorKey: string) {
    return (value: Date | null) => {
      setTimes((current) => ({ ...current, [key]: value }))
      if (errors[errorKey])
        setErrors((current) => {
          const rest = { ...current }
          delete rest[errorKey]
          return rest
        })
    }
  }

  return (
    <Form
      navigationTitle={`Schedule ${props.title}`}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Schedule"
            icon={Icon.Check}
            onSubmit={() => void save()}
          />
          {scheduled && (
            <Action
              title="Cancel Schedule"
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              onAction={() => void cancel()}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description
        text={`${
          published
            ? "Unpublish this record at a set time."
            : "Publish this record at a set time, and optionally unpublish it later."
        } Times are in your time zone; the change happens within a minute.`}
      />
      {schedule?.last_error && (
        <Form.Description
          title="Couldn’t make the scheduled change"
          text={`${scheduleFailure(schedule.last_error)} Fix the record, then schedule the change again.`}
        />
      )}
      {!published && (
        <Form.DatePicker
          id="publish_at"
          title="Publish at"
          type={Form.DatePicker.Type.DateTime}
          value={times.publishAt}
          error={errors.publish_at}
          onChange={set("publishAt", "publish_at")}
        />
      )}
      <Form.DatePicker
        id="unpublish_at"
        title="Unpublish at"
        type={Form.DatePicker.Type.DateTime}
        value={times.unpublishAt}
        error={errors.unpublish_at}
        info={
          published
            ? "Clear it to keep it published."
            : "Leave empty to keep it published."
        }
        onChange={set("unpublishAt", "unpublish_at")}
      />
    </Form>
  )
}
