import { createDeviceRow, DEVICE_ICON_TOOLTIP } from "./device-row";
import { getLatestReadFinishedAtEpochMilliseconds } from "./recent-read";
import type { ConfirmedStateStore, FeatureRecord } from "../../confirmed-state/format";
import type { CardAction, CardSourceFacts, EmptyCard, EmptyCardRow } from "./card-model";

type ConnectionOutcome = "not-connected" | "multiple-devices-connected";

const MANAGE_CLI_ROW: EmptyCardRow = {
  id: "manage-cli",
  text: "Manage CLI",
  emphasis: "secondary",
  iconTooltip: "Install, update, or repair the CLI",
  actions: ["manage-cli"],
};

const EXTENSION_SETTINGS_ROW: EmptyCardRow = {
  id: "extension-settings",
  text: "Extension Settings",
  emphasis: "secondary",
  iconTooltip: "Turn on Refresh Pods Status in Raycast Settings",
  actions: ["open-extension-settings"],
};

const CONNECTION_CARD_ROW_COPY: Record<ConnectionOutcome, { deviceRowText: string; bluetoothSettingsTooltip: string }> =
  {
    "not-connected": {
      deviceRowText: "Not connected",
      bluetoothSettingsTooltip: "Connect your AirPods or Beats to your Mac",
    },
    "multiple-devices-connected": {
      deviceRowText: "Multiple devices",
      bluetoothSettingsTooltip: "Disconnect all but one pair of AirPods or Beats",
    },
  };

function isConnectionOutcome(outcome: string | null): outcome is ConnectionOutcome {
  return outcome === "not-connected" || outcome === "multiple-devices-connected";
}

function listFeatureRecords(store: ConfirmedStateStore): FeatureRecord<unknown>[] {
  return [store.listeningMode, store.conversationAwareness].flatMap((record) => (record ? [record] : []));
}

function selectConnectionOutcome(store: ConfirmedStateStore): ConnectionOutcome | null {
  const records = listFeatureRecords(store);
  const latestConfirmedReadFinishedAt = Math.max(
    ...records
      .filter((record) => record.latestReadOutcome === null)
      .map((record) => record.latestReadFinishedAtEpochMilliseconds),
  );
  const candidates = records
    .flatMap((record) =>
      isConnectionOutcome(record.latestReadOutcome)
        ? [{ outcome: record.latestReadOutcome, finishedAt: record.latestReadFinishedAtEpochMilliseconds }]
        : [],
    )
    .filter(({ finishedAt }) => finishedAt >= latestConfirmedReadFinishedAt)
    .sort(
      (first, second) =>
        second.finishedAt - first.finishedAt ||
        Number(second.outcome === "not-connected") - Number(first.outcome === "not-connected"),
    );
  return candidates[0]?.outcome ?? null;
}

function createCliMissingCard(): EmptyCard {
  return {
    kind: "empty",
    state: "cli-missing",
    rows: [
      {
        id: "cli-not-installed",
        text: "CLI not installed",
        emphasis: "warning",
        iconTooltip: "Open Manage CLI to set it up",
        actions: ["manage-cli"],
      },
      MANAGE_CLI_ROW,
    ],
    actions: ["manage-cli"],
  };
}

function createReadingStatusCard(): EmptyCard {
  return {
    kind: "empty",
    state: "reading-status",
    rows: [
      { id: "device", text: "Reading status…", emphasis: "secondary", iconTooltip: DEVICE_ICON_TOOLTIP, actions: [] },
    ],
    actions: [],
  };
}

function createRefreshPodsStatusTurnedOffCard(): EmptyCard {
  return {
    kind: "empty",
    state: "refresh-pods-status-turned-off",
    rows: [
      {
        id: "refresh-pods-status-turned-off",
        text: "Refresh Pods Status off",
        emphasis: "warning",
        iconTooltip: "Refresh Pods Status is turned off. Turn it on to show the status here",
        actions: ["open-extension-settings"],
      },
      EXTENSION_SETTINGS_ROW,
    ],
    actions: ["open-extension-settings"],
  };
}

/** The device row never names the device: the stored name may belong to another device. */
function createConnectionCard(
  connectionOutcome: ConnectionOutcome,
  refreshPodsStatusOrSettingsAction: CardAction,
): EmptyCard {
  const { deviceRowText, bluetoothSettingsTooltip } = CONNECTION_CARD_ROW_COPY[connectionOutcome];
  return {
    kind: "empty",
    state: connectionOutcome,
    rows: [
      {
        id: "device",
        text: deviceRowText,
        emphasis: "primary",
        iconTooltip: DEVICE_ICON_TOOLTIP,
        actions: ["open-bluetooth-settings", refreshPodsStatusOrSettingsAction],
      },
      {
        id: "bluetooth-settings",
        text: "Bluetooth Settings",
        emphasis: "secondary",
        iconTooltip: bluetoothSettingsTooltip,
        actions: ["open-bluetooth-settings"],
      },
    ],
    actions: [refreshPodsStatusOrSettingsAction, "open-bluetooth-settings"],
  };
}

export function createNoValueToShowCard(
  chosenDeviceName: string | null,
  refreshPodsStatusOrSettingsAction: CardAction,
): EmptyCard {
  const deviceRow = createDeviceRow(chosenDeviceName, refreshPodsStatusOrSettingsAction);
  return {
    kind: "empty",
    state: "no-value-to-show",
    rows: [
      { id: "device", emphasis: "secondary", ...deviceRow },
      {
        id: "couldnt-read-status",
        text: "Couldn't read status",
        emphasis: "warning",
        iconTooltip:
          refreshPodsStatusOrSettingsAction === "open-extension-settings"
            ? "Turn on Refresh Pods Status to try again"
            : "Run Refresh Pods Status to try again",
        actions: [refreshPodsStatusOrSettingsAction, "manage-cli"],
      },
      MANAGE_CLI_ROW,
    ],
    actions: [refreshPodsStatusOrSettingsAction, "manage-cli"],
  };
}

export function chooseCliMissingReadingStatusOrConnectionCard(
  { store, isStatusRefreshRequestPending, isRefreshPodsStatusTurnedOff, isCliInstalled }: CardSourceFacts,
  refreshPodsStatusOrSettingsAction: CardAction,
): EmptyCard | null {
  if (!isCliInstalled) return createCliMissingCard();

  if (getLatestReadFinishedAtEpochMilliseconds(store) === null) {
    if (isRefreshPodsStatusTurnedOff) return createRefreshPodsStatusTurnedOffCard();
    if (isStatusRefreshRequestPending) return createReadingStatusCard();
  }

  const connectionOutcome = selectConnectionOutcome(store);
  if (connectionOutcome !== null) return createConnectionCard(connectionOutcome, refreshPodsStatusOrSettingsAction);
  return null;
}
