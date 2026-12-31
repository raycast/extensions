import type { ConfirmedStateStore } from "../../confirmed-state/format";

export type CommandAction =
  "cycle-listening-mode" | "toggle-conversation-awareness" | "refresh-pods-status" | "manage-cli";

export type CardAction = CommandAction | "open-extension-settings" | "open-bluetooth-settings";

export type EmptyCardState =
  | "cli-missing"
  | "reading-status"
  | "refresh-pods-status-turned-off"
  | "not-connected"
  | "multiple-devices-connected"
  | "no-value-to-show";

export type EmptyCardRowId =
  | "device"
  | "bluetooth-settings"
  | "couldnt-read-status"
  | "manage-cli"
  | "cli-not-installed"
  | "refresh-pods-status-turned-off"
  | "extension-settings";

export type RowEmphasis = "primary" | "secondary" | "warning";

export interface EmptyCardRow {
  id: EmptyCardRowId;
  text: string;
  emphasis: RowEmphasis;
  iconTooltip: string;
  actions: CardAction[];
}

export interface EmptyCard {
  kind: "empty";
  state: EmptyCardState;
  rows: EmptyCardRow[];
  actions: CardAction[];
}

export interface DeviceRow {
  text: string;
  iconTooltip: string;
  actions: CardAction[];
}

export type FeatureRowId = "listening-mode" | "conversation-awareness";

export interface FeatureRow {
  id: FeatureRowId;
  text: string;
  iconTooltip: string;
  clockTooltip: string | null;
  actions: CardAction[];
}

export interface RowsCard {
  kind: "rows";
  deviceRow: DeviceRow;
  featureRows: FeatureRow[];
  actions: CardAction[];
}

export type Card = EmptyCard | RowsCard;

export interface CardSourceFacts {
  store: ConfirmedStateStore;
  isStatusRefreshRequestPending: boolean;
  isRefreshPodsStatusTurnedOff: boolean;
  isCliInstalled: boolean;
  nowEpochMilliseconds: number;
}
