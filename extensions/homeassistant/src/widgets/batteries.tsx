import { EntityPickerSubmenu, pickStates, useWidgetSelection } from "@components/widget/selection";
import { filterBatteries, getBatteryIconFromState, sortBatteries } from "@components/battery/utils";
import {
  historyPath,
  OpenCommandAction,
  OpenInHomeAssistantAction,
  useWidgetDomainStates,
  WidgetEmptyState,
} from "@components/widget/utils";
import { getFriendlyName, getStateTooltip } from "@lib/utils";
import { ActionPanel, Color, Widget } from "@raycast/api";

function levelColor(level: number) {
  if (level <= 20) {
    return Color.Red;
  }
  return level <= 30 ? Color.Yellow : Color.Green;
}

export default function BatteriesWidget() {
  const { states, error, isLoading } = useWidgetDomainStates("sensor");
  const [selected, setSelected] = useWidgetSelection("batteries");
  const batteries = filterBatteries(pickStates(states, ["sensor.*"], selected))?.filter(
    (s) => !Number.isNaN(parseFloat(s.state)),
  );
  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction name="batteries" title="Show All Batteries" />
          <EntityPickerSubmenu
            multiple
            title="Choose Batteries"
            candidates={filterBatteries(states?.filter((s) => s.entity_id.startsWith("sensor.")))}
            selected={selected}
            onChange={setSelected}
          />
        </ActionPanel>
      }
    >
      <WidgetEmptyState error={error} title="No batteries" />
      {sortBatteries(batteries)
        ?.slice(0, 12)
        .map((s) => {
          const level = parseFloat(s.state);
          return (
            <Widget.Gauges.Item
              key={s.entity_id}
              id={s.entity_id}
              title={getFriendlyName(s)}
              value={`${Math.round(level)}%`}
              fraction={level / 100}
              color={levelColor(level)}
              icon={getBatteryIconFromState(s)}
              tooltip={getStateTooltip(s)}
              actions={
                <ActionPanel>
                  <OpenInHomeAssistantAction path={historyPath(s)} />
                </ActionPanel>
              }
            />
          );
        })}
    </Widget.Gauges>
  );
}
