import { Action, ActionPanel, Color, Icon, List, openExtensionPreferences } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo } from "react";
import { DateFormat } from "./api/dateMarkers";
import { convertAllDates } from "./api/tasks.service";
import { getTaskRoot, getTaskSettings } from "./api/taskSettings";
import { convertAllTaskDates, FORMAT_NAMES, plural } from "./components/tasks/convertDates";
import { LoadErrorView } from "./components/tasks/LoadErrorView";

const FORMATS: { format: DateFormat; example: string }[] = [
  { format: "dataview", example: "[due:: 2026-12-15]" },
  { format: "emoji", example: "📅 2026-12-15" },
];

/** Converts every task's dates to one format, either way, whatever the Date Format preference. */
export default function ConvertTaskDatesCommand() {
  const settings = useMemo(() => getTaskSettings(), []);
  const { data, isLoading, error, revalidate } = usePromise(async () => {
    const root = await getTaskRoot(settings);
    // A dry run to each format counts the tasks still in the other one.
    const [toDataview, toEmoji] = await Promise.all([
      convertAllDates(root.path, "dataview", settings.excludedFolders, true),
      convertAllDates(root.path, "emoji", settings.excludedFolders, true),
    ]);
    return { root, counts: { dataview: toDataview, emoji: toEmoji } };
  });
  const reload = async () => {
    await revalidate();
  };

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter date formats">
      {error ? (
        <LoadErrorView error={error} onRetry={revalidate} />
      ) : (
        data &&
        FORMATS.map(({ format, example }) => {
          const name = FORMAT_NAMES[format];
          const { tasks, notes } = data.counts[format];
          return (
            <List.Item
              key={format}
              icon={Icon.Calendar}
              title={`Convert to ${name}`}
              subtitle={example}
              accessories={[
                ...(format === settings.dateFormat ? [{ tag: { value: "Date Format", color: Color.Blue } }] : []),
                { text: tasks ? `${plural(tasks, "task")} in ${plural(notes, "note")}` : "Nothing to convert" },
              ]}
              actions={
                <ActionPanel>
                  <Action
                    title={`Convert to ${name}`}
                    icon={Icon.Calendar}
                    onAction={() => convertAllTaskDates(data.root, settings, reload, format)}
                  />
                  <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                </ActionPanel>
              }
            />
          );
        })
      )}
    </List>
  );
}
