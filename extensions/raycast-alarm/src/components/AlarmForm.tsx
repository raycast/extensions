import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { parseAlarmInput } from "../core/parser";
import {
  createAlarmFromParsed,
  updateAlarmFromForm,
} from "../core/state-machine";
import { computeNextOccurrence } from "../core/recurrence";
import { formatPreview, formatTime24 } from "../core/formatters";
import {
  type Alarm,
  type RecurrenceKind,
  type RecurrenceRule,
} from "../core/types";
import { SOUNDS } from "../core/sounds";
import { previewSound, stopSoundPreview } from "../backend/scheduler";
import { changeAlarm, mutate, preferences, report } from "../lib/preferences";
type Props = { alarm?: Alarm; query?: string; onSaved: () => void };
export function AlarmForm({ alarm, query, onSaved }: Props) {
  const { pop } = useNavigation();
  const [time, setTime] = useState(
    alarm
      ? formatTime24(alarm) +
          (alarm.second ? ":" + String(alarm.second).padStart(2, "0") : "")
      : (query ?? ""),
  );
  const [kind, setKind] = useState<RecurrenceKind | undefined>(
    alarm?.recurrence.kind,
  );
  const [days, setDays] = useState(alarm?.recurrence.daysOfWeek?.map(String));
  const [sound, setSound] = useState(alarm?.sound ?? "");
  const previousSound = useRef(sound);
  const [touched, setTouched] = useState(false);
  const parsed = parseAlarmInput(time);
  const rule = parsed.ok
    ? parsed.value.recurrence
    : { kind: "none" as const, daysOfWeek: [] };
  const repeat = kind ?? rule.kind;
  const selected = days ?? rule.daysOfWeek?.map(String) ?? [];
  const missingDays = repeat === "weekly" && !selected.length;
  const settings = preferences();
  useEffect(() => stopSoundPreview, []);
  function resolve() {
    const result = parseAlarmInput(time);
    if (!result.ok) throw Error(result.message);
    const p = result.value;
    const recurrence: RecurrenceRule =
      repeat === "weekly"
        ? { kind: repeat, daysOfWeek: selected.map(Number) }
        : { kind: repeat };
    const unchanged =
      alarm &&
      time ===
        formatTime24(alarm) +
          (alarm.second ? ":" + String(alarm.second).padStart(2, "0") : "") &&
      recurrence.kind === alarm.recurrence.kind &&
      [...selected].sort().join() ===
        [...(alarm.recurrence.daysOfWeek ?? [])].sort().join();
    if (
      unchanged &&
      alarm.nextTriggerAt &&
      Date.parse(alarm.nextTriggerAt) > Date.now()
    )
      p.triggerAt = new Date(alarm.nextTriggerAt);
    else if (repeat !== "none")
      p.triggerAt = computeNextOccurrence(
        p.hour,
        p.minute,
        p.second,
        recurrence,
        new Date(+p.triggerAt - 1),
      );
    return { ...p, recurrence };
  }
  const info =
    parsed.ok && !missingDays ? formatPreview(resolve().triggerAt) : undefined;
  async function save(values: { title: string; tags: string }) {
    setTouched(true);
    if (!parsed.ok || missingDays) return;
    try {
      const p = resolve();
      const metadata = {
        sound: sound || undefined,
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
            explicitDate: p.explicitDate,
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
      await report(e);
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
            onSubmit={save}
          />
          <Action
            title="Preview Sound"
            icon={Icon.SpeakerOn}
            shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            onAction={() =>
              previewSound(sound || settings.defaultSound, settings.soundVolume)
            }
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="time"
        title="Time"
        placeholder="7:30am, 30m, 明早7点"
        value={time}
        onChange={(v) => {
          setTime(v);
          if (v !== time) setTouched(true);
        }}
        error={touched && !parsed.ok ? parsed.message : undefined}
      />
      {info && <Form.Description title="Next" text={info} />}
      <Form.TextField
        id="title"
        title="Name"
        defaultValue={alarm?.title}
        placeholder={parsed.ok ? parsed.value.title : "Optional"}
      />
      <Form.TextField
        id="tags"
        title="Tags"
        defaultValue={alarm?.tags.join(" ")}
        placeholder="#work #Lab"
      />
      <Form.Dropdown
        id="repeat"
        title="Repeat"
        value={repeat}
        onChange={(v) => setKind(v as RecurrenceKind)}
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
          id="days"
          title="Days"
          value={selected}
          error={missingDays ? "Pick at least one day" : undefined}
          onChange={setDays}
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
        id="sound"
        title="Sound"
        value={sound}
        onChange={(v) => {
          if (previousSound.current === v) return;
          previousSound.current = v;
          setSound(v);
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
