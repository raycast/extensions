import { Action, ActionPanel, AI, Color, environment, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import {
  addSubtasks,
  deleteReminder,
  moveToList,
  moveToSection,
  reorder,
  setCompleted,
  setDue,
  setFlagged,
  setPriority,
  setUrgent,
} from "../lib/actions";
import { schedulePresets } from "../lib/dates";
import { listIcon, PRIORITY_MARKS, PRIORITY_TITLES } from "../lib/format";
import { privateFeaturesEnabled } from "../lib/remctl";
import type { Priority, Reminder, ReminderList, Section } from "../lib/types";
import { ReminderForm } from "./ReminderForm";
import { SubtaskForm } from "./SubtaskForm";

export type Neighbors = { previous?: Reminder; next?: Reminder; parentCandidate?: Reminder };

type Props = {
  reminder: Reminder;
  lists: ReminderList[];
  sections: Section[];
  /** Present in ordered list views, where reordering makes sense. */
  neighbors?: Neighbors;
  showingDetail: boolean;
  onToggleDetail: () => void;
  showingCompleted?: boolean;
  onToggleCompleted?: () => void;
  onRefresh: () => void;
  renderSubtasks?: (parent: Reminder) => React.ReactNode;
};

const PRIORITIES: Priority[] = ["high", "medium", "low", "none"];

export function ReminderActions(props: Props) {
  const { reminder, lists, sections, neighbors } = props;
  const canPrivate = privateFeaturesEnabled();
  const listSections = sections.filter((section) => section.listId === reminder.listId);
  const writableLists = lists.filter((item) => !item.isGroup && item.id !== reminder.listId);

  return (
    <ActionPanel title={reminder.title}>
      <ActionPanel.Section>
        <Action
          title={reminder.completed ? "Mark as Not Completed" : "Complete"}
          icon={reminder.completed ? Icon.Circle : { source: Icon.CheckCircle, tintColor: Color.Green }}
          onAction={() => setCompleted(reminder, !reminder.completed)}
        />
        <Action.Push
          title="Edit Reminder"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<ReminderForm reminder={reminder} />}
        />
        <Action
          title={props.showingDetail ? "Hide Details" : "Show Details"}
          icon={Icon.AppWindowSidebarLeft}
          shortcut={{ modifiers: ["cmd"], key: "i" }}
          onAction={props.onToggleDetail}
        />
        <Action.Open
          title="Open in Reminders"
          target={reminder.deepLink}
          icon={{ fileIcon: "/System/Applications/Reminders.app" }}
          shortcut={Keyboard.Shortcut.Common.Open}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="Change">
        <ActionPanel.Submenu title="Schedule" icon={Icon.Calendar} shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}>
          {schedulePresets(reminder).map((preset) => (
            <Action
              key={preset.title}
              title={preset.title}
              onAction={() => setDue(reminder, preset.date, preset.allDay)}
            />
          ))}
          <Action.PickDate
            title="Pick Date and Time…"
            icon={Icon.Calendar}
            type={Action.PickDate.Type.DateTime}
            onChange={(date) => date && setDue(reminder, date, Action.PickDate.isFullDay(date))}
          />
          {reminder.dueDate ? (
            <Action
              title="Remove Due Date"
              icon={Icon.XMarkCircle}
              style={Action.Style.Destructive}
              onAction={() => setDue(reminder, null, true)}
            />
          ) : null}
        </ActionPanel.Submenu>
        <ActionPanel.Submenu
          title="Set Priority"
          icon={Icon.Exclamationmark3}
          shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
        >
          {PRIORITIES.map((priority) => (
            <Action
              key={priority}
              title={`${PRIORITY_TITLES[priority]}${priority === "none" ? "" : `  ${PRIORITY_MARKS[priority]}`}`}
              icon={reminder.priority === priority ? Icon.Checkmark : undefined}
              onAction={() => setPriority(reminder, priority)}
            />
          ))}
        </ActionPanel.Submenu>
        <Action
          title={reminder.flagged ? "Unflag" : "Flag"}
          icon={{ source: Icon.Flag, tintColor: reminder.flagged ? undefined : Color.Orange }}
          shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
          onAction={() => setFlagged(reminder, !reminder.flagged)}
        />
        {canPrivate ? (
          <Action
            title={reminder.urgent ? "Clear Urgent" : "Mark Urgent"}
            icon={{ source: Icon.Alarm, tintColor: reminder.urgent ? undefined : Color.Red }}
            shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
            onAction={() => setUrgent(reminder, !reminder.urgent)}
          />
        ) : null}
        <ActionPanel.Submenu
          title="Move to List"
          icon={Icon.ArrowRight}
          shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
        >
          {writableLists.map((target) => (
            <Action
              key={target.id}
              title={target.title}
              icon={listIcon(target)}
              onAction={() => moveToList(reminder, target)}
            />
          ))}
        </ActionPanel.Submenu>
        {canPrivate && (listSections.length > 0 || reminder.section) ? (
          <ActionPanel.Submenu
            title="Move to Section"
            icon={Icon.Tag}
            shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
          >
            {listSections
              .filter((section) => section.title !== reminder.section)
              .map((section) => (
                <Action
                  key={section.objectUUID}
                  title={section.title}
                  onAction={() => moveToSection(reminder, { name: section.title, id: section.objectUUID })}
                />
              ))}
            {reminder.section ? (
              <Action title="No Section" icon={Icon.XMarkCircle} onAction={() => moveToSection(reminder, null)} />
            ) : null}
          </ActionPanel.Submenu>
        ) : null}
        {canPrivate && !reminder.isSubtask ? (
          <Action.Push
            title="Add Subtasks"
            icon={Icon.PlusCircle}
            shortcut={{ modifiers: ["cmd", "shift"], key: "n" }}
            target={<SubtaskForm onSubmit={(titles) => addSubtasks(reminder, titles)} parent={reminder} />}
          />
        ) : null}
        {reminder.subtaskCount > 0 && props.renderSubtasks ? (
          <Action.Push
            title="Show Subtasks"
            icon={Icon.BulletPoints}
            shortcut={{ modifiers: ["cmd"], key: "arrowRight" }}
            target={props.renderSubtasks(reminder)}
          />
        ) : null}
      </ActionPanel.Section>

      {neighbors && canPrivate ? (
        <ActionPanel.Section title="Arrange">
          {neighbors.previous ? (
            <Action
              title="Move up"
              icon={Icon.ArrowUp}
              shortcut={Keyboard.Shortcut.Common.MoveUp}
              onAction={() => reorder(reminder, { before: neighbors.previous!.id }, "Moved up")}
            />
          ) : null}
          {neighbors.next ? (
            <Action
              title="Move Down"
              icon={Icon.ArrowDown}
              shortcut={Keyboard.Shortcut.Common.MoveDown}
              onAction={() => reorder(reminder, { after: neighbors.next!.id }, "Moved down")}
            />
          ) : null}
          {!reminder.isSubtask && reminder.subtaskCount === 0 && neighbors.parentCandidate ? (
            <Action
              title={`Indent Under “${neighbors.parentCandidate.title}”`}
              icon={Icon.ArrowRight}
              shortcut={{ modifiers: ["cmd", "opt"], key: "arrowRight" }}
              onAction={() => reorder(reminder, { parent: neighbors.parentCandidate!.id }, "Made a subtask")}
            />
          ) : null}
          {reminder.isSubtask ? (
            <Action
              title="Outdent"
              icon={Icon.ArrowLeft}
              shortcut={{ modifiers: ["cmd", "opt"], key: "arrowLeft" }}
              onAction={() => reorder(reminder, { topLevel: true }, "No longer a subtask")}
            />
          ) : null}
        </ActionPanel.Section>
      ) : null}

      {environment.canAccess(AI) && canPrivate && !reminder.isSubtask ? (
        <ActionPanel.Section title="AI">
          <Action
            title="Break Down into Subtasks"
            icon={Icon.Stars}
            shortcut={{ modifiers: ["cmd", "shift"], key: "b" }}
            onAction={() => breakDown(reminder)}
          />
        </ActionPanel.Section>
      ) : null}

      <ActionPanel.Section title="Copy">
        <Action.CopyToClipboard title="Copy Title" content={reminder.title} shortcut={Keyboard.Shortcut.Common.Copy} />
        <Action.CopyToClipboard
          title="Copy as Markdown Link"
          content={`[${reminder.title}](${reminder.deepLink})`}
          shortcut={Keyboard.Shortcut.Common.CopyName}
        />
        <Action.CopyToClipboard title="Copy Reminders Link" content={reminder.deepLink} />
        <Action.CopyToClipboard title="Copy RemCTL ID" content={String(reminder.id)} />
        {(reminder.links ?? []).map((link) => (
          <Action.OpenInBrowser key={link.url} title={`Open ${link.url}`} url={link.url} />
        ))}
      </ActionPanel.Section>

      <ActionPanel.Section>
        <Action.Push
          title="New Reminder"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<ReminderForm defaults={{ listId: reminder.listId, section: reminder.section }} />}
        />
        {props.onToggleCompleted ? (
          <Action
            title={props.showingCompleted ? "Hide Completed" : "Show Completed"}
            icon={props.showingCompleted ? Icon.EyeDisabled : Icon.Eye}
            shortcut={{ modifiers: ["cmd", "shift"], key: "h" }}
            onAction={props.onToggleCompleted}
          />
        ) : null}
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={props.onRefresh}
        />
      </ActionPanel.Section>

      <ActionPanel.Section>
        <Action
          title="Delete Reminder"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={() => deleteReminder(reminder)}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}

/** Ask Raycast AI for concrete next steps, then add them as subtasks. */
async function breakDown(reminder: Reminder) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Thinking of subtasks…" });
  try {
    const answer = await AI.ask(
      `Break this task into 3 to 6 short, concrete subtasks. Reply with one subtask per line, no numbering, no extra text.\n\nTask: ${reminder.title}${
        reminder.notes ? `\nNotes: ${reminder.notes}` : ""
      }`,
      { creativity: "low" },
    );
    const titles = answer
      .split("\n")
      .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim())
      .filter(Boolean)
      .slice(0, 8);
    toast.hide();
    if (titles.length) await addSubtasks(reminder, titles);
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "AI couldn't break this down";
    toast.message = error instanceof Error ? error.message : String(error);
  }
}
