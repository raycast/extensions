import { climateLabel, climateOptions, climateTemperature, climateTemperatures } from "@components/climate/utils";
import { useVisibleHAStates } from "@components/hooks";
import { getIcon } from "@components/state/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Icon, LaunchProps, List } from "@raycast/api";

function OptionsSection(props: {
  title: string;
  options: string[];
  current: string | undefined;
  label?: (option: string) => string;
  onSelect: (option: string) => Promise<unknown>;
}) {
  return (
    <List.Section title={props.title}>
      {props.options.map((option) => {
        const title = (props.label ?? climateLabel)(option);
        return (
          <List.Item
            key={option}
            title={title}
            keywords={[props.title]}
            icon={option === props.current ? Icon.CheckCircle : Icon.Circle}
            actions={
              <ActionPanel>
                <Action
                  title={`${props.title}: ${title}`}
                  icon={Icon.Check}
                  onAction={async () => {
                    await props.onSelect(option);
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List.Section>
  );
}

/** The controls of the Home Assistant climate dialog for one device */
function ClimateControls({ state }: { state: State }) {
  const entityID = state.entity_id;
  const { attributes } = state;
  const target: number | undefined = attributes.temperature;
  // a device which is turned off keeps its target temperature, but changing it has no effect
  const temperatures = state.state === "off" ? [] : climateTemperatures(state);
  const higher = target === undefined ? undefined : temperatures.find((t) => t > target);
  const lower = target === undefined ? undefined : temperatures.findLast((t) => t < target);

  const step = (title: string, value: number | undefined, icon: Icon) =>
    value !== undefined && (
      <List.Item
        title={`${title} to ${climateTemperature(state, value)}`}
        icon={icon}
        actions={
          <ActionPanel>
            <Action
              title={`${title} Temperature`}
              icon={icon}
              onAction={async () => {
                await ha.setClimateTemperature(entityID, value);
              }}
            />
          </ActionPanel>
        }
      />
    );

  return (
    <>
      <List.Section title={getFriendlyName(state)}>
        <List.Item
          title={`Current ${climateTemperature(state, attributes.current_temperature)}`}
          subtitle={target === undefined ? undefined : `Target ${climateTemperature(state, target)}`}
          icon={getIcon(state)}
          accessories={[{ text: climateLabel(state.state) }]}
        />
        {step("Increase", higher, Icon.Plus)}
        {step("Decrease", lower, Icon.Minus)}
      </List.Section>
      <OptionsSection
        title="Operation Mode"
        options={climateOptions(attributes.hvac_modes)}
        current={state.state}
        onSelect={(mode) => ha.setClimateOperationMode(entityID, mode)}
      />
      <OptionsSection
        title="Preset"
        options={climateOptions(attributes.preset_modes)}
        current={attributes.preset_mode}
        onSelect={(preset) => ha.setClimatePreset(entityID, preset)}
      />
      <OptionsSection
        title="Fan Mode"
        options={climateOptions(attributes.fan_modes)}
        current={attributes.fan_mode}
        onSelect={(mode) => ha.setClimateFanMode(entityID, mode)}
      />
      <OptionsSection
        title="Swing Mode"
        options={climateOptions(attributes.swing_modes)}
        current={attributes.swing_mode}
        onSelect={(mode) => ha.setClimateSwingMode(entityID, mode)}
      />
      <OptionsSection
        title="Set Temperature"
        options={temperatures.map(String)}
        current={String(target)}
        label={(t) => climateTemperature(state, Number(t))}
        onSelect={(t) => ha.setClimateTemperature(entityID, Number(t))}
      />
    </>
  );
}

export default function ClimateControlCommand(props: LaunchProps<{ launchContext?: { entityId?: string } }>) {
  const entityId = props.launchContext?.entityId;
  const { states, error, isLoading } = useVisibleHAStates();
  const climates = states?.filter((s) => s.entity_id.startsWith("climate."));
  const selected = climates?.find((s) => s.entity_id === entityId);
  return (
    <List isLoading={isLoading}>
      {error && <List.EmptyView title="Can't reach Home Assistant" description={error.message} />}
      {selected ? (
        <ClimateControls state={selected} />
      ) : (
        climates?.map((s) => (
          <List.Item
            key={s.entity_id}
            title={getFriendlyName(s)}
            icon={getIcon(s)}
            accessories={[{ text: climateLabel(s.state) }]}
            actions={
              <ActionPanel>
                <Action.Push title="Show Controls" icon={Icon.Gear} target={<ClimateDevice entityId={s.entity_id} />} />
              </ActionPanel>
            }
          />
        ))
      )}
    </List>
  );
}

function ClimateDevice({ entityId }: { entityId: string }) {
  const { states, isLoading } = useVisibleHAStates();
  const state = states?.find((s) => s.entity_id === entityId);
  return <List isLoading={isLoading}>{state && <ClimateControls state={state} />}</List>;
}
