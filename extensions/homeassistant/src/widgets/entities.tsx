import { pickStates, useWidgetSelection } from "@components/widget/selection";
import {
  historyPath,
  OpenCommandAction,
  OpenInHomeAssistantAction,
  useWidgetStates,
  WidgetEmptyState,
} from "@components/widget/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { capitalizeFirstLetter, getFriendlyName, getStateTooltip } from "@lib/utils";
import { Action, ActionPanel, getPreferenceValues, Icon, Widget } from "@raycast/api";

const TOGGLE_DOMAINS = ["fan", "input_boolean", "light", "switch"];

function entityValue(state: State): string {
  const unit = state.attributes.unit_of_measurement;
  if (unit) {
    return `${state.state} ${unit}`;
  }
  return capitalizeFirstLetter(state.state.replaceAll("_", " ")) ?? state.state;
}

export default function EntitiesWidget() {
  const [selected] = useWidgetSelection("entities");
  const patterns = getPreferenceValues<Preferences.Widgets.Entities>().includedEntities?.trim();
  const isConfigured = selected.length > 0 || !!patterns;
  const { states, error, isLoading } = useWidgetStates(
    selected.join(),
    (s) => isConfigured && pickStates([s], ["*"], selected).length > 0,
  );
  const entities = isConfigured ? pickStates(states, ["*"], selected) : [];
  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <OpenCommandAction name="widget-entities" title="Choose Entities" />
          <OpenInHomeAssistantAction path="" />
        </ActionPanel>
      }
    >
      <WidgetEmptyState
        error={error}
        title={isConfigured ? "No matching entities" : "No entities chosen"}
        subtitle="Press Enter to choose entities"
      />
      {entities.slice(0, 12).map((s) => (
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
