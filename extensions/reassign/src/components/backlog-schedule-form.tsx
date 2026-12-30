import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { isIsoDate, isoToDate, todayISO } from "../lib/format";
import type { BacklogItem } from "../lib/schedule-model";

interface ScheduleFormValues {
  date: Date | null;
  start: string;
}

/**
 * Place a parked item into the day with the `schedule` backlog op. It needs a
 * date and a start; the server derives the end from the item's duration. The
 * default date is the item's planned date, else the account's "today"
 * (`todayIso`, derived from the server's `now`), so a bare idea opens on the
 * same day the surrounding Inbox labels refer to — not the device's clock.
 */
export function BacklogScheduleForm(props: {
  item: BacklogItem;
  todayIso: string;
  onSubmit: (start: string) => Promise<boolean>;
}) {
  const { item, todayIso, onSubmit } = props;
  const { pop } = useNavigation();
  const defaultDate = isIsoDate(item.plannedDate) ? item.plannedDate : todayIso;

  async function submit(values: ScheduleFormValues) {
    const date = values.date ? todayISO(values.date) : defaultDate;
    const start = values.start.trim();
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(start)) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Add a start time",
        message: "Write the time as HH:MM, for example 09:30.",
      });
      return;
    }
    // The `schedule` op takes one local datetime; the server keeps the item's duration.
    if (await onSubmit(`${date}T${start.padStart(5, "0")}`)) pop();
  }

  return (
    <Form
      navigationTitle={`Schedule “${item.name || "activity"}”`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Schedule Activity" icon={Icon.Calendar} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Activity" text={item.name || "(untitled)"} />
      <Form.DatePicker id="date" title="Date" type={Form.DatePicker.Type.Date} defaultValue={isoToDate(defaultDate)} />
      <Form.TextField id="start" title="Start" placeholder="HH:MM" />
    </Form>
  );
}
