import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { DisplayInfo } from "../types";
import { formatDisplayTitle, getDisplayIcon, listDisplays } from "../utils";

// One row per display, with only the values the helper reported.
function displayRow(info: DisplayInfo) {
  const { width, height, scale, refreshRate } = info.currentMode;
  const accessories: Widget.Accessory[] = [];
  if (scale) accessories.push({ text: `${scale}x`, tooltip: scale > 1 ? "HiDPI" : "Not HiDPI" });
  if (refreshRate > 0) accessories.push({ text: `${refreshRate}Hz` });
  return {
    id: String(info.display.id),
    title: formatDisplayTitle(info),
    subtitle: `${width} x ${height}`,
    icon: getDisplayIcon(info.display.kind),
    accessories,
  };
}

export default function Displays() {
  const { data, isLoading, error, revalidate } = useCachedPromise(async () => (await listDisplays(10_000)) ?? [], [], {
    onError: () => {},
  });
  const rows = error ? [] : (data ?? []).slice(0, 12).map(displayRow);

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="Open Change Display Mode"
            icon={Icon.Monitor}
            onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
          />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? "Couldn't read displays" : "No displays found"}
        subtitle={error ? "Refresh to try again" : undefined}
      />
      {rows.map((row) => (
        <Widget.List.Item key={row.id} {...row} />
      ))}
    </Widget.List>
  );
}
