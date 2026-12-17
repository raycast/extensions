import { EntityPickerSubmenu, pickStates, useWidgetSelection } from "@components/widget/selection";
import { climateLabel, climateOptions, climateTemperature, climateTemperatures } from "@components/climate/utils";
import { getIcon } from "@components/state/utils";
import {
  historyPath,
  OpenCommandAction,
  OpenInHomeAssistantAction,
  useWidgetDomainStates,
  WidgetEmptyState,
} from "@components/widget/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Icon, Widget } from "@raycast/api";

function temperatureSummary(state: State): string {
  const current = state.attributes.current_temperature;
  const target = state.attributes.temperature;
  const parts = [];
  if (typeof current === "number") {
    parts.push(climateTemperature(state, current));
  }
  if (typeof target === "number") {
    parts.push(climateTemperature(state, target));
  }
  return parts.join(" → ");
}

function ClimateItemActions({ state }: { state: State }) {
  const entityID = state.entity_id;
  const target: number | undefined = state.attributes.temperature;
  // a device which is turned off keeps its target temperature, but changing it has no effect
  const temperatures = state.state === "off" ? [] : climateTemperatures(state);
  const higher = target === undefined ? undefined : temperatures.find((t) => t > target);
  const lower = target === undefined ? undefined : temperatures.findLast((t) => t < target);
  const modes = climateOptions(state.attributes.hvac_modes);
  const presets = climateOptions(state.attributes.preset_modes);
  return (
    <ActionPanel>
      <OpenInHomeAssistantAction path={historyPath(state)} />
      {higher !== undefined && (
        <Action
          title={`Increase to ${climateTemperature(state, higher)}`}
          icon={Icon.Plus}
          onAction={async () => {
            await ha.setClimateTemperature(entityID, higher);
          }}
        />
      )}
      {lower !== undefined && (
        <Action
          title={`Decrease to ${climateTemperature(state, lower)}`}
          icon={Icon.Minus}
          onAction={async () => {
            await ha.setClimateTemperature(entityID, lower);
          }}
        />
      )}
      {modes.length > 0 && (
        <ActionPanel.Submenu title="Set Operation Mode" icon={Icon.Gear}>
          {modes.map((mode) => (
            <Action
              key={mode}
              title={climateLabel(mode)}
              onAction={async () => {
                await ha.setClimateOperationMode(entityID, mode);
              }}
            />
          ))}
        </ActionPanel.Submenu>
      )}
      {presets.length > 0 && (
        <ActionPanel.Submenu title="Set Preset" icon={Icon.List}>
          {presets.map((preset) => (
            <Action
              key={preset}
              title={climateLabel(preset)}
              onAction={async () => {
                await ha.setClimatePreset(entityID, preset);
              }}
            />
          ))}
        </ActionPanel.Submenu>
      )}
    </ActionPanel>
  );
}

export default function ClimateWidget() {
  const { states, error, isLoading } = useWidgetDomainStates("climate");
  const [selected, setSelected] = useWidgetSelection("climate");
  const climates = pickStates(states, ["climate.*"], selected);
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <OpenCommandAction name="climate" title="Show All Climate Devices" />
          <EntityPickerSubmenu
            multiple
            title="Choose Climate Devices"
            candidates={states?.filter((s) => s.entity_id.startsWith("climate."))}
            selected={selected}
            onChange={setSelected}
          />
        </ActionPanel>
      }
    >
      <WidgetEmptyState error={error} title="No climate devices" />
      {climates.map((s) => (
        <Widget.List.Item
          key={s.entity_id}
          id={s.entity_id}
          title={getFriendlyName(s)}
          subtitle={temperatureSummary(s)}
          icon={getIcon(s)}
          accessories={[{ text: climateLabel(s.state) }]}
          actions={<ClimateItemActions state={s} />}
        />
      ))}
    </Widget.List>
  );
}
