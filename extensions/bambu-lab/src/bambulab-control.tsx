import {
  ActionPanel,
  Action,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  confirmAlert,
  Alert,
  LaunchProps,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { MqttClient } from "mqtt";
import { setTimeout as delay } from "node:timers/promises";
import { useState, useSyncExternalStore } from "react";
import { PrinterList } from "./printer-list";
import { createAMSStore, getAMSTintColor, getAMSTrayGroups } from "./utils/ams";
import { SEQUENCE_IDS, FTP_CONFIG } from "./utils/constants";
import { parsePrinterStatus, requestFullStatus, useMQTT, withPrinterConnection } from "./utils/mqtt";
import { getPrinterLight, hasActiveJob } from "./utils/printer-status";
import { getCachedPrinterPreview } from "./utils/printer-status-cache";
import type { Printer, PrinterStatus } from "./utils/types";

interface PrinterActionsProps {
  printer: Printer;
  status?: PrinterStatus;
  client?: MqttClient | null;
  onStatusChanged?: () => void;
}

function PrinterActions({ printer, status, client, onStatusChanged }: PrinterActionsProps) {
  const activeJob = hasActiveJob(status);
  const isPaused = status?.gcode_state === "PAUSE";
  const { node: lightNode, on: lightOn } = getPrinterLight(status?.lights_report);
  // Current firmware rejects every unsigned cloud command except the light.
  const lightOnly = printer.connection === "cloud";

  async function sendCommands(commands: object[], title: string) {
    async function publish(connection: MqttClient) {
      for (const [index, command] of commands.entries()) {
        if (index > 0) await delay(FTP_CONFIG.PREHEAT_DELAY_MS);
        if (!connection.connected) throw new Error("Printer disconnected");
        await connection.publishAsync(`device/${printer.serialNumber}/request`, JSON.stringify(command));
      }
    }

    try {
      if (client?.connected) await publish(client);
      else await withPrinterConnection(printer, publish);

      onStatusChanged?.();
      await showToast({ style: Toast.Style.Success, title });
    } catch (error) {
      await showFailureToast(error, { title: "Could Not Send Printer Command" });
    }
  }

  function setLight(on: boolean) {
    return sendCommands(
      [
        {
          system: {
            sequence_id: SEQUENCE_IDS.LIGHT_CONTROL,
            command: "ledctrl",
            led_node: lightNode,
            led_mode: on ? "on" : "off",
            led_on_time: 500,
            led_off_time: 500,
            loop_times: 0,
            interval_time: 0,
          },
        },
      ],
      "Light Command Sent",
    );
  }

  function controlPrint(command: "pause" | "resume" | "stop") {
    return sendCommands([{ print: { sequence_id: SEQUENCE_IDS.PRINT_CONTROL, command } }], "Print Command Sent");
  }

  function preheat(bedTemp: number, nozzleTemp: number) {
    return sendCommands(
      [
        { print: { sequence_id: SEQUENCE_IDS.BED_PREHEAT, command: "gcode_line", param: `M140 S${bedTemp}\n` } },
        { print: { sequence_id: SEQUENCE_IDS.NOZZLE_PREHEAT, command: "gcode_line", param: `M104 S${nozzleTemp}\n` } },
      ],
      bedTemp || nozzleTemp ? "Preheat Command Sent" : "Cooldown Command Sent",
    );
  }

  return (
    <ActionPanel.Section title="Printer Controls">
      {activeJob && !lightOnly && (
        <>
          <Action
            title={isPaused ? "Resume Printing" : "Pause Printing"}
            icon={isPaused ? Icon.Play : Icon.Pause}
            onAction={() => controlPrint(isPaused ? "resume" : "pause")}
          />
          <Action
            title="Stop Printing"
            icon={Icon.Stop}
            style={Action.Style.Destructive}
            onAction={async () => {
              if (
                await confirmAlert({
                  title: `Stop printing on ${printer.name}?`,
                  primaryAction: { title: "Stop", style: Alert.ActionStyle.Destructive },
                })
              ) {
                await controlPrint("stop");
              }
            }}
          />
        </>
      )}
      {lightOn === undefined ? (
        <ActionPanel.Submenu title="Light" icon={Icon.LightBulb}>
          <Action title="Enable Light" icon={Icon.LightBulb} onAction={() => setLight(true)} />
          <Action title="Disable Light" icon={Icon.LightBulbOff} onAction={() => setLight(false)} />
        </ActionPanel.Submenu>
      ) : (
        <Action
          title={lightOn ? "Disable Light" : "Enable Light"}
          icon={lightOn ? Icon.LightBulbOff : Icon.LightBulb}
          onAction={() => setLight(!lightOn)}
        />
      )}
      {!lightOnly && (
        <ActionPanel.Submenu title="Preheat" icon={Icon.Temperature}>
          <Action title="PLA (60°C / 220°C)" onAction={() => preheat(60, 220)} />
          <Action title="PETG (80°C / 250°C)" onAction={() => preheat(80, 250)} />
          <Action title="Cooldown (0°C)" icon={Icon.Snowflake} onAction={() => preheat(0, 0)} />
        </ActionPanel.Submenu>
      )}
    </ActionPanel.Section>
  );
}

function AMSView({ printer, onStatusChanged }: { printer: Printer; onStatusChanged?: () => void }) {
  const [status, setStatus] = useState<PrinterStatus>(() => getCachedPrinterPreview(printer)?.status ?? {});
  const [ams] = useState(createAMSStore);
  const units = useSyncExternalStore(ams.subscribe, ams.getSnapshot);
  const groups = getAMSTrayGroups(units);

  const { client, isConnecting } = useMQTT(printer, {
    pushAllOnConnect: true,
    onMessage: (_topic, message) => {
      const report = parsePrinterStatus(message);
      if (!report) return;
      if (report.ams !== undefined) ams.update(report.ams, report.msg === 1);
      setStatus((previous) => ({ ...previous, ...report }));
    },
  });

  function renderActions(copyTitle: string, copyContent: string) {
    return (
      <ActionPanel>
        <Action
          title="Refresh AMS Status"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={async () => {
            if (!client?.connected) {
              await showToast({ style: Toast.Style.Failure, title: "Printer Disconnected" });
              return;
            }
            requestFullStatus(client, printer.serialNumber);
          }}
        />
        <Action.CopyToClipboard title={copyTitle} content={copyContent} />
        <PrinterActions printer={printer} status={status} client={client} onStatusChanged={onStatusChanged} />
      </ActionPanel>
    );
  }

  let emptyTitle = "No AMS Data";
  let emptyDescription = "The printer has not reported AMS data yet.";
  if (groups.length) {
    emptyTitle = "No Matching Slots";
    emptyDescription = "";
  } else if (units?.length) {
    emptyTitle = "No AMS Slot Data";
    emptyDescription = "The printer reported an AMS unit without slot details.";
  } else if (units) {
    emptyTitle = "No AMS Units";
    emptyDescription = "The printer reported no AMS units.";
  }

  return (
    <List
      isLoading={isConnecting}
      navigationTitle={onStatusChanged ? `${printer.name} · AMS Content` : undefined}
      searchBarPlaceholder="Search slots or materials…"
    >
      <List.EmptyView
        icon={Icon.Circle}
        title={emptyTitle}
        description={emptyDescription}
        actions={renderActions("Copy Printer Name", printer.name)}
      />
      {groups.map(({ name, slots }) => (
        <List.Section key={name} title={name}>
          {slots.map(({ name, material, color, remaining }) => (
            <List.Item
              key={name}
              id={name}
              title={name}
              subtitle={material}
              icon={color ? { source: Icon.CircleFilled, tintColor: getAMSTintColor(color) } : Icon.Circle}
              keywords={color ? [color] : []}
              accessories={[
                ...(color ? [{ tag: { value: color, color }, tooltip: "Filament Color" }] : []),
                ...(remaining ? [{ text: remaining, tooltip: "Filament Remaining" }] : []),
              ]}
              actions={color ? renderActions("Copy Filament Color", color) : renderActions("Copy Slot Name", name)}
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

export default function Command({ launchContext }: LaunchProps<{ launchContext?: { printerId: string } }>) {
  return (
    <PrinterList
      actionTitle="View AMS Content"
      actionIcon={Icon.List}
      initialPrinterId={launchContext?.printerId}
      showStatusPreview
      renderPrinter={(printer, refreshStatus) => <AMSView printer={printer} onStatusChanged={refreshStatus} />}
      renderStatusActions={(printer, status, refreshStatus) => (
        <PrinterActions printer={printer} status={status} onStatusChanged={refreshStatus} />
      )}
    />
  );
}
