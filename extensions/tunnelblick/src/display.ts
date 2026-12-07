import { Color, Icon, Image, List } from "@raycast/api";
import { CONNECTED, DISCONNECTED, DISCONNECTING, isTransitional } from "./tunnelblick";
import { Connection } from "./types/connection";

export type PendingKind = "connecting" | "disconnecting";
/** "checking": a configuration remembered from the previous run, shown until its state is loaded. */
export type DisplayKind = "connected" | "disconnected" | "checking" | PendingKind;

const APPEARANCE: Record<Exclude<DisplayKind, "checking">, { label: string; color: Color }> = {
  connected: { label: "Connected", color: Color.Green },
  disconnected: { label: "Disconnected", color: Color.Red },
  connecting: { label: "Connecting…", color: Color.Orange },
  disconnecting: { label: "Disconnecting…", color: Color.Orange },
};

/**
 * @param pending What was just asked for. Until Tunnelblick picks up the command, it is shown instead of the
 * previous state.
 */
export function getDisplayKind(status: string, pending?: PendingKind): DisplayKind {
  if (pending === "disconnecting" && status !== DISCONNECTED) {
    return "disconnecting";
  }
  if (pending === "connecting" && status === DISCONNECTED) {
    return "connecting";
  }
  if (status === CONNECTED) {
    return "connected";
  }
  if (status === DISCONNECTED) {
    return "disconnected";
  }
  return status === DISCONNECTING ? "disconnecting" : "connecting";
}

/** The same network icon in every state; only its color changes (untinted when disconnected). */
export function getIcon(kind: DisplayKind): Image.ImageLike {
  if (kind === "disconnected") {
    return Icon.Network;
  }
  const tintColor = kind === "checking" ? Color.SecondaryText : APPEARANCE[kind].color;
  return { source: Icon.Network, tintColor };
}

/** E.g. "GET_CONFIG" -> "Get config". */
export function formatState(state: string): string {
  const words = state.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The state tag, e.g. "Connected" or "Connecting… · Auth", after the traffic of a connected configuration. */
export function getAccessories(connection: Connection, kind: DisplayKind, showTraffic: boolean): List.Item.Accessory[] {
  if (kind === "checking") {
    return [];
  }
  const stage =
    kind === "connecting" && isTransitional(connection.status) ? ` · ${formatState(connection.status)}` : "";
  const tag = { tag: { value: APPEARANCE[kind].label + stage, color: APPEARANCE[kind].color } };
  if (!showTraffic || kind !== "connected") {
    return [tag];
  }
  // Tunnelblick's counters start when Tunnelblick launches, not when the connection is made.
  return [
    { icon: Icon.ArrowDown, text: formatBytes(connection.bytesIn), tooltip: "Received since Tunnelblick was launched" },
    { icon: Icon.ArrowUp, text: formatBytes(connection.bytesOut), tooltip: "Sent since Tunnelblick was launched" },
    tag,
  ];
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];

function formatBytes(bytes: number): string {
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < BYTE_UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value.toFixed(unit === 0 || value >= 100 ? 0 : 1)} ${BYTE_UNITS[unit]}`;
}
