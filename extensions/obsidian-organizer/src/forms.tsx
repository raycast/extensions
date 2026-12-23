import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useRef, useState } from "react";
import {
  asDate,
  localDate,
  periods,
  priorities,
  validDate,
  states,
  type Changes,
  type Filters,
  type Task,
} from "./core/index.ts";

// Some native ISO-8601 parsers reject fractional seconds. Keep the Date
// contract for Raycast and serialize calendar values at whole seconds.
class CalendarDate extends Date {
  override toISOString() {
    return super.toISOString().replace(/\.000Z$/, "Z");
  }
}
function calendar(
  id: string,
  title: string,
  value?: string,
  error?: string,
  onChange?: (date: Date | null) => void,
) {
  const date = asDate(value);
  const initial = date ? new CalendarDate(date.getTime()) : null;
  return (
    <Form.DatePicker
      key={id}
      id={id}
      title={title}
      {...(onChange ? { value: initial, onChange } : { defaultValue: initial })}
      type={Form.DatePicker.Type.Date}
      error={error}
      storeValue={false}
    />
  );
}
type Values = {
  status: Filters["status"];
  period: Filters["period"];
  from?: Date;
  to?: Date;
};
export function FilterForm({
  initial,
  apply,
}: {
  initial: Filters;
  apply: (f: Filters) => void;
}) {
  const { pop } = useNavigation();
  const [period, setPeriod] = useState(initial.period);
  const [status, setStatus] = useState(initial.status);
  const [fromDate, setFrom] = useState(initial.from);
  const [toDate, setTo] = useState(initial.to);
  const [error, setError] = useState<string>();
  function changeDate(set: (date?: string) => void) {
    return (date: Date | null) => {
      set(date && Number.isFinite(+date) ? localDate(date) : undefined);
      setError(undefined);
    };
  }
  function submit(values: Values) {
    const from =
      values.from && Number.isFinite(+values.from)
        ? localDate(values.from)
        : undefined;
    const to =
      values.to && Number.isFinite(+values.to)
        ? localDate(values.to)
        : undefined;
    if (period === "Custom Range" && (!from || !to || from > to)) {
      setError("Select both dates, with From on or before To.");
      return;
    }
    apply({ period, status: values.status, from, to });
    pop();
  }
  return (
    <Form
      navigationTitle="Filters"
      enableDrafts={false}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Filters" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="status"
        title="Status"
        value={status}
        onChange={(v) => setStatus(v as Filters["status"])}
        storeValue={false}
      >
        {states.map((s) => (
          <Form.Dropdown.Item key={s} value={s} title={s} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown
        id="period"
        title="Period"
        value={period}
        onChange={(v) => setPeriod(v as Filters["period"])}
        storeValue={false}
      >
        {periods.map((s) => (
          <Form.Dropdown.Item key={s} value={s} title={s} />
        ))}
      </Form.Dropdown>
      {period === "Custom Range" &&
        calendar("from", "From", fromDate, undefined, changeDate(setFrom))}
      {period === "Custom Range" &&
        calendar("to", "To", toDate, error, changeDate(setTo))}
      <Form.Description text="Open tasks use due, scheduled or start dates. Closed and canceled tasks use their respective end dates. Note date is a fallback, never a deadline." />
    </Form>
  );
}

type CalendarKey = "due" | "scheduled" | "start";
type Fields = Partial<Record<CalendarKey, Date | null>> & {
  description: string;
  priority: string;
};
export function EditForm({
  task,
  save,
  openNote,
}: {
  task: Task;
  save: (changes: Changes) => Promise<boolean>;
  openNote: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [priority, setPriority] = useState(String(task.priority));
  // A picker change and Submit can arrive before the next React render.
  const changes = useRef<Pick<Changes, CalendarKey>>({});
  const [dates, setDates] = useState(changes.current);
  function dateField(key: CalendarKey, title: string) {
    const value =
      dates[key] === undefined ? task.dates[key] : (dates[key] ?? undefined);
    const invalid = value !== undefined && !validDate(value);
    return calendar(
      key,
      title,
      invalid ? task.dates[key] : value,
      invalid ? "Choose a valid date." : undefined,
      (date) => {
        changes.current = {
          ...changes.current,
          [key]: date === null ? null : calendarDay(date),
        };
        setDates(changes.current);
      },
    );
  }
  function calendarDay(date: Date) {
    return date instanceof Date && Number.isFinite(+date)
      ? localDate(date)
      : "";
  }
  async function submit(values: Fields) {
    if (submitting.current) return;
    if (!values.description?.trim()) {
      setError("Enter a description.");
      return;
    }
    if (/[\r\n]/.test(values.description)) {
      setError("Remove line breaks. Long text wraps automatically.");
      return;
    }
    const edit: Changes = {
      description: values.description,
      priority: Number(values.priority || priority),
      ...changes.current,
    };
    for (const key of ["due", "scheduled", "start"] as const) {
      // A null submission alone is not evidence of an explicit clear.
      const submitted = values[key];
      if (edit[key] === undefined && submitted != null)
        edit[key] = calendarDay(submitted);
      const day = edit[key];
      if (day != null && !validDate(day)) {
        changes.current = { ...changes.current, [key]: "" };
        setDates(changes.current);
        return;
      }
    }
    submitting.current = true;
    setSaving(true);
    try {
      if (await save(edit)) pop();
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }
  return (
    <Form
      navigationTitle="Edit Task"
      enableDrafts={false}
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Task" onSubmit={submit} />
          <Action
            title="Open in Obsidian"
            icon={Icon.Document}
            shortcut={{ modifiers: ["shift"], key: "return" }}
            onAction={openNote}
          />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Enter a task description, including Markdown links or tags."
        defaultValue={task.description}
        storeValue={false}
        error={error}
        onChange={error ? () => setError(undefined) : undefined}
      />
      <Form.Dropdown
        id="priority"
        title="Priority"
        storeValue={false}
        value={priority}
        onChange={setPriority}
      >
        {priorities.map((p, i) => (
          <Form.Dropdown.Item key={p} value={String(i)} title={p} />
        ))}
      </Form.Dropdown>
      {dateField("due", "Due")}
      {dateField("scheduled", "Scheduled")}
      {dateField("start", "Start")}
    </Form>
  );
}
