import { createDeviceRow } from "./device-row";
import type { CardAction, FeatureRow, RowsCard } from "./card-model";

function orderCardActions(featureRows: FeatureRow[], refreshPodsStatusOrSettingsAction: CardAction): CardAction[] {
  const cardActions: CardAction[] = [featureRows[0].actions[0]];
  const canToggleConversationAwareness = featureRows.some((row) =>
    row.actions.includes("toggle-conversation-awareness"),
  );
  if (canToggleConversationAwareness && !cardActions.includes("toggle-conversation-awareness")) {
    cardActions.push("toggle-conversation-awareness");
  }
  if (!cardActions.includes(refreshPodsStatusOrSettingsAction)) cardActions.push(refreshPodsStatusOrSettingsAction);
  cardActions.push("open-bluetooth-settings");
  return cardActions;
}

export function createRowsCard(
  chosenDeviceName: string | null,
  featureRows: FeatureRow[],
  refreshPodsStatusOrSettingsAction: CardAction,
): RowsCard {
  return {
    kind: "rows",
    deviceRow: createDeviceRow(chosenDeviceName, refreshPodsStatusOrSettingsAction),
    featureRows,
    actions: orderCardActions(featureRows, refreshPodsStatusOrSettingsAction),
  };
}
