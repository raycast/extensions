import { calendarTiles } from "../lib/tiles";
import { Action, ActionPanel, Clipboard, Icon, launchCommand, LaunchType, showHUD, Widget } from "@raycast/api";
import { getRomanDateOptions, formatCivilDate } from "../lib/preferences";
import { toRomanDate, today } from "../lib/roman-calendar";

export default function TodayWidget() {
  const r = toRomanDate(today(), getRomanDateOptions());
  const abbreviated = r.abbreviated + " " + r.yearAbbreviated;
  const tiles = calendarTiles(r, formatCivilDate(r.civil, false, r.options.translationLanguage));
  return (
    <Widget.List
      isLoading={false}
      layout="tiles"
      actions={
        <ActionPanel>
          <Action title="Copy Roman Date" icon={Icon.Clipboard} onAction={() => Clipboard.copy(abbreviated)} />
          <Action title="Copy Full Latin Date" icon={Icon.Book} onAction={() => Clipboard.copy(r.full.join("\n"))} />
          <Action
            title="Open Month"
            icon={Icon.Calendar}
            onAction={() =>
              launchCommand({ name: "calendar", type: LaunchType.UserInitiated }).catch(() =>
                showHUD("Could not open the command"),
              )
            }
          />
          <Action
            title="Convert Another Date"
            icon={Icon.Calendar}
            onAction={() =>
              launchCommand({ name: "convert-to-roman", type: LaunchType.UserInitiated }).catch(() =>
                showHUD("Could not open the command"),
              )
            }
          />
        </ActionPanel>
      }
    >
      {tiles.map(({ copy, icon, ...tile }) => (
        <Widget.List.Item
          key={tile.id}
          {...tile}
          icon={icon === "book" ? Icon.Book : icon === "calendar" ? Icon.Calendar : icon}
          actions={
            <ActionPanel>
              <Action
                title={tile.id === "latin" ? "Copy Full Latin Date" : "Copy Date"}
                icon={Icon.Clipboard}
                onAction={() => Clipboard.copy(copy)}
              />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState title="Roman Date" subtitle="Unable to calculate date" />
    </Widget.List>
  );
}
