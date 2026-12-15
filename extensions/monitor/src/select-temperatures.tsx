import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  Sensor,
  formatTemperature,
  getSelection,
  readSensors,
  setSelection,
} from "./lib/sensors";

export default function SelectTemperatures() {
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getSelection().then((ids) => !cancelled && setSelected(ids));

    async function refresh() {
      try {
        const next = await readSensors();
        if (!cancelled) setSensors(next);
      } catch (e) {
        showToast({
          style: Toast.Style.Failure,
          title: "Couldn't read sensors",
          message: String(e),
        });
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  async function update(ids: string[]) {
    setSelected(ids);
    await setSelection(ids);
  }

  const toggle = (id: string) =>
    update(
      selected.includes(id)
        ? selected.filter((s) => s !== id)
        : [...selected, id],
    );
  const groups = [...new Set(sensors.map((s) => s.group))];

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter sensors…">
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
                        title="Show All Sensors"
                        icon={Icon.CheckCircle}
                        shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                        onAction={() => update(sensors.map((s) => s.id))}
                      />
                      <Action
                        title="Clear Selection"
                        icon={Icon.XMarkCircle}
                        shortcut={{
                          modifiers: ["cmd", "shift"],
                          key: "backspace",
                        }}
                        onAction={() => update([])}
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
