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
import { Action, ActionPanel, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";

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

/** A submenu which marks the current value, like the dropdowns of the Home Assistant climate dialog */
function OptionsSubmenu(props: {
  title: string;
  icon: Icon;
  options: string[];
  current: string | undefined;
  label?: (option: string) => string;
  onSelect: (option: string) => Promise<unknown>;
}) {
  if (props.options.length === 0) {
    return null;
  }
  return (
    <ActionPanel.Submenu title={props.title} icon={props.icon}>
      {props.options.map((option) => (
        <Action
          key={option}
          title={(props.label ?? climateLabel)(option)}
          icon={option === props.current ? Icon.CheckCircle : Icon.Circle}
          onAction={async () => {
            await props.onSelect(option);
          }}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

function ClimateItemActions({ state }: { state: State }) {
  const entityID = state.entity_id;
  const { attributes } = state;
  const target: number | undefined = attributes.temperature;
  // a device which is turned off keeps its target temperature, but changing it has no effect
  const temperatures = state.state === "off" ? [] : climateTemperatures(state);
  const higher = target === undefined ? undefined : temperatures.find((t) => t > target);
  const lower = target === undefined ? undefined : temperatures.findLast((t) => t < target);
  return (
    <ActionPanel>
      <Action
        title="Show Controls"
        icon={Icon.Gear}
        onAction={() =>
          launchCommand({ name: "climate-control", type: LaunchType.UserInitiated, context: { entityId: entityID } })
        }
      />
      <OptionsSubmenu
        title="Set Temperature"
        icon={Icon.Temperature}
        options={temperatures.map(String)}
        current={String(target)}
        label={(t) => climateTemperature(state, Number(t))}
        onSelect={(t) => ha.setClimateTemperature(entityID, Number(t))}
      />
      <OptionsSubmenu
        title="Set Operation Mode"
        icon={Icon.Gear}
        options={climateOptions(attributes.hvac_modes)}
        current={state.state}
        onSelect={(mode) => ha.setClimateOperationMode(entityID, mode)}
      />
      <OptionsSubmenu
        title="Set Preset"
        icon={Icon.List}
        options={climateOptions(attributes.preset_modes)}
        current={attributes.preset_mode}
        onSelect={(preset) => ha.setClimatePreset(entityID, preset)}
      />
      <OptionsSubmenu
        title="Set Fan Mode"
        icon={Icon.Wind}
        options={climateOptions(attributes.fan_modes)}
        current={attributes.fan_mode}
        onSelect={(mode) => ha.setClimateFanMode(entityID, mode)}
      />
      <OptionsSubmenu
        title="Set Swing Mode"
        icon={Icon.ArrowsExpand}
        options={climateOptions(attributes.swing_modes)}
        current={attributes.swing_mode}
        onSelect={(mode) => ha.setClimateSwingMode(entityID, mode)}
      />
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
      <OpenInHomeAssistantAction path={historyPath(state)} />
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
