import { climateDial } from "@components/climate/dial";
import { climateLabel, climateOptions, climateTemperature, climateTemperatures } from "@components/climate/utils";
import { getIcon } from "@components/state/utils";
import { useWidgetDomainStates } from "@components/widget/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { getErrorMessage, getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Detail, getPreferenceValues, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { useEffect, useState } from "react";

function usesPlainArrows() {
  return getPreferenceValues<Preferences.ClimateControl>().temperatureKeys === "arrows";
}

function commandShortcut(key: Keyboard.KeyEquivalent, ...more: Keyboard.KeyModifier[]): Keyboard.Shortcut {
  return { macOS: { modifiers: ["cmd", ...more], key }, Windows: { modifiers: ["ctrl", ...more], key } };
}

function shortcut(key: Keyboard.KeyEquivalent): Keyboard.Shortcut {
  return usesPlainArrows() ? { modifiers: [], key } : commandShortcut(key);
}

/** An action has a single shortcut, so each pair of arrow keys needs its own actions */
function StepActions(props: {
  higher: number | undefined;
  lower: number | undefined;
  raise: Keyboard.KeyEquivalent;
  lowerKey: Keyboard.KeyEquivalent;
  onChange: (value: number) => void;
}) {
  const { higher, lower } = props;
  return (
    <>
      {higher !== undefined && (
        <Action
          title="Increase Temperature"
          icon={Icon.Plus}
          shortcut={shortcut(props.raise)}
          onAction={() => props.onChange(higher)}
        />
      )}
      {lower !== undefined && (
        <Action
          title="Decrease Temperature"
          icon={Icon.Minus}
          shortcut={shortcut(props.lowerKey)}
          onAction={() => props.onChange(lower)}
        />
      )}
    </>
  );
}

function OptionsSubmenu(props: {
  title: string;
  icon: Icon;
  shortcut: Keyboard.Shortcut;
  options: string[];
  current: string | undefined;
  onSelect: (option: string) => Promise<unknown>;
}) {
  if (props.options.length === 0) {
    return null;
  }
  return (
    <ActionPanel.Submenu title={props.title} icon={props.icon} shortcut={props.shortcut}>
      {props.options.map((option) => (
        <Action
          key={option}
          title={climateLabel(option)}
          icon={option === props.current ? Icon.CheckCircle : Icon.Circle}
          onAction={async () => {
            await props.onSelect(option);
          }}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

/**
 * The Home Assistant climate dialog for one device. The target temperature is adjusted with the
 * keyboard and nothing is sent to the device before it is confirmed.
 */
function ClimateDialog(props: { state: State; isLoading: boolean; navigationTitle?: string }) {
  const { state, isLoading } = props;
  const entityID = state.entity_id;
  const { attributes } = state;
  const target: number | undefined = attributes.temperature;
  const [draft, setDraft] = useState<number>();
  // a new target from Home Assistant, confirmed here or set elsewhere, replaces the draft
  useEffect(() => setDraft(undefined), [target]);

  // a device which is turned off keeps its target temperature, but changing it has no effect
  const temperatures = state.state === "off" ? [] : climateTemperatures(state);
  const value = draft ?? target;
  const higher = value === undefined ? undefined : temperatures.find((t) => t > value);
  const lower = value === undefined ? undefined : temperatures.findLast((t) => t < value);
  const isChanged = draft !== undefined && draft !== target;
  const note = isChanged
    ? "Press ↵ to set"
    : temperatures.length > 0
      ? `${usesPlainArrows() ? "" : process.platform === "win32" ? "Ctrl + " : "⌘ + "}Arrow keys to adjust`
      : undefined;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={props.navigationTitle}
      markdown={climateDial(state, value, note)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Device" text={getFriendlyName(state)} />
          <Detail.Metadata.Label title="Operation Mode" text={climateLabel(state.state)} />
          {attributes.preset_mode && (
            <Detail.Metadata.Label title="Preset" text={climateLabel(attributes.preset_mode)} />
          )}
          {attributes.fan_mode && <Detail.Metadata.Label title="Fan Mode" text={climateLabel(attributes.fan_mode)} />}
          {attributes.swing_mode && (
            <Detail.Metadata.Label title="Swing Mode" text={climateLabel(attributes.swing_mode)} />
          )}
          {attributes.current_humidity !== undefined && (
            <Detail.Metadata.Label title="Humidity" text={`${attributes.current_humidity}%`} />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          {temperatures.length > 0 && (
            <ActionPanel.Section>
              {/* always first, so that ↵ never changes the temperature by accident */}
              <Action
                title={isChanged ? `Set ${climateTemperature(state, draft)}` : "Set Temperature"}
                icon={Icon.Check}
                onAction={async () => {
                  if (isChanged) {
                    await ha.setClimateTemperature(entityID, draft);
                  }
                }}
              />
              <StepActions higher={higher} lower={lower} raise="arrowUp" lowerKey="arrowDown" onChange={setDraft} />
            </ActionPanel.Section>
          )}
          <OptionsSubmenu
            title="Set Operation Mode"
            icon={Icon.Gear}
            shortcut={commandShortcut("m")}
            options={climateOptions(attributes.hvac_modes)}
            current={state.state}
            onSelect={(mode) => ha.setClimateOperationMode(entityID, mode)}
          />
          <OptionsSubmenu
            title="Set Preset"
            icon={Icon.List}
            shortcut={commandShortcut("p")}
            options={climateOptions(attributes.preset_modes)}
            current={attributes.preset_mode}
            onSelect={(preset) => ha.setClimatePreset(entityID, preset)}
          />
          <OptionsSubmenu
            title="Set Fan Mode"
            icon={Icon.Wind}
            shortcut={commandShortcut("f", "shift")}
            options={climateOptions(attributes.fan_modes)}
            current={attributes.fan_mode}
            onSelect={(mode) => ha.setClimateFanMode(entityID, mode)}
          />
          <OptionsSubmenu
            title="Set Swing Mode"
            icon={Icon.ArrowsExpand}
            shortcut={commandShortcut("s")}
            options={climateOptions(attributes.swing_modes)}
            current={attributes.swing_mode}
            onSelect={(mode) => ha.setClimateSwingMode(entityID, mode)}
          />
          <Action.OpenInBrowser
            title="Open in Home Assistant"
            shortcut={commandShortcut("o")}
            url={ha.navigateUrl(`?more-info-entity-id=${entityID}`)}
          />
          {/* the second pair of arrow keys comes last, to keep the top of the menu short */}
          {temperatures.length > 0 && (
            <ActionPanel.Section>
              <StepActions higher={higher} lower={lower} raise="arrowRight" lowerKey="arrowLeft" onChange={setDraft} />
            </ActionPanel.Section>
          )}
        </ActionPanel>
      }
    />
  );
}

function ClimateDevice({ entityId }: { entityId: string }) {
  const { states, isLoading } = useWidgetDomainStates("climate");
  const state = states?.find((s) => s.entity_id === entityId);
  if (!state) {
    return <Detail isLoading={isLoading} />;
  }
  return <ClimateDialog state={state} isLoading={isLoading} navigationTitle={getFriendlyName(state)} />;
}

export default function ClimateControlCommand(props: LaunchProps<{ launchContext?: { entityId?: string } }>) {
  const entityId = props.launchContext?.entityId;
  const { states: climates, error, isLoading } = useWidgetDomainStates("climate");
  if (entityId && !error) {
    const selected = climates?.find((s) => s.entity_id === entityId);
    return selected ? <ClimateDialog state={selected} isLoading={isLoading} /> : <Detail isLoading={isLoading} />;
  }
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search climate devices">
      {error ? <List.EmptyView title="Can't reach Home Assistant" description={getErrorMessage(error)} /> : null}
      {climates?.map((s) => (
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
      ))}
    </List>
  );
}
