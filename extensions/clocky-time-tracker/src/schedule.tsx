import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { durationInput, parseDuration } from "./balance";
import { planAt, regions, WorkPlan } from "./calendar";
import { getPlans } from "./storage";
import { WorkCalendar } from "./types";
import { saveEdit, useClocky } from "./use-clocky";
import { dayKey, msToClock } from "./utils";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

function label(plan: WorkPlan) {
  return plan.minutes
    ? msToClock(plan.minutes.reduce((sum, minutes) => sum + minutes, 0) * 60_000) + " per week"
    : "Weekly preferences";
}

export default function Command() {
  const { data, refresh, error } = useClocky();
  if (!data || error)
    return (
      <List searchBarPlaceholder="Filter work schedules" isLoading={!error}>
        <List.EmptyView title={error ?? "Loading…"} />
      </List>
    );
  const { calendar, now } = data;
  const active = planAt(calendar, dayKey(now));
  const add = (
    <Action.Push title="Add Schedule" icon={Icon.Plus} target={<PlanForm calendar={calendar} refresh={refresh} />} />
  );
  const remove = async (plan: WorkPlan) => {
    if (
      !(await confirmAlert({
        title: `Delete schedule from ${plan.from}?`,
        message: "Earlier rules will apply until the next schedule. This may change your overtime balance.",
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    const saved = await saveEdit(async ({ savePlans }) => {
      await savePlans((await getPlans()).filter((item) => item.from !== plan.from));
      return true;
    });
    if (!saved) return;
    await refresh();
  };
  return (
    <List searchBarPlaceholder="Filter work schedules">
      <List.Section title="Work schedule" subtitle="Effective from · Weekly target · Public holidays">
        {calendar.plans?.toReversed().map((plan) => (
          <List.Item
            key={plan.from}
            title={plan.from}
            subtitle={label(plan)}
            icon={active === plan ? Icon.CheckCircle : Icon.Calendar}
            accessories={[{ text: regions[plan.region] }]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Edit Schedule"
                  icon={Icon.Pencil}
                  target={<PlanForm calendar={calendar} plan={plan} refresh={refresh} />}
                />
                {add}
                <Action
                  title="Delete Schedule"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  onAction={() => remove(plan)}
                />
              </ActionPanel>
            }
          />
        ))}
        <List.Item
          icon={Icon.Plus}
          title="Add Schedule"
          subtitle="Choose weekday hours and public holidays"
          actions={<ActionPanel>{add}</ActionPanel>}
        />
      </List.Section>
      <List.Section title="Base schedule" subtitle="Used when no custom hours apply">
        <List.Item
          title={`${calendar.schedule.workDaysPerWeek} days from Monday`}
          subtitle={`${msToClock(calendar.schedule.targetHours * 3_600_000)} each`}
          accessories={[{ text: "Weekly preferences" }]}
          actions={<ActionPanel>{add}</ActionPanel>}
        />
      </List.Section>
    </List>
  );
}

function PlanForm({
  calendar,
  plan,
  refresh,
}: {
  calendar: WorkCalendar;
  plan?: WorkPlan;
  refresh: () => Promise<void>;
}) {
  const { pop } = useNavigation();
  const initial = plan ?? planAt(calendar, dayKey());
  const [custom, setCustom] = useState(Boolean(initial?.minutes));
  const { targetHours, workDaysPerWeek } = calendar.schedule;
  const submit = async (
    values: { from: Date | null; region: WorkPlan["region"] } & Record<(typeof weekdays)[number], string>,
  ) => {
    if (!values.from) {
      await showToast(Toast.Style.Failure, "Select an effective date");
      return;
    }
    const from = dayKey(values.from);
    const minutes: number[] = [];
    if (custom) {
      for (const name of weekdays) {
        const ms = parseDuration(values[name]);
        if (ms === undefined || ms < 0 || ms > 86_400_000) {
          await showToast(Toast.Style.Failure, `${name} must be between 0:00 and 24:00`);
          return;
        }
        minutes.push(ms / 60_000);
      }
    }
    const saved = await saveEdit(async ({ savePlans }) => {
      const others = (await getPlans()).filter((item) => item.from !== plan?.from);
      if (others.some((item) => item.from === from)) {
        await showToast(Toast.Style.Failure, "Edit the schedule already starting on that date");
        return;
      }
      await savePlans([...others, { from, region: values.region, minutes: custom ? minutes : undefined }]);
      return true;
    });
    if (!saved) return;
    await refresh();
    pop();
  };
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Schedule" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.DatePicker
        id="from"
        type={Form.DatePicker.Type.Date}
        title="Effective From"
        defaultValue={plan ? new Date(plan.from + "T00:00:00") : new Date()}
      />
      <Form.Dropdown id="region" title="German Holidays" defaultValue={initial?.region ?? "none"}>
        {Object.entries(regions).map(([code, name]) => (
          <Form.Dropdown.Item key={code} value={code} title={name} />
        ))}
      </Form.Dropdown>
      <Form.Checkbox id="custom" label="Set hours for each weekday" value={custom} onChange={setCustom} />
      <Form.Description
        text={
          custom
            ? "Enter hours and minutes, e.g. 7:30 or 0:00 for a day off. These hours replace the weekly preferences."
            : "Use weekly preferences. Public holidays on scheduled days remove the target. Manual day types take precedence."
        }
      />
      {custom &&
        weekdays.map((name, i) => (
          <Form.TextField
            key={name}
            id={name}
            title={name}
            placeholder="7:30 or 0:00 for a day off"
            defaultValue={durationInput(
              (initial?.minutes?.[i] ?? (i < workDaysPerWeek ? targetHours * 60 : 0)) * 60_000,
            )}
          />
        ))}
      <Form.Description text="Applies from the selected date until the next schedule. Backdating recalculates past balances." />
    </Form>
  );
}
