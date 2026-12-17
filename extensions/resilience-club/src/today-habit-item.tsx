import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { ReactNode } from "react";
import { formatTime } from "./dates";
import { getDetailMarkdown } from "./details";
import { withEmoji } from "./emojis";
import { toDisplayName } from "./names";
import { getWebUrl } from "./urls";

export default function TodayHabitItem(props: {
  dayKey: string;
  detailAction: ReactNode;
  habit: Habit;
  onToggle: () => void;
  sharedActions: ReactNode;
}) {
  const { habit } = props;
  const completed = habit.history[props.dayKey].completed;
  const time = habit.timeActive && habit.time ? formatTime(habit.time) : undefined;

  return (
    <List.Item
      accessories={time ? [{ icon: Icon.Clock, text: time }] : []}
      actions={
        <ActionPanel>
          <Action
            icon={completed ? Icon.Circle : Icon.CheckCircle}
            onAction={props.onToggle}
            title={completed ? "Uncheck Habit" : "Complete Habit"}
          />
          <Action.OpenInBrowser
            icon={Icon.Globe}
            shortcut={Keyboard.Shortcut.Common.Open}
            title="Open Habits"
            url={getWebUrl("/habits")}
          />
          {props.detailAction}
          {props.sharedActions}
        </ActionPanel>
      }
      detail={
        <List.Item.Detail
          markdown={getDetailMarkdown(habit)}
          metadata={
            <List.Item.Detail.Metadata>
              <List.Item.Detail.Metadata.Label
                icon={completed ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
                text={completed ? "Done" : "To do"}
                title="Today"
              />
              {time && <List.Item.Detail.Metadata.Label text={time} title="Time" />}
            </List.Item.Detail.Metadata>
          }
        />
      }
      icon={completed ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
      title={toDisplayName(withEmoji(habit))}
    />
  );
}
