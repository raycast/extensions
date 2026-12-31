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
import { dailyReport, durationInput, getBalance, parseDuration } from "./balance";
import { LeaveActions } from "./leave-actions";
import { getAccount } from "./storage";
import { Adjustment, OvertimeAccount } from "./types";
import { saveEdit, useClocky } from "./use-clocky";
import { dayKey, formatDelta, msToClock, newSessionId } from "./utils";

type Refresh = { refresh: () => Promise<void> };

export default function Command() {
  const [filter, setFilter] = useState("days");
  const { data, refresh, error } = useClocky();
  if (!data || error)
    return (
      <List searchBarPlaceholder="Filter by date, day type or adjustment" isLoading={!error}>
        <List.EmptyView title={error ?? "Loading…"} />
      </List>
    );
  const { sessions, calendar, account, now } = data;
  if (!account) {
    return (
      <List searchBarPlaceholder="Filter by date, day type or adjustment">
        <List.EmptyView
          title="Start tracking overtime"
          description="Choose a start date and carry over your existing balance. Earlier sessions stay in your history."
          icon={Icon.Clock}
          actions={
            <ActionPanel>
              <Action.Push title="Set up Overtime" target={<AccountForm refresh={refresh} />} />
            </ActionPanel>
          }
        />
      </List>
    );
  }
  const { balance, ifDoneToday, days } = getBalance(sessions, calendar, account, now);
  const missing = days.filter((day) => day.missing);
  const visible = filter === "missing" ? missing : filter === "days" ? days : [];
  const editAccount = (
    <Action.Push
      title="Edit Opening Balance and Start Date"
      icon={Icon.Gear}
      target={<AccountForm account={account} refresh={refresh} />}
    />
  );
  const addAdjustment = (date: string) => (
    <Action.Push
      title="Record Payout or Correction"
      icon={Icon.Plus}
      target={<AdjustmentForm date={date} refresh={refresh} />}
    />
  );

  const remove = async (item: Adjustment) => {
    if (
      !(await confirmAlert({
        title: `Delete ${item.kind.toLowerCase()} of ${formatDelta(item.amountMs)}?`,
        message: `This will recalculate your balance from ${item.date}.`,
        primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    const saved = await saveEdit(async ({ saveAccount }) => {
      const latest = await getAccount();
      if (!latest) return;
      await saveAccount({ ...latest, adjustments: latest.adjustments.filter((entry) => entry.id !== item.id) });
      return true;
    });
    if (!saved) return;
    await refresh();
  };

  return (
    <List
      searchBarPlaceholder="Filter by date, day type or adjustment"
      searchBarAccessory={
        <List.Dropdown tooltip="Show" value={filter} onChange={setFilter}>
          <List.Dropdown.Item value="days" title="Daily History" />
          <List.Dropdown.Item value="missing" title={`Missing Work (${missing.length})`} />
          <List.Dropdown.Item value="adjustments" title="Payouts and Corrections" />
        </List.Dropdown>
      }
    >
      <List.Section title="Overtime" subtitle={`Opening ${formatDelta(account.openingMs)} on ${account.start}`}>
        <List.Item
          icon={Icon.Clock}
          title={`Balance ${formatDelta(balance)}`}
          subtitle={balance !== ifDoneToday ? `If done today: ${formatDelta(ifDoneToday)}` : "Includes today"}
          actions={
            <ActionPanel>
              {addAdjustment(dayKey(now))}
              {editAccount}
              <Action.CopyToClipboard title="Copy Daily History for Spreadsheet" content={dailyReport(days)} />
              <Action.CopyToClipboard title="Copy Balance" content={formatDelta(balance)} />
            </ActionPanel>
          }
        />
      </List.Section>
      <List.Section
        title={filter === "missing" ? "Missing work" : "Daily history"}
        subtitle="Net / Target · Change · Balance"
      >
        {visible.toReversed().map((day) => {
          const label = day.holiday ?? day.leave ?? (day.missing ? "No work recorded" : "");
          return (
            <List.Item
              key={day.key}
              icon={Icon.Calendar}
              title={day.key}
              keywords={[label, ...day.entries.map((entry) => entry.kind)]}
              subtitle={[label, ...day.entries.map((entry) => entry.kind)].filter(Boolean).join(" · ")}
              accessories={[
                { text: `${msToClock(day.net)} / ${msToClock(day.targetMs)}` },
                { text: formatDelta(day.change) },
                { text: formatDelta(day.balance) },
              ]}
              actions={
                <ActionPanel>
                  {day.isWorkDay ? (
                    <LeaveActions date={day.key} current={calendar.leave[day.key]} refresh={refresh} />
                  ) : null}
                  {addAdjustment(day.key)}
                  {editAccount}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
      {filter === "adjustments" ? (
        <List.Section title="Payouts and corrections">
          {account.adjustments
            .toSorted((a, b) => b.date.localeCompare(a.date))
            .map((item) => (
              <List.Item
                key={item.id}
                title={item.kind}
                subtitle={item.note}
                keywords={[item.date, item.note]}
                accessories={[{ text: item.date }, { text: formatDelta(item.amountMs) }]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Edit Adjustment"
                      icon={Icon.Pencil}
                      target={<AdjustmentForm date={item.date} item={item} refresh={refresh} />}
                    />
                    <Action
                      title="Delete Adjustment"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => remove(item)}
                    />
                  </ActionPanel>
                }
              />
            ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function AccountForm({ account, refresh }: Refresh & { account?: OvertimeAccount }) {
  const { pop } = useNavigation();
  const submit = async ({ start, opening }: { start: Date | null; opening: string }) => {
    if (!start || dayKey(start) > dayKey()) {
      await showToast(Toast.Style.Failure, "Select today or an earlier date");
      return;
    }
    const openingMs = parseDuration(opening);
    if (openingMs === undefined) {
      await showToast(Toast.Style.Failure, "Enter hours and minutes, e.g. 2:30 or -0:45");
      return;
    }
    const saved = await saveEdit(async ({ saveAccount }) => {
      const adjustments = (await getAccount())?.adjustments ?? [];
      if (adjustments.some((entry) => entry.date < dayKey(start))) {
        await showToast(Toast.Style.Failure, "Start date must include all payouts and corrections");
        return;
      }
      await saveAccount({ start: dayKey(start), openingMs, adjustments });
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
          <Action.SubmitForm title="Save Overtime Settings" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.DatePicker
        id="start"
        title="Start Date"
        type={Form.DatePicker.Type.Date}
        defaultValue={account ? new Date(`${account.start}T00:00:00`) : new Date()}
      />
      <Form.TextField
        id="opening"
        title="Opening Balance"
        placeholder="12:30 or -0:45"
        defaultValue={durationInput(account?.openingMs ?? 0)}
        info="Balance before the start date. Use hours and minutes, e.g. 4:30 or -1:15."
      />
      <Form.Description text="Every scheduled day from this date counts, including days with no sessions. Mark vacation, public holidays and sick days to waive the target. Shortfalls count at midnight. Time off in lieu uses your balance immediately." />
    </Form>
  );
}

function AdjustmentForm({ date, item, refresh }: Refresh & { date: string; item?: Adjustment }) {
  const { pop } = useNavigation();
  const submit = async (values: { date: Date | null; kind: Adjustment["kind"]; amount: string; note: string }) => {
    const saved = await saveEdit(async ({ saveAccount }) => {
      const latest = await getAccount();
      if (!latest || !values.date || dayKey(values.date) < latest.start || dayKey(values.date) > dayKey()) {
        await showToast(Toast.Style.Failure, "Choose a date between the account start and today");
        return;
      }
      const amount = parseDuration(values.amount);
      if (!amount || (values.kind === "Payout" && amount < 0)) {
        await showToast(
          Toast.Style.Failure,
          values.kind === "Payout" ? "Enter a positive payout, e.g. 2:30" : "Enter a nonzero correction, e.g. -0:30",
        );
        return;
      }
      if (item && !latest.adjustments.some((entry) => entry.id === item.id)) {
        await showToast(Toast.Style.Failure, "Adjustment no longer exists");
        return;
      }
      const entry: Adjustment = {
        id: item?.id ?? newSessionId(),
        date: dayKey(values.date),
        kind: values.kind,
        amountMs: values.kind === "Payout" ? -amount : amount,
        note: values.note.trim(),
      };
      await saveAccount({
        ...latest,
        adjustments: [...latest.adjustments.filter((existing) => existing.id !== entry.id), entry],
      });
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
          <Action.SubmitForm title="Save Adjustment" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown id="kind" title="Type" defaultValue={item?.kind ?? "Payout"}>
        <Form.Dropdown.Item value="Payout" title="Payout" />
        <Form.Dropdown.Item value="Correction" title="Correction" />
      </Form.Dropdown>
      <Form.DatePicker
        id="date"
        title="Date"
        type={Form.DatePicker.Type.Date}
        defaultValue={new Date(`${date}T00:00:00`)}
      />
      <Form.TextField
        id="amount"
        title="Hours"
        placeholder="2:30"
        defaultValue={item ? durationInput(item.kind === "Payout" ? -item.amountMs : item.amountMs) : ""}
      />
      <Form.TextField id="note" title="Note" placeholder="Optional" defaultValue={item?.note} />
      <Form.Description text="Payouts subtract the hours you enter. Corrections can add or subtract hours. Short days and time off in lieu already reduce your balance automatically." />
    </Form>
  );
}
