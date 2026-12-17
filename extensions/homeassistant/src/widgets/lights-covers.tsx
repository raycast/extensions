import { EntityPickerSubmenu, pickStates, useWidgetSelection } from "@components/widget/selection";
import { getLightCurrentBrightnessPercentage } from "@components/light/utils";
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
import { capitalizeFirstLetter, getFriendlyName } from "@lib/utils";
import { Action, ActionPanel, Alert, confirmAlert, Icon, Widget } from "@raycast/api";

const ACTIVE_STATES = ["on", "open", "opening", "closing"];
// CoverEntityFeature.OPEN | CoverEntityFeature.CLOSE
const COVER_FEATURE_OPEN_CLOSE = 3;
// covers which give access to a building, a click on the card must not move them right away
const PROTECTED_COVERS = ["door", "garage", "gate"];

async function toggle(state: State) {
  if (state.entity_id.startsWith("light.")) {
    await ha.toggleLight(state.entity_id);
    return;
  }
  if (PROTECTED_COVERS.includes(state.attributes.device_class)) {
    const confirmed = await confirmAlert({
      title: `Toggle ${getFriendlyName(state)}?`,
      primaryAction: { title: "Toggle", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      return;
    }
  }
  await ha.toggleCover(state.entity_id);
}

function canToggle(state: State): boolean {
  if (state.state === "unavailable") {
    return false;
  }
  if (state.entity_id.startsWith("light.")) {
    return true;
  }
  return (state.attributes.supported_features & COVER_FEATURE_OPEN_CLOSE) === COVER_FEATURE_OPEN_CLOSE;
}

function stateText(state: State): string {
  const position = state.attributes.current_position;
  if (typeof position === "number" && position > 0 && position < 100) {
    return `${position}%`;
  }
  const brightness = state.state === "on" ? getLightCurrentBrightnessPercentage(state) : undefined;
  return brightness !== undefined ? `${brightness}%` : (capitalizeFirstLetter(state.state) ?? state.state);
}

export default function LightsCoversWidget() {
  const { states, error, isLoading } = useWidgetDomainStates("light", "cover");
  // lights which are on and open covers first, narrow cards show only a few items
  const [selected, setSelected] = useWidgetSelection("lights-covers");
  const entities = pickStates(states, ["light.*", "cover.*"], selected).sort(
    (a, b) => Number(ACTIVE_STATES.includes(b.state)) - Number(ACTIVE_STATES.includes(a.state)),
  );
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <OpenCommandAction name="lights" title="Show All Lights" />
          <OpenCommandAction name="covers" title="Show All Covers" />
          <EntityPickerSubmenu
            multiple
            title="Choose Lights and Covers"
            candidates={states?.filter((s) => s.entity_id.startsWith("light.") || s.entity_id.startsWith("cover."))}
            selected={selected}
            onChange={setSelected}
          />
        </ActionPanel>
      }
    >
      <WidgetEmptyState error={error} title="No lights or covers" />
      {entities.map((s) => (
        <Widget.List.Item
          key={s.entity_id}
          id={s.entity_id}
          title={getFriendlyName(s)}
          icon={getIcon(s)}
          accessories={[{ text: stateText(s) }]}
          actions={
            <ActionPanel>
              {canToggle(s) && <Action title="Toggle" icon={Icon.Power} onAction={() => toggle(s)} />}
              <OpenInHomeAssistantAction path={historyPath(s)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
