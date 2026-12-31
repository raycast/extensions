import { ValidationError, type NoheadRecord, type RecordSchedule } from "@nohead/sdk"
import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api"
import { useForm, usePromise } from "@raycast/utils"
import { showFailure } from "../lib/data"
import { nohead } from "../lib/nohead"
import { initialTimes, scheduleFailure } from "../lib/schedule"
import { useBusy } from "../lib/use-busy"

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
    (projectId: string, id: string) => {
      const { records } = nohead(projectId)
      return Promise.all([records.get(id), records.getSchedule(id)])
    },
    [props.projectId, props.record.id]
  )
  if (error)
    return (
      <Form>
        <Form.Description title="Couldn’t load the schedule" text={error.message} />
      </Form>
    )
  if (isLoading || data === undefined) return <Form isLoading />
  return <ScheduleFields {...props} record={data[0]} schedule={data[1]} />
}

type Times = ReturnType<typeof initialTimes>

function ScheduleFields(props: Props & { schedule: RecordSchedule }) {
  const { pop } = useNavigation()
  const { schedule, record } = props
  const published = Boolean(record.published_at)
  const scheduled = Boolean(schedule.publish_at || schedule.unpublish_at)
  const [saving, once] = useBusy()
  const records = nohead(props.projectId).records
  // The items are named as the API names the times, so its errors land on them.
  const { handleSubmit, itemProps, setValidationError } = useForm<Times>({
    initialValues: initialTimes(schedule, published),
    onSubmit: (times) =>
      // No times: nothing to schedule, so the schedule is canceled.
      !times.publish_at && !times.unpublish_at
        ? scheduled
          ? cancel()
          : pop()
        : change(
            () =>
              records.schedule(record.id, {
                // A live record has no publish to schedule.
                ...(published ? {} : { publish_at: times.publish_at }),
                unpublish_at: times.unpublish_at,
              }),
            "Saving schedule",
            "Schedule saved",
            "Couldn’t save the schedule"
          ),
  })

  function change(run: () => Promise<unknown>, doing: string, done: string, failed: string) {
    return once(async () => {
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
        if (error instanceof ValidationError)
          for (const id of ["publish_at", "unpublish_at"] as const) setValidationError(id, error.fieldErrors[id])
        await showFailure(failed, error)
      }
    })
  }

  function cancel() {
    return change(
      () => records.unschedule(record.id),
      "Canceling schedule",
      "Schedule canceled",
      "Couldn’t cancel the schedule"
    )
  }

  return (
    <Form
      navigationTitle={`Schedule ${props.title}`}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Schedule" icon={Icon.Check} onSubmit={handleSubmit} />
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
        <Form.DatePicker title="Publish at" type={Form.DatePicker.Type.DateTime} {...itemProps.publish_at} />
      )}
      <Form.DatePicker
        title="Unpublish at"
        type={Form.DatePicker.Type.DateTime}
        info={published ? "Clear it to keep it published." : "Leave empty to keep it published."}
        {...itemProps.unpublish_at}
      />
    </Form>
  )
}
