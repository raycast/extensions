import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchType,
  Widget,
  launchCommand,
} from "@raycast/api";
import { useNutritionSnapshot } from "../widget-sources";
import { widgetNotice } from "../widget-presentation";

const metrics = [
  { key: "energyKcal", title: "Calories", unit: "kcal" },
  { key: "proteinG", title: "Protein", unit: "g" },
  { key: "carbsG", title: "Carbs", unit: "g" },
  { key: "fatG", title: "Fat", unit: "g" },
] as const;

function hasValue(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function formatValue(value: number, unit: string) {
  return `${value.toLocaleString(undefined, { maximumFractionDigits: 0 })} ${unit}`;
}

export default function Nutrition() {
  const state = useNutritionSnapshot();
  const day = state.value?.day;
  const notice = widgetNotice(state);
  const hasNutrition = metrics.some(
    ({ key }) =>
      (day?.logged && hasValue(day.totals[key])) ||
      hasValue(day?.target?.values[key]),
  );
  return (
    <Widget.Stats
      isLoading={state.isLoading}
      actions={
        <ActionPanel>
          {state.signedOut ? (
            <Action
              title="Sign in to Shape Calendar"
              icon={Icon.Person}
              onAction={() =>
                launchCommand({
                  name: "training-status",
                  type: LaunchType.UserInitiated,
                })
              }
            />
          ) : (
            <Action.OpenInBrowser
              title="Open Nutrition in Shape"
              url="https://shapecalendar.com/today"
            />
          )}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={state.revalidate}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title="Nutrition"
        subtitle={notice ?? "No calories or macros logged today"}
      />
      {hasNutrition &&
        metrics.map((metric) => {
          // Targets are plans, never evidence that anything has been eaten.
          const value = day?.logged ? day.totals[metric.key] : undefined;
          const target = day?.target?.values[metric.key];
          const logged = hasValue(value);
          const tooltip = [
            notice,
            logged
              ? `Logged today: ${formatValue(value, metric.unit)}`
              : "Not logged today",
            hasValue(target)
              ? `Target: ${formatValue(target, metric.unit)}`
              : undefined,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <Widget.Stats.Item
              key={metric.key}
              title={metric.title}
              value={logged ? formatValue(value, metric.unit) : "—"}
              isStale={Boolean(state.error)}
              tooltip={tooltip}
            />
          );
        })}
    </Widget.Stats>
  );
}
