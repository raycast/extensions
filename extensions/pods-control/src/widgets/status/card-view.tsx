import { Action, ActionPanel, Color, Icon, Widget, type Image } from "@raycast/api";
import { memo } from "react";
import { CARD_ACTION_TITLES, runCardAction } from "./card-actions";
import type { Card, CardAction, EmptyCardRowId, FeatureRowId, RowEmphasis } from "./card-model";

const FEATURE_ROW_ICON_SOURCES: Record<FeatureRowId, Image.Asset> = {
  "listening-mode": "icons/listening-mode-silhouette.svg",
  "conversation-awareness": "icons/conversation-awareness-silhouette.svg",
};

const EMPTY_CARD_ROW_ICON_SOURCES: Record<EmptyCardRowId, Icon> = {
  device: Icon.Airpods,
  "bluetooth-settings": Icon.Bluetooth,
  "couldnt-read-status": Icon.Warning,
  "cli-not-installed": Icon.Warning,
  "refresh-pods-status-turned-off": Icon.Warning,
  "manage-cli": Icon.Terminal,
  "extension-settings": Icon.Gear,
};

const ROW_EMPHASIS_COLORS: Record<RowEmphasis, { iconTintColor: Color; textColor: Color }> = {
  primary: { iconTintColor: Color.SecondaryText, textColor: Color.PrimaryText },
  secondary: { iconTintColor: Color.SecondaryText, textColor: Color.SecondaryText },
  warning: { iconTintColor: Color.Orange, textColor: Color.Orange },
};

interface RenderableRow {
  id: EmptyCardRowId | FeatureRowId;
  text: string;
  emphasis: RowEmphasis;
  iconSource: Image.Source;
  iconTooltip: string;
  clockTooltip: string | null;
  actions: CardAction[];
}

function createRenderableRows(card: Card): RenderableRow[] {
  if (card.kind === "empty") {
    return card.rows.map((row) => ({ ...row, iconSource: EMPTY_CARD_ROW_ICON_SOURCES[row.id], clockTooltip: null }));
  }
  return [
    { id: "device", emphasis: "secondary", iconSource: Icon.Airpods, clockTooltip: null, ...card.deviceRow },
    ...card.featureRows.map((row) => ({
      ...row,
      emphasis: "primary" as const,
      iconSource: FEATURE_ROW_ICON_SOURCES[row.id],
    })),
  ];
}

function createClockAccessories(clockTooltip: string | null) {
  if (clockTooltip === null) return undefined;
  return [{ icon: { source: Icon.Clock, tintColor: Color.SecondaryText }, tooltip: clockTooltip }];
}

function renderActionPanel(actions: CardAction[]) {
  if (actions.length === 0) return undefined;
  return (
    <ActionPanel>
      {actions.map((action) => (
        <Action key={action} title={CARD_ACTION_TITLES[action]} onAction={() => runCardAction(action)} />
      ))}
    </ActionPanel>
  );
}

// Use the same text column for every row to keep their labels aligned.
function renderCardRow(row: RenderableRow) {
  const { iconTintColor, textColor } = ROW_EMPHASIS_COLORS[row.emphasis];
  return (
    <Widget.List.Item
      key={row.id}
      id={row.id}
      title=""
      subtitle={{ value: row.text, color: textColor }}
      icon={{ value: { source: row.iconSource, tintColor: iconTintColor }, tooltip: row.iconTooltip }}
      accessories={createClockAccessories(row.clockTooltip)}
      actions={renderActionPanel(row.actions)}
    />
  );
}

function PodsStatusCard({ card }: { card: Card }) {
  return (
    <Widget.List layout="rows" isLoading={false} actions={renderActionPanel(card.actions)}>
      {/* Raycast's Store review expects an empty state, although every card has rows. */}
      <Widget.EmptyState title="No status to show" />
      {createRenderableRows(card).map(renderCardRow)}
    </Widget.List>
  );
}

// Repeated reads can change timestamps without changing anything visible.
export const MemoizedPodsStatusCard = memo(
  PodsStatusCard,
  (previous, next) => JSON.stringify(previous.card) === JSON.stringify(next.card),
);
