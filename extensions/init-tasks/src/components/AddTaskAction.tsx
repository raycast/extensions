import { Action, Icon, Keyboard, launchCommand, LaunchType } from "@raycast/api";

export default function AddTaskAction() {
  return (
    <Action
      title="Add Task"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      onAction={() => launchCommand({ name: "add-task", type: LaunchType.UserInitiated })}
    />
  );
}
