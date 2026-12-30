import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef, useState } from "react";
import { addTrackedTime } from "../lib/sunsama-client";
import { isAfterDay, todayString, toDayString } from "../lib/date";
import { runWithToast } from "../lib/errors";
import { parseDuration, replyText } from "../lib/time";
import { Task } from "../lib/types";

const TIME_HINT = "1h 30m · 90 · 1:15 · 45m";

interface Props {
  task: Task;
  /** Preselects the subtask the time goes to. */
  subtaskId?: string;
  onSaved: () => void;
}

interface FormValues {
  time: string;
  day: Date | null;
  subtask: string;
}

/** Log time already worked, without having run a timer. */
export function TrackTimeForm({ task, subtaskId, onSaved }: Props) {
  const { pop } = useNavigation();
  const [saving, setSaving] = useState(false);
  // A second submit would log the time twice.
  const inFlight = useRef(false);

  const { handleSubmit, itemProps } = useForm<FormValues>({
    async onSubmit(values) {
      if (inFlight.current) return;
      inFlight.current = true;

      // Validation already rejected anything unparseable.
      const minutes = parseDuration(values.time) as number;
      const day = toDayString(values.day as Date);

      setSaving(true);
      const ok = await runWithToast(
        {
          pending: "Adding time…",
          success: "Time added",
          failure: "Failed to add time",
        },
        () =>
          addTrackedTime(task.id, day, minutes, values.subtask || undefined),
        // Sunsama trims time past the present moment and says so here.
        replyText,
      );
      setSaving(false);
      inFlight.current = false;
      if (ok) {
        onSaved();
        pop();
      }
    },
    initialValues: { time: "", day: new Date(), subtask: subtaskId ?? "" },
    validation: {
      time: (value) => {
        const minutes = parseDuration(value ?? "");
        if (!minutes) return `Enter a time like ${TIME_HINT}`;
        if (minutes > 24 * 60) return "Enter 24 hours or less";
      },
      day: (value) => {
        if (!value) return "Pick a day";
        if (isAfterDay(toDayString(value), todayString()))
          return "Pick today or an earlier day";
      },
    },
  });

  return (
    <Form
      isLoading={saving}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Add Tracked Time"
            icon={Icon.Stopwatch}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={`Add time already worked on “${task.title}”.`} />
      <Form.TextField
        {...itemProps.time}
        title="Time Worked"
        placeholder={TIME_HINT}
        autoFocus
      />
      <Form.DatePicker
        {...itemProps.day}
        title="Day"
        type={Form.DatePicker.Type.Date}
        max={new Date()}
      />
      {task.subtasks.length > 0 && (
        <Form.Dropdown
          {...itemProps.subtask}
          title="Subtask"
          info="Once a subtask has tracked time, Sunsama only accepts time on subtasks."
        >
          <Form.Dropdown.Item value="" title="Whole Task" />
          {task.subtasks.map((s) => (
            <Form.Dropdown.Item key={s.id} value={s.id} title={s.title} />
          ))}
        </Form.Dropdown>
      )}
    </Form>
  );
}
