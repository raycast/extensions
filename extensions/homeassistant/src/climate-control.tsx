import { climateLabel, climateOptions, climateTemperature, climateTemperatures } from "@components/climate/utils";
import { useVisibleHAStates } from "@components/hooks";
import { getIcon } from "@components/state/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Icon, LaunchProps, List } from "@raycast/api";
import { useEffect, useState } from "react";

function OptionsSection(props: {
  title: string;
  options: string[];
  current: string | undefined;
  onSelect: (option: string) => Promise<unknown>;
}) {
  return (
    <List.Section title={props.title}>
      {props.options.map((option) => {
        const title = climateLabel(option);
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

/**
 * Target temperature like the dial of the Home Assistant climate dialog: step up and down,
 * nothing is sent to the device before it is confirmed.
 */
function TemperatureSection({ state }: { state: State }) {
  const target: number | undefined = state.attributes.temperature;
  const [draft, setDraft] = useState<number>();
  // a new target from Home Assistant, confirmed here or set elsewhere, replaces the draft
  useEffect(() => setDraft(undefined), [target]);

  // a device which is turned off keeps its target temperature, but changing it has no effect
  const temperatures = state.state === "off" ? [] : climateTemperatures(state);
  const value = draft ?? target;
  const higher = value === undefined ? undefined : temperatures.find((t) => t > value);
  const lower = value === undefined ? undefined : temperatures.findLast((t) => t < value);
  const isChanged = draft !== undefined && draft !== target;
  const adjustable = value !== undefined && temperatures.length > 0;

  const increase = higher !== undefined && (
    <Action title="Increase Temperature" icon={Icon.Plus} onAction={() => setDraft(higher)} />
  );
  const decrease = lower !== undefined && (
    <Action title="Decrease Temperature" icon={Icon.Minus} onAction={() => setDraft(lower)} />
  );
  const confirm = isChanged && (
    <Action
      title={`Set ${climateTemperature(state, draft)}`}
      icon={Icon.Check}
      onAction={async () => {
        await ha.setClimateTemperature(state.entity_id, draft);
      }}
    />
  );

  return (
    <List.Section title={getFriendlyName(state)}>
      <List.Item
        id="current"
        title={`Current ${climateTemperature(state, state.attributes.current_temperature)}`}
        subtitle={
          value === undefined
            ? undefined
            : `Target ${climateTemperature(state, value)}${isChanged ? " (not set yet)" : ""}`
        }
        icon={getIcon(state)}
        accessories={[{ text: climateLabel(state.state) }]}
        actions={
          <ActionPanel>
            {confirm}
            {increase}
            {decrease}
          </ActionPanel>
        }
      />
      {adjustable && (
        <>
          <List.Item
            id="increase"
            title="Increase"
            icon={Icon.Plus}
            actions={
              <ActionPanel>
                {increase}
                {confirm}
                {decrease}
              </ActionPanel>
            }
          />
          <List.Item
            id="decrease"
            title="Decrease"
            icon={Icon.Minus}
            actions={
              <ActionPanel>
                {decrease}
                {confirm}
                {increase}
              </ActionPanel>
            }
          />
          <List.Item
            id="confirm"
            title={isChanged ? `Confirm ${climateTemperature(state, draft)}` : "Confirm"}
            subtitle={isChanged ? undefined : "Nothing changed"}
            icon={Icon.CheckCircle}
            actions={
              <ActionPanel>
                {confirm}
                {increase}
                {decrease}
              </ActionPanel>
            }
          />
        </>
      )}
    </List.Section>
  );
}

/** The controls of the Home Assistant climate dialog for one device */
function ClimateControls({ state }: { state: State }) {
  const entityID = state.entity_id;
  const { attributes } = state;

  return (
    <>
      <TemperatureSection key={entityID} state={state} />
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
