import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  showToast,
} from "@raycast/api";
import { useLocalStorage, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import {
  DEFAULT_SELECTION,
  MAX_TEMPERATURES,
  SELECTION_KEY,
  formatTemperature,
  readSensors,
} from "./lib/sensors";

const REFRESH_MS = 3000;

export default function SelectTemperatures() {
  const {
    data: sensors = [],
    isLoading: isLoadingSensors,
    error,
    revalidate,
  } = usePromise(readSensors);
  const {
    value: selected = DEFAULT_SELECTION,
    setValue: setSelected,
    isLoading: isLoadingSelection,
  } = useLocalStorage<string[]>(SELECTION_KEY, DEFAULT_SELECTION);

  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  // `setSelected` only updates the checkmarks once the selection is saved, and reports a failed save itself.
  async function toggle(id: string) {
    if (selected.includes(id)) {
      await setSelected(selected.filter((s) => s !== id));
      return;
    }
    if (selected.length >= MAX_TEMPERATURES) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Up to ${MAX_TEMPERATURES} sensors`,
        message:
          "A widget card shows at most 12 items, including CPU and Memory. Hide a sensor first.",
      });
      return;
    }
    await setSelected([...selected, id]);
  }

  const groups = [...new Set(sensors.map((s) => s.group))];

  return (
    <List
      isLoading={isLoadingSensors || isLoadingSelection}
      searchBarPlaceholder={`Filter sensors… (up to ${MAX_TEMPERATURES} shown in the widget)`}
    >
      {/* Not while the first read is running, so the list doesn't flash "No sensors found". */}
      {(error || !isLoadingSensors) && (
        <List.EmptyView
          icon={error ? Icon.Warning : Icon.Temperature}
          title={error ? "Couldn't read sensors" : "No sensors found"}
          description={
            error
              ? error.message
              : "This Mac doesn't report any temperature sensors."
          }
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      )}
      {groups.map((group) => (
        <List.Section key={group} title={group}>
          {sensors
            .filter((s) => s.group === group)
            .map((sensor) => {
              const isSelected = selected.includes(sensor.id);
              return (
                <List.Item
                  key={sensor.id}
                  title={sensor.name}
                  subtitle={
                    sensor.id.startsWith("agg:")
                      ? undefined
                      : sensor.id.replace(/^(smc|hid):/, "")
                  }
                  icon={
                    isSelected
                      ? { source: Icon.CheckCircle, tintColor: Color.Green }
                      : Icon.Circle
                  }
                  accessories={[
                    { text: formatTemperature(sensor.celsius, "celsius") },
                    { text: formatTemperature(sensor.celsius, "fahrenheit") },
                  ]}
                  actions={
                    <ActionPanel>
                      <Action
                        title={
                          isSelected ? "Hide from Widget" : "Show in Widget"
                        }
                        icon={isSelected ? Icon.EyeDisabled : Icon.Eye}
                        onAction={() => toggle(sensor.id)}
                      />
                      <Action
                        title="Reset to Defaults"
                        icon={Icon.ArrowClockwise}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                        onAction={() => setSelected(DEFAULT_SELECTION)}
                      />
                      <Action
                        title="Clear Selection"
                        icon={Icon.XMarkCircle}
                        shortcut={{
                          modifiers: ["cmd", "shift"],
                          key: "backspace",
                        }}
                        onAction={() => setSelected([])}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
        </List.Section>
      ))}
    </List>
  );
}
