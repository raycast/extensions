import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  LaunchProps,
  List,
  showToast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { AlarmForm } from "./components/AlarmForm";
import {
  alarmTime,
  buildAlarmSummary,
  uniqueTags,
  dayLabel,
  formatCountdown,
  formatHudSuccess,
  formatRowAccessories,
  formatTime24,
  listIntent,
  partitionAlarmsForList,
} from "./core/formatters";
import {
  dismissAlarm,
  skipNextOccurrence,
  snoozeAlarm,
  toggleAlarm,
} from "./core/state-machine";
import type { Alarm } from "./core/types";
import {
  changeAlarm,
  mutate,
  preferences,
  quickAdd,
  report,
} from "./lib/preferences";
import { formatRecurrenceShort } from "./core/recurrence";
import { useAlarms } from "./lib/use-alarms";
const common = Keyboard.Shortcut.Common;
function icon(a: Alarm) {
  switch (a.status) {
    case "ringing":
      return { source: Icon.Bell, tintColor: Color.Red };
    case "snoozed":
      return { source: Icon.Clock, tintColor: Color.Orange };
    case "auto_snoozing":
      return { source: Icon.Repeat, tintColor: Color.Orange };
    case "missed":
      return { source: Icon.Bell, tintColor: Color.Orange };
    case "scheduled":
      return Icon.Alarm;
    default:
      return { source: Icon.BellDisabled, tintColor: Color.SecondaryText };
  }
}
export default function Command({
  launchContext,
}: LaunchProps<{
  launchContext: { edit?: string; newAlarm?: boolean; query?: string };
}>) {
  const { rows, refresh, error, isLoading } = useAlarms();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const { push } = useNavigation();
  const settings = preferences();

  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || isLoading || error) return;
    opened.current = true;
    if (launchContext?.newAlarm || launchContext?.edit) {
      const alarm = rows.find((a) => a.id === launchContext.edit);
      if (launchContext.edit && !alarm) {
        void report(Error("Alarm no longer exists"));
        return;
      }
      push(
        <AlarmForm
          alarm={alarm}
          query={launchContext.query}
          onSaved={refresh}
        />,
      );
    }
  }, [isLoading, error, rows, launchContext, push, refresh]);
  useEffect(() => {
    const timer = setInterval(refresh, 2000);
    return () => clearInterval(timer);
  }, [refresh]);
  const now = new Date();
  const filtered = rows.filter(
    (a) =>
      filter === "all" ||
      (filter === "active" && a.enabled) ||
      (filter === "off" && !a.enabled) ||
      a.tags.some((t) => "#" + t.toLowerCase() === filter),
  );
  const { matches, parsed, createFirst } = listIntent(filtered, query, now);
  const groups = partitionAlarmsForList(matches, now, !!query);
  const tags = uniqueTags(rows);
  async function run(fn: () => unknown) {
    try {
      await fn();
    } catch (e) {
      await report(e);
    } finally {
      refresh();
    }
  }
  const create = () =>
    run(async () => {
      const value = await quickAdd(query);
      setQuery("");
      setFilter("all");
      await showToast({ title: formatHudSuccess(value) });
    });
  const newAction = (
    <Action.Push
      title="New Alarm…"
      icon={Icon.Plus}
      shortcut={common.New}
      target={<AlarmForm query={query} onSaved={refresh} />}
    />
  );
  function actions(a: Alarm) {
    const change = (fn: (current: Alarm) => Alarm | null) =>
      run(() => changeAlarm(a, fn));
    const edit = (
      <Action.Push
        title="Edit Alarm"
        icon={Icon.Pencil}
        shortcut={common.Edit}
        target={<AlarmForm alarm={a} onSaved={refresh} />}
      />
    );
    const toggle = (
      <Action
        // eslint-disable-next-line @raycast/prefer-title-case -- Capitalize both words of the phrasal verb.
        title={a.enabled ? "Turn Off Alarm" : "Turn On Alarm"}
        icon={Icon.Switch}
        shortcut={{
          macOS: { modifiers: ["cmd"], key: "t" },
          Windows: { modifiers: ["ctrl"], key: "t" },
        }}
        onAction={() => change(toggleAlarm)}
      />
    );
    return (
      <ActionPanel>
        <ActionPanel.Section>
          {a.status === "ringing" ? (
            <Action
              title="Dismiss"
              icon={Icon.BellDisabled}
              onAction={() => change(dismissAlarm)}
            />
          ) : a.enabled ? (
            edit
          ) : (
            toggle
          )}
        </ActionPanel.Section>
        <ActionPanel.Section title="Alarm">
          {(a.status === "ringing" ||
            a.status === "snoozed" ||
            a.status === "auto_snoozing") && (
            <ActionPanel.Submenu
              title="Snooze"
              icon={Icon.Clock}
              // eslint-disable-next-line @raycast/prefer-common-shortcut -- Snooze is not the Save action.
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "s" },
                Windows: { modifiers: ["ctrl"], key: "s" },
              }}
            >
              {[
                settings.defaultSnoozeMinutes,
                settings.defaultSnoozeMinutes * 2,
              ].map((m) => (
                <Action
                  key={m}
                  icon={Icon.Clock}
                  title={"Snooze " + m + " min"}
                  onAction={() => change((x) => snoozeAlarm(x, m))}
                />
              ))}
            </ActionPanel.Submenu>
          )}
          {a.enabled && a.recurrence.kind !== "none" && (
            <Action
              title="Skip Next"
              icon={Icon.Forward}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "k" },
                Windows: { modifiers: ["ctrl", "shift"], key: "k" },
              }}
              onAction={() => change(skipNextOccurrence)}
            />
          )}
          {a.enabled && toggle}
          {(!a.enabled || a.status === "ringing") && edit}
          <Action
            icon={Icon.Duplicate}
            title="Duplicate Alarm"
            shortcut={common.Duplicate}
            onAction={() =>
              run(async () => {
                await mutate((current) => {
                  const source = current.find((x) => x.id === a.id);
                  if (!source) throw Error("Alarm no longer exists");
                  const stamp = new Date().toISOString();
                  const copy = {
                    ...source,
                    id: randomUUID(),
                    createdAt: stamp,
                    updatedAt: stamp,
                    triggerToken: randomUUID(),
                    lastTriggeredAt: null,
                    lastMissedAt: null,
                  };
                  return [
                    ...current,
                    copy.status === "ringing"
                      ? toggleAlarm(toggleAlarm(copy))
                      : copy,
                  ];
                });
                await showToast({
                  title: "Duplicated " + buildAlarmSummary(a),
                });
              })
            }
          />
        </ActionPanel.Section>
        <ActionPanel.Section title="Create">
          {newAction}
          {parsed.ok && (
            <Action
              icon={Icon.Alarm}
              title={`Create "${[formatTime24(parsed.value), parsed.value.title].filter(Boolean).join(" ")}"`}
              shortcut={{
                macOS: { modifiers: ["cmd", "shift"], key: "return" },
                Windows: { modifiers: ["ctrl", "shift"], key: "return" },
              }}
              onAction={create}
            />
          )}
        </ActionPanel.Section>
        <ActionPanel.Section title="Danger">
          <Action
            icon={Icon.Trash}
            title="Delete Alarm"
            shortcut={common.Remove}
            style={Action.Style.Destructive}
            onAction={async () => {
              if (
                await confirmAlert({
                  title: "Delete Alarm?",
                  message: buildAlarmSummary(a),
                  icon: Icon.Trash,
                  primaryAction: {
                    title: "Delete",
                    style: Alert.ActionStyle.Destructive,
                  },
                })
              )
                await change(() => null);
            }}
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }
  function item(a: Alarm) {
    const { tag, status, repeat } = formatRowAccessories(a, now, settings);
    return (
      <List.Item
        key={a.id}
        id={a.id}
        icon={icon(a)}
        title={alarmTime(a)}
        subtitle={a.title}
        accessories={[
          ...(tag ? [{ tag: { value: tag, color: Color.SecondaryText } }] : []),
          ...(repeat ? [{ icon: Icon.Repeat, text: repeat }] : []),
          { text: status },
        ]}
        actions={actions(a)}
      />
    );
  }
  const p = parsed.ok ? parsed.value : null;
  const repeatPreview = p && formatRecurrenceShort(p.recurrence);
  const preview = p && (
    <List.Section title="Create">
      <List.Item
        id="create"
        title={formatTime24(p)}
        subtitle={p.title || "Alarm"}
        icon={Icon.PlusCircle}
        accessories={[
          ...(p.tags.length
            ? [
                {
                  tag: {
                    value:
                      "#" +
                      p.tags[0] +
                      (p.tags.length > 1 ? " +" + (p.tags.length - 1) : ""),
                    color: Color.SecondaryText,
                  },
                },
              ]
            : []),
          ...(repeatPreview
            ? [{ icon: Icon.Repeat, text: repeatPreview }]
            : []),
          {
            text: [
              dayLabel(p.triggerAt, now),
              formatCountdown(p.triggerAt, now),
            ]
              .filter(Boolean)
              .join(" · "),
            tooltip: p.rolledOverToTomorrow
              ? "Today's " + formatTime24(p) + " has passed"
              : undefined,
          },
        ]}
        actions={
          <ActionPanel>
            <Action icon={Icon.Alarm} title="Create Alarm" onAction={create} />
            {newAction}
          </ActionPanel>
        }
      />
    </List.Section>
  );
  const hint =
    !parsed.ok && !["empty", "no_time"].includes(parsed.code) && !groups.length
      ? parsed.message
      : null;
  if (error && !rows.length)
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Load Alarms"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                icon={Icon.ArrowClockwise}
                title="Retry"
                onAction={refresh}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  return (
    <List
      isLoading={isLoading}
      filtering={false}
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search or set an alarm · 30m tea · 明早7点"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter Alarms"
          value={filter}
          onChange={setFilter}
        >
          <List.Dropdown.Section title="Status">
            <List.Dropdown.Item title="All" value="all" />
            <List.Dropdown.Item title="Active" value="active" />
            <List.Dropdown.Item title="Off" value="off" />
          </List.Dropdown.Section>
          {tags.length > 0 && (
            <List.Dropdown.Section title="Tags">
              {tags.map((t) => (
                <List.Dropdown.Item
                  key={t}
                  title={"#" + t}
                  value={"#" + t.toLowerCase()}
                />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {createFirst && preview}
      {groups.map((g) => (
        <List.Section key={g.title ?? "single"} title={g.title}>
          {g.rows.map(item)}
        </List.Section>
      ))}
      {!createFirst && preview}
      {hint && (
        <List.Item
          title={hint}
          icon={Icon.Info}
          actions={<ActionPanel>{newAction}</ActionPanel>}
        />
      )}
      {!isLoading && !groups.length && !preview && !hint && (
        <List.EmptyView
          icon="extension-icon.png"
          title={
            query || filter !== "all" ? "No matching alarms" : "No alarms yet"
          }
          description={
            'Type above — "7:30am standup", "30m tea", "明早7点 #日常"'
          }
          actions={<ActionPanel>{newAction}</ActionPanel>}
        />
      )}
    </List>
  );
}
