import {
  historyPath,
  OpenInHomeAssistantAction,
  selectStates,
  useWidgetStates,
  WidgetEmptyState,
} from "@components/widget/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { capitalizeFirstLetter, getFriendlyName, getStateTooltip } from "@lib/utils";
import { Action, ActionPanel, getPreferenceValues, Icon, openCommandPreferences, Widget } from "@raycast/api";

const TOGGLE_DOMAINS = ["fan", "input_boolean", "light", "switch"];

function entityValue(state: State): string {
  const unit = state.attributes.unit_of_measurement;
  if (unit) {
    return `${state.state} ${unit}`;
  }
  return capitalizeFirstLetter(state.state.replaceAll("_", " ")) ?? state.state;
}

export default function EntitiesWidget() {
  const isConfigured = !!getPreferenceValues<Preferences.Widgets.Entities>().includedEntities?.trim();
  const { states, error, isLoading } = useWidgetStates();
  const entities = isConfigured ? selectStates(states, ["*"]) : [];
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenInHomeAssistantAction path="" />
          <Action title="Choose Entities" icon={Icon.Gear} onAction={openCommandPreferences} />
        </ActionPanel>
      }
    >
      <WidgetEmptyState
        error={error}
        title={isConfigured ? "No matching entities" : "No entities chosen"}
        subtitle="Set the entity IDs in the widget settings"
      />
      {entities.map((s) => (
        <Widget.Stats.Item
          key={s.entity_id}
          id={s.entity_id}
          title={getFriendlyName(s)}
          value={entityValue(s)}
          tooltip={getStateTooltip(s)}
          isStale={s.state === "unavailable"}
          actions={
            <ActionPanel>
              <OpenInHomeAssistantAction path={historyPath(s)} />
              {TOGGLE_DOMAINS.includes(s.entity_id.split(".")[0]) && (
                <Action
                  title="Toggle"
                  icon={Icon.Power}
                  onAction={async () => {
                    await ha.callService("homeassistant", "toggle", { entity_id: s.entity_id });
                  }}
                />
              )}
              <Action.CopyToClipboard title="Copy State" content={s.state} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.Stats>
  );
}
