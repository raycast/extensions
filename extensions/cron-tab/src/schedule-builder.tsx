import { Action, ActionPanel, Color, Form, Icon, List, useNavigation } from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { buildExpression, previewSchedule, validateCronField } from "./schedule";

const fields = [
  {
    title: "Minute",
    icon: Icon.Stopwatch,
    hint: "0–59",
    examples: [["Every minute", "*"], ["Every 5 minutes", "*/5"], ["On the half hour", "30"]],
  },
  {
    title: "Hour",
    icon: Icon.Clock,
    hint: "0–23",
    examples: [["Every hour", "*"], ["At 09:00", "9"], ["09:00 through 17:00", "9-17"]],
  },
  {
    title: "Day of Month",
    icon: Icon.Calendar,
    hint: "1–31",
    examples: [["Any day of the month", "*"], ["First of the month", "1"], ["First and fifteenth", "1,15"]],
  },
  {
    title: "Month",
    icon: Icon.Calendar,
    hint: "1–12 or JAN–DEC",
    examples: [["Any month", "*"], ["January", "JAN"], ["January through March", "JAN-MAR"]],
  },
  {
    title: "Weekday",
    icon: Icon.Repeat,
    hint: "0–7 or SUN–SAT",
    examples: [["Any day of the week", "*"], ["Monday through Friday", "1-5"], ["Saturday and Sunday", "6,0"]],
  },
] as const;

export function runFormatter(timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "shortOffset",
  });
}

export function useCurrentMinute() {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    const timer = setTimeout(
      () => setMinute(Math.floor(Date.now() / 60000)),
      60000 - (Date.now() % 60000),
    );
    return () => clearTimeout(timer);
  }, [minute]);
  return minute;
}

export function dayConflictActions(
  conflict: ReturnType<typeof previewSchedule>["dayConflict"],
  apply: (value: string) => void,
) {
  if (!conflict) return;
  return (
    <>
      <Action icon={Icon.Calendar} title="Keep Day-of-Month Schedule" onAction={() => apply(conflict.dayOfMonthOnly)} />
      <Action icon={Icon.Repeat} title="Keep Weekday Schedule" onAction={() => apply(conflict.weekdayOnly)} />
    </>
  );
}

function EditField({
  field,
  index,
  initialValue,
  apply,
}: {
  field: (typeof fields)[number];
  index: number;
  initialValue: string;
  apply: (value: string) => void;
}) {
  const { pop } = useNavigation();
  const [input, setInput] = useState(initialValue);
  const value = input.trim();
  const error = useMemo(() => {
    if (!value) return;
    try {
      validateCronField(value, index);
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }, [value, index]);
  const canUseValue = Boolean(value) && !error;

  function useValue(value: string) {
    apply(value);
    pop();
  }

  return (
    <List
      navigationTitle={field.title}
      filtering={false}
      searchText={input}
      onSearchTextChange={setInput}
      searchBarPlaceholder={`Enter a value · ${field.hint}`}
    >
      <List.Item
        id="field-value"
        icon={canUseValue ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Info}
        title={canUseValue ? `Use ${value}` : error ? "Invalid Field Value" : "Enter a single cron field"}
        subtitle={error ?? field.hint}
        actions={canUseValue ? (
          <ActionPanel><Action title="Use Value" onAction={() => useValue(value)} /></ActionPanel>
        ) : undefined}
      />
      <List.Section title="Examples">
        {field.examples.map(([label, example]) => (
          <List.Item
            key={example}
            icon={field.icon}
            title={label}
            accessories={[{ tag: example }]}
            actions={<ActionPanel><Action title="Use Example" onAction={() => useValue(example)} /></ActionPanel>}
          />
        ))}
      </List.Section>
    </List>
  );
}

export function QuickSchedule({ apply }: { apply: (value: string) => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps, values } = useForm<{ days: string; time: string }>({
    initialValues: { days: "*", time: "09:00" },
    validation: {
      days: FormValidation.Required,
      time(time) {
        try {
          buildExpression("*", time ?? "");
        } catch (error) {
          return error instanceof Error ? error.message : String(error);
        }
      },
    },
    onSubmit({ days, time }) {
      apply(buildExpression(days, time));
      pop();
    },
  });
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  let expression: string | undefined;
  try {
    expression = buildExpression(values.days, values.time);
  } catch {
    // Wait for a valid time before rendering the expression preview.
  }
  return (
    <Form
      navigationTitle="Quick Schedule"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Clock}
            title="Preview Schedule"
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Repeat" {...itemProps.days}>
        <Form.Dropdown.Item value="*" title="Every day" />
        <Form.Dropdown.Item value="1-5" title="Every weekday" />
        {days.map((name, day) => (
          <Form.Dropdown.Item key={name} value={String(day)} title={name} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="Time (24-hour)"
        placeholder="08:30"
        {...itemProps.time}
      />
      {expression && (
        <>
          <Form.Separator />
          <Form.Description title="Cron Expression" text={expression} />
        </>
      )}
    </Form>
  );
}

export function ScheduleBuilder({
  initialExpression,
  zone,
  apply,
}: {
  initialExpression: string;
  zone: string;
  apply: (value: string) => void;
}) {
  const { pop } = useNavigation();
  const [draft, setDraft] = useState(() => initialExpression.trim() || "0 9 * * *");
  const [selectedItemId, setSelectedItemId] = useState("schedule-preview");
  const minute = useCurrentMinute();
  const preview = useMemo(
    () => previewSchedule(draft, zone, new Date(minute * 60000)),
    [draft, zone, minute],
  );
  const { result } = preview;
  const scheduleZone = result?.zone ?? zone;
  const formatter = useMemo(() => runFormatter(scheduleZone), [scheduleZone]);
  const values = draft.trim() ? draft.trim().split(/\s+/) : [];
  const useSchedule = result && (
    <Action
      icon={Icon.CheckCircle}
      title="Use Schedule"
      onAction={() => {
        apply(result.input);
        pop();
      }}
    />
  );
  const quickSchedule = (
    <Action.Push
      icon={Icon.Bolt}
      title="Quick Schedule…"
      target={<QuickSchedule apply={(value) => updateDraft(
        result?.timeZoneSuffix ? `${value} ${result.timeZoneSuffix}` : value,
      )} />}
    />
  );

  function updateDraft(expression: string) {
    setDraft(expression);
    setSelectedItemId("schedule-preview");
  }

  function changeField(index: number, value: string) {
    const updated = Array.from({ length: Math.max(fields.length, values.length) }, (_, i) => values[i] ?? "*");
    updated[index] = value;
    updateDraft(updated.join(" "));
  }

  return (
    <List
      navigationTitle="Build Schedule"
      filtering={false}
      searchText={draft}
      onSearchTextChange={updateDraft}
      searchBarPlaceholder="Edit five cron fields and optional time zone"
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => setSelectedItemId(id ?? "schedule-preview")}
    >
      <List.Section title={`Preview · ${scheduleZone}`}>
        <List.Item
          id="schedule-preview"
          icon={result
            ? { source: Icon.Clock, tintColor: Color.Green }
            : { source: Icon.Warning, tintColor: Color.Orange }}
          title={result?.description ?? "Cannot preview this schedule"}
          subtitle={result ? `Next · ${formatter.format(result.dates[0])}` : preview.error}
          actions={
            <ActionPanel>
              {useSchedule}
              {dayConflictActions(preview.dayConflict, updateDraft)}
              {result && <Action.CopyToClipboard title="Copy Cron Expression" content={result.expression} />}
              {result?.timeZoneSuffix && (
                <Action.CopyToClipboard title="Copy Schedule with Time Zone" content={result.input} />
              )}
              {quickSchedule}
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section title="Cron Fields · * any · , list · - range · / step">
        {fields.map((field, index) => (
          <List.Item
            key={field.title}
            id={field.title}
            icon={field.icon}
            title={field.title}
            subtitle={field.hint}
            accessories={[{ tag: !values[index] || (preview.dayConflict && (index === 2 || index === 4))
              ? { value: values[index] ?? "Missing", color: Color.Orange }
              : values[index] }]}
            actions={
              <ActionPanel>
                <Action.Push
                  icon={Icon.Pencil}
                  title={`Edit ${field.title}`}
                  target={
                    <EditField
                      field={field}
                      index={index}
                      initialValue={values[index] ?? "*"}
                      apply={(value) => changeField(index, value)}
                    />
                  }
                />
                {useSchedule}
                {quickSchedule}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
