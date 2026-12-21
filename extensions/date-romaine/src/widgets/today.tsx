import { calendarTiles } from "../lib/tiles";
import { Action, ActionPanel, Clipboard, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { getRomanDateOptions, t, formatCivilDate } from "../lib/preferences";
import { toRomanDate, today } from "../lib/roman-calendar";

export default function TodayWidget() {
  const r = toRomanDate(today(), getRomanDateOptions());
  const abbreviated = r.abbreviated + " " + r.yearAbbreviated;
  const tiles = calendarTiles(r, formatCivilDate(r.civil));
  return (
    <Widget.List
      isLoading={false}
      layout="tiles"
      actions={
        <ActionPanel>
          <Action
            title={t("Copy Roman Date", "Copier la date romaine")}
            icon={Icon.Clipboard}
            onAction={() => Clipboard.copy(abbreviated)}
          />
          <Action
            title={t("Copy Full Latin Date", "Copier le latin complet")}
            icon={Icon.Book}
            onAction={() => Clipboard.copy(r.full.join("\n"))}
          />
          <Action
            title={t("Open Month", "Ouvrir le mois")}
            icon={Icon.Calendar}
            onAction={() => launchCommand({ name: "calendar", type: LaunchType.UserInitiated })}
          />
          <Action
            title={t("Convert Another Date", "Convertir une autre date")}
            icon={Icon.Calendar}
            onAction={() => launchCommand({ name: "convert-to-roman", type: LaunchType.UserInitiated })}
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
                title={
                  tile.id === "latin"
                    ? t("Copy Full Latin Date", "Copier le latin complet")
                    : t("Copy Date", "Copier la date")
                }
                icon={Icon.Clipboard}
                onAction={() => Clipboard.copy(copy)}
              />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={t("Roman Date", "Date romaine")}
        subtitle={t("Unable to calculate date", "Calcul impossible")}
      />
    </Widget.List>
  );
}
