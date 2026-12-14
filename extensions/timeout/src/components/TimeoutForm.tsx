import {
  Action,
  ActionPanel,
  closeMainWindow,
  Form,
  Icon,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useForm } from "@raycast/utils";
import { useRef } from "react";
import { formatDuration, parseDuration } from "../lib/duration";
import { createTimeout, DEFAULT_TIMEOUT, TimeoutDraft, WEEKDAYS } from "../lib/presets";
import { isValidClockTime, saveTimeout } from "../lib/scheduler";
import { Timeout } from "../lib/types";

interface FormValues {
  name: string;
  enabled: boolean;
  interval: string;
  breakDuration: string;
  message: string;
  allowSnooze: boolean;
  snoozeDuration: string;
  maxSnoozes: string;
  allowSkip: boolean;
  notifyBefore: boolean;
  activeDays: string[];
  activeFrom: string;
  activeUntil: string;
}

interface Props {
  /** The timeout to edit; omit to create a new one. */
  timeout?: Timeout;
  /** Initial values for a new timeout, e.g. from a preset. */
  draft?: TimeoutDraft;
  onSaved?: () => void;
  /** Set when the form is the root of a command: closes Raycast after saving instead of going back. */
  isRoot?: boolean;
}

function validateDuration(value: string | undefined, unit: "s" | "m", min: number, label: string) {
  const seconds = parseDuration(value, unit);
  if (seconds === undefined) return `Enter a duration like "20s", "5m" or "1h 30m"`;
  if (seconds < min) return `${label} must be at least ${formatDuration(min)}`;
}

export function TimeoutForm({ timeout, draft, onSaved, isRoot }: Props) {
  const { pop } = useNavigation();
  const initial = timeout ?? draft ?? DEFAULT_TIMEOUT;
  // Snooze fields are only validated while snoozing is allowed (they are hidden otherwise).
  const allowSnooze = useRef(initial.allowSnooze);

  const { handleSubmit, itemProps, values } = useForm<FormValues>({
    initialValues: {
      name: initial.name,
      enabled: initial.enabled,
      interval: formatDuration(initial.intervalSeconds),
      breakDuration: formatDuration(initial.breakSeconds),
      message: initial.message,
      allowSnooze: initial.allowSnooze,
      snoozeDuration: formatDuration(initial.snoozeSeconds),
      maxSnoozes: String(initial.maxSnoozes),
      allowSkip: initial.allowSkip,
      notifyBefore: initial.notifyBefore,
      activeDays: initial.activeDays.map(String),
      activeFrom: initial.activeFrom ?? "",
      activeUntil: initial.activeUntil ?? "",
    },
    validation: {
      name: (value) => (!value?.trim() ? "Give the timeout a name" : undefined),
      interval: (value) => validateDuration(value, "m", 60, "The interval"),
      breakDuration: (value) => validateDuration(value, "s", 5, "The break"),
      snoozeDuration: (value) => (allowSnooze.current ? validateDuration(value, "m", 30, "Snooze") : undefined),
      maxSnoozes: (value) =>
        allowSnooze.current && !/^\d+$/.test(value?.trim() ?? "") ? "Enter a number (0 = unlimited)" : undefined,
      activeFrom: (value) => (isValidClockTime(value) ? undefined : 'Use 24h time like "09:00"'),
      activeUntil: (value) => (isValidClockTime(value) ? undefined : 'Use 24h time like "18:00"'),
    },
    async onSubmit(form) {
      const fields: TimeoutDraft = {
        name: form.name.trim(),
        enabled: form.enabled,
        intervalSeconds: parseDuration(form.interval, "m") ?? DEFAULT_TIMEOUT.intervalSeconds,
        breakSeconds: parseDuration(form.breakDuration, "s") ?? DEFAULT_TIMEOUT.breakSeconds,
        message: form.message.trim(),
        allowSnooze: form.allowSnooze,
        snoozeSeconds: parseDuration(form.snoozeDuration, "m") ?? initial.snoozeSeconds,
        maxSnoozes: form.allowSnooze ? Number(form.maxSnoozes) : initial.maxSnoozes,
        allowSkip: form.allowSkip,
        notifyBefore: form.notifyBefore,
        activeDays: form.activeDays.map(Number),
        activeFrom: form.activeFrom.trim() || undefined,
        activeUntil: form.activeUntil.trim() || undefined,
      };

      const toSave: Timeout = timeout ? { ...timeout, ...fields } : createTimeout(fields);
      try {
        await saveTimeout(toSave);
        onSaved?.();
        const title = timeout ? "Timeout updated" : "Timeout created";
        if (isRoot) {
          await closeMainWindow({ clearRootSearch: true });
          await showHUD(title);
        } else {
          await showToast({ style: Toast.Style.Success, title });
          pop();
        }
      } catch (error) {
        await showToast({ style: Toast.Style.Failure, title: "Could not save timeout", message: String(error) });
      }
    },
  });

  allowSnooze.current = values.allowSnooze;

  return (
    <Form
      navigationTitle={isRoot ? undefined : timeout ? `Edit ${timeout.name}` : "New Timeout"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={timeout ? "Save Timeout" : "Create Timeout"}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField title="Name" placeholder="Eye Break" {...itemProps.name} />
      <Form.Checkbox label="Enabled" {...itemProps.enabled} />
      <Form.TextField
        title="Every"
        placeholder="20m"
        info='Working time between two breaks, e.g. "20m", "1h" or "1h 30m". Plain numbers are minutes.'
        {...itemProps.interval}
      />
      <Form.TextField
        title="Break Length"
        placeholder="20s"
        info='How long the break screen stays up, e.g. "20s" or "5m". Plain numbers are seconds.'
        {...itemProps.breakDuration}
      />
      <Form.TextArea title="Message" placeholder="Look at something far away." {...itemProps.message} />

      <Form.Separator />
      <Form.Checkbox title="Break Screen" label="Allow snoozing" {...itemProps.allowSnooze} />
      {values.allowSnooze && (
        <>
          <Form.TextField
            title="Snooze For"
            placeholder="5m"
            info="How long a snooze postpones the break. Plain numbers are minutes."
            {...itemProps.snoozeDuration}
          />
          <Form.TextField
            title="Max Snoozes in a Row"
            placeholder="2"
            info="After this many snoozes the snooze button disappears. 0 means unlimited."
            {...itemProps.maxSnoozes}
          />
        </>
      )}
      <Form.Checkbox label="Allow skipping the break" {...itemProps.allowSkip} />
      <Form.Checkbox label="Notify about a minute before the break" {...itemProps.notifyBefore} />

      <Form.Separator />
      <Form.Description text="Schedule (optional). Leave empty to run all day, every day." />
      <Form.TagPicker title="Active Days" placeholder="Every day" {...itemProps.activeDays}>
        {WEEKDAYS.map((day) => (
          <Form.TagPicker.Item key={day.value} value={String(day.value)} title={day.title} />
        ))}
      </Form.TagPicker>
      <Form.TextField title="Active From" placeholder="09:00" {...itemProps.activeFrom} />
      <Form.TextField title="Active Until" placeholder="18:00" {...itemProps.activeUntil} />
    </Form>
  );
}
