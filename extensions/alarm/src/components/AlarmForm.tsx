import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useEffect, useRef } from "react";
import { useForm, FormValidation } from "@raycast/utils";
import { parseAlarmInput } from "../core/parser";
import {
  createAlarmFromParsed,
  updateAlarmFromForm,
} from "../core/state-machine";
import { resolveAlarmTime } from "../core/form";
import { formatPreview, formatTime24 } from "../core/formatters";
import {
  type Alarm,
  type RecurrenceKind,
  type RecurrenceRule,
} from "../core/types";
import { SOUNDS } from "../core/sounds";
import { previewSound, stopSoundPreview } from "../backend/ring";
import { changeAlarm, mutate, preferences, report } from "../lib/preferences";
type Props = { alarm?: Alarm; query?: string; onSaved: () => void };
type Fields = {
  time: string;
  title: string;
  tags: string;
  repeat: string;
  days: string[];
  sound: string;
};
function ruleFromTime(time: string): RecurrenceRule {
  const parsed = parseAlarmInput(time);
  return parsed.ok ? parsed.value.recurrence : { kind: "none" };
}
export function AlarmForm({ alarm, query, onSaved }: Props) {
  const { pop } = useNavigation();
  const initialTime = alarm
    ? formatTime24(alarm) +
      (alarm.second ? ":" + String(alarm.second).padStart(2, "0") : "")
    : (query ?? "");
  const rule = alarm?.recurrence ?? ruleFromTime(initialTime);
  const manualRule = useRef(false);
  const { itemProps, values, handleSubmit, setValue } = useForm<Fields>({
    initialValues: {
      time: initialTime,
      title: alarm?.title ?? "",
      tags: alarm?.tags.join(" ") ?? "",
      repeat: rule.kind,
      days: rule.daysOfWeek?.map(String) ?? [],
      sound: alarm?.sound ?? "",
    },
    validation: {
      time: (value) => {
        const parsed = parseAlarmInput(value ?? "");
        return parsed.ok ? undefined : parsed.message;
      },
      repeat: FormValidation.Required,
      days: (value): string | undefined =>
        values.repeat === "weekly" && !value?.length
          ? "Pick at least one day"
          : undefined,
    },
    onSubmit: save,
  });
  const { time, repeat, days, sound } = values;
  const previousSound = useRef(sound);
  const settings = preferences();
  useEffect(() => stopSoundPreview, []);
  function resolve({ time, repeat, days }: Fields, now = new Date()) {
    const parsed = parseAlarmInput(time, now);
    if (!parsed.ok || (repeat === "weekly" && !days?.length)) return;
    const recurrence: RecurrenceRule =
      repeat === "weekly"
        ? { kind: repeat, daysOfWeek: days.map(Number) }
        : { kind: repeat as RecurrenceKind };
    const unchanged =
      alarm &&
      time === initialTime &&
      repeat === alarm.recurrence.kind &&
      (repeat !== "weekly" ||
        [...days].sort().join() ===
          [...(alarm.recurrence.daysOfWeek ?? [])].sort().join());
    const triggerAt =
      unchanged && alarm.nextTriggerAt && Date.parse(alarm.nextTriggerAt) > +now
        ? new Date(alarm.nextTriggerAt)
        : resolveAlarmTime(parsed.value, recurrence, now);
    return { ...parsed.value, triggerAt, recurrence };
  }
  const preview = resolve(values);
  async function save(values: Fields) {
    try {
      const p = resolve(values);
      if (!p) return false;
      const metadata = {
        sound: values.sound || undefined,
        title: values.title.trim() || p.title,
        tags: values.tags.trim()
          ? values.tags
              .split(/[\s,]+/)
              .map((t) => t.replace(/^#/, ""))
              .filter(Boolean)
          : p.tags,
      };
      if (alarm)
        await changeAlarm(alarm, (old) =>
          updateAlarmFromForm(old, {
            ...metadata,
            hour: p.hour,
            minute: p.minute,
            second: p.second,
            recurrence: p.recurrence,
            triggerAt: p.triggerAt,
            hasExplicitDate: p.hasExplicitDate,
            isRelative: p.isRelative,
          }),
        );
      else
        await mutate((rows) => [
          ...rows,
          { ...createAlarmFromParsed(p), ...metadata },
        ]);
      onSaved();
      pop();
    } catch (e) {
      await report(e, "Could Not Save Alarm");
      return false;
    }
  }
  return (
    <Form
      navigationTitle={alarm ? "Edit Alarm" : "New Alarm"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={alarm ? Icon.Check : Icon.Alarm}
            title={alarm ? "Save Alarm" : "Create Alarm"}
            onSubmit={handleSubmit}
          />
          <Action
            title="Preview Sound"
            icon={Icon.SpeakerOn}
            shortcut={{
              macOS: { modifiers: ["cmd", "shift"], key: "p" },
              Windows: { modifiers: ["ctrl", "shift"], key: "p" },
            }}
            onAction={() =>
              previewSound(sound || settings.defaultSound, settings.soundVolume)
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        {...itemProps.time}
        title="Time"
        placeholder="7:30am, 30m, 明早7点"
        onChange={(value) => {
          itemProps.time.onChange?.(value);
          if (manualRule.current || value === time) return;
          const next = ruleFromTime(value);
          const rule = next.kind === "none" && alarm ? alarm.recurrence : next;
          setValue("repeat", rule.kind);
          setValue("days", rule.daysOfWeek?.map(String) ?? []);
        }}
      />
      {preview && (
        <Form.Description
          title="Next"
          text={formatPreview(preview.triggerAt)}
        />
      )}
      <Form.TextField
        {...itemProps.title}
        title="Name"
        placeholder={preview?.title || "Optional"}
      />
      <Form.TextField
        {...itemProps.tags}
        title="Tags"
        placeholder="#work #Lab"
      />
      <Form.Dropdown
        {...itemProps.repeat}
        title="Repeat"
        onChange={(value) => {
          if (value !== repeat) manualRule.current = true;
          itemProps.repeat.onChange?.(value);
        }}
      >
        {Object.entries({
          none: "None",
          daily: "Daily",
          weekdays: "Weekdays",
          weekends: "Weekends",
          weekly: "Custom",
        }).map(([value, title]) => (
          <Form.Dropdown.Item key={value} title={title} value={value} />
        ))}
      </Form.Dropdown>
      {repeat === "weekly" && (
        <Form.TagPicker
          {...itemProps.days}
          title="Days"
          onChange={(value) => {
            if (value.join() !== days.join()) manualRule.current = true;
            itemProps.days.onChange?.(value);
          }}
        >
          {[
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
            "Sunday",
          ].map((title, i) => (
            <Form.TagPicker.Item
              key={title}
              title={title}
              value={String((i + 1) % 7)}
            />
          ))}
        </Form.TagPicker>
      )}
      <Form.Dropdown
        {...itemProps.sound}
        title="Sound"
        onChange={(v) => {
          if (previousSound.current === v) return;
          previousSound.current = v;
          itemProps.sound.onChange?.(v);
          previewSound(v || settings.defaultSound, settings.soundVolume);
        }}
      >
        <Form.Dropdown.Item
          title={"Default · " + settings.defaultSound}
          value=""
        />
        {alarm?.sound && !SOUNDS.includes(alarm.sound) && (
          <Form.Dropdown.Item title={alarm.sound} value={alarm.sound} />
        )}
        {SOUNDS.map((v) => (
          <Form.Dropdown.Item key={v} title={v} value={v} />
        ))}
      </Form.Dropdown>
    </Form>
  );
}
