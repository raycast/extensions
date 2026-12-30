import { Color, Icon, List } from "@raycast/api";
import { describeRecurrence, fullDue, parseLocal } from "../lib/dates";
import { hostOf, listColor, listIcon, PRIORITY_TITLES, timeAlarms } from "../lib/format";
import type { Reminder, ReminderList } from "../lib/types";

const created = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function escapeMarkdown(text: string) {
  return text.replace(/([\\`*_{}[\]<>#|])/g, "\\$1");
}

/** The inspector pane: notes and subtasks as Markdown, everything else as metadata. */
export function ReminderDetail({
  reminder,
  list,
  subtasks,
}: {
  reminder: Reminder;
  list?: ReminderList;
  subtasks: Reminder[];
}) {
  const lines = [`## ${escapeMarkdown(reminder.title)}`];
  if (reminder.notes) lines.push("", escapeMarkdown(reminder.notes).replace(/\n/g, "  \n"));
  if (subtasks.length) {
    lines.push("", "**Subtasks**", "");
    lines.push(
      subtasks.map((subtask) => `${subtask.completed ? "☑" : "☐"}  ${escapeMarkdown(subtask.title)}`).join("  \n"),
    );
  }
  const links = reminder.links?.map((link) => link.url) ?? (reminder.url ? [reminder.url] : []);
  const location = reminder.alarms?.find((alarm) => alarm.type === "location");
  const alarms = timeAlarms(reminder);

  return (
    <List.Item.Detail
      markdown={lines.join("\n")}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="List" text={reminder.list ?? "—"} icon={listIcon(list)} />
          {reminder.section ? (
            <List.Item.Detail.Metadata.Label title="Section" text={reminder.section} icon={Icon.Tag} />
          ) : null}
          {reminder.dueDate ? (
            <List.Item.Detail.Metadata.Label title="Due" text={fullDue(reminder)} icon={Icon.Calendar} />
          ) : null}
          {reminder.recurrence ? (
            <List.Item.Detail.Metadata.Label
              title="Repeats"
              text={describeRecurrence(reminder.recurrence)}
              icon={Icon.Repeat}
            />
          ) : null}
          {alarms.map((alarm, index) => (
            <List.Item.Detail.Metadata.Label
              key={`alarm-${index}`}
              title={index === 0 ? "Alerts" : ""}
              text={alarm.label ?? (alarm.date ? created.format(parseLocal(alarm.date) ?? new Date()) : alarm.type)}
              icon={Icon.Bell}
            />
          ))}
          {reminder.earlyReminder?.label ? (
            <List.Item.Detail.Metadata.Label
              title="Early Reminder"
              text={reminder.earlyReminder.label}
              icon={Icon.Clock}
            />
          ) : null}
          {location?.location ? (
            <List.Item.Detail.Metadata.Label
              title="Location"
              text={`${location.location.proximity === "leaving" ? "Leaving" : "Arriving"} ${location.location.title ?? ""}`}
              icon={Icon.Pin}
            />
          ) : null}
          {reminder.flagged || reminder.urgent || reminder.priority !== "none" ? (
            <List.Item.Detail.Metadata.TagList title="Status">
              {reminder.priority !== "none" ? (
                <List.Item.Detail.Metadata.TagList.Item
                  text={`${PRIORITY_TITLES[reminder.priority]} priority`}
                  color={reminder.priority === "high" ? Color.Red : Color.Orange}
                />
              ) : null}
              {reminder.flagged ? (
                <List.Item.Detail.Metadata.TagList.Item text="Flagged" icon={Icon.Flag} color={Color.Orange} />
              ) : null}
              {reminder.urgent ? (
                <List.Item.Detail.Metadata.TagList.Item text="Urgent" icon={Icon.Alarm} color={Color.Red} />
              ) : null}
            </List.Item.Detail.Metadata.TagList>
          ) : null}
          {reminder.tags?.length ? (
            <List.Item.Detail.Metadata.TagList title="Tags">
              {reminder.tags.map((tag) => (
                <List.Item.Detail.Metadata.TagList.Item key={tag} text={`#${tag}`} color={listColor(list)} />
              ))}
            </List.Item.Detail.Metadata.TagList>
          ) : null}
          {reminder.assignment?.assignee?.name ? (
            <List.Item.Detail.Metadata.Label
              title="Assigned To"
              text={reminder.assignment.assignee.name}
              icon={Icon.Person}
            />
          ) : null}
          {links.length || reminder.attachments?.length ? <List.Item.Detail.Metadata.Separator /> : null}
          {links.map((url, index) => (
            <List.Item.Detail.Metadata.Link
              key={url}
              title={index === 0 ? "Links" : ""}
              text={hostOf(url)}
              target={url}
            />
          ))}
          {reminder.attachments?.length ? (
            <List.Item.Detail.Metadata.Label
              title="Images"
              text={`${reminder.attachments.length} attached`}
              icon={Icon.Image}
            />
          ) : null}
          <List.Item.Detail.Metadata.Separator />
          {reminder.createdDate ? (
            <List.Item.Detail.Metadata.Label
              title="Created"
              text={created.format(parseLocal(reminder.createdDate) ?? new Date())}
            />
          ) : null}
          <List.Item.Detail.Metadata.Label title="RemCTL ID" text={String(reminder.id)} />
        </List.Item.Detail.Metadata>
      }
    />
  );
}
