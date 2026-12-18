// The settings, read once per command. A command sees the extension's and its own: the Dashboard's rows, ping and public
// address, and Processes' first sorting, are each read only there, and fall back to their defaults elsewhere.
import { Cache, getPreferenceValues } from "@raycast/api";
import { type Limits, limitsFrom } from "../alerts/limits";
import { DEFAULT_ROWS, PANES, type Pane } from "../core/panes";
import { type IpService, isIpService } from "../core/public-ip";
import { type SortKey, isSortKey } from "../core/process-list";

export type Motion = "smooth" | "balanced" | "off";
/**
 * Raycast's generated types for every command that has settings read here. Partial, because each command sees only the
 * extension's settings and its own.
 */
type Raw = Partial<Preferences.Dashboard & Preferences.Processes & Preferences.Widgets.LiveStats>;
/** The Dashboard rows with a setting. The core ones have none, and ALWAYS answers for them before this is asked. */
type PaneSetting = Extract<keyof Raw, `pane-${string}`>;
const paneSetting = (p: Pane) => `pane-${p}` as PaneSetting;

export type Prefs = {
  motion: Motion;
  unit: "c" | "f";
  rows: number;
  limits: Limits;
  /** The panes to list. The core ones always are. */
  panes: Set<Pane>;
  history: boolean;
  firstSort: SortKey;
  /** The service to ask for this Mac's public address. Nobody is asked without one. */
  publicIp?: IpService;
  /** The host on the internet to ping. */
  pingHost: string;
  /** The four charts in the Live Stats widget. */
  widgetSet: WidgetSet;
};

export const WIDGET_SETS = ["usage", "network", "health", "laptop"] as const;
export type WidgetSet = (typeof WIDGET_SETS)[number];
const isWidgetSet = (v: unknown): v is WidgetSet => WIDGET_SETS.includes(v as WidgetSet);
/** Rows every Dashboard lists, with no setting to hide them. */
const ALWAYS = new Set<Pane>(["overview", "cpu", "memory", "disk", "network", "system"]);

const PING_HOST = "1.1.1.1";

export function readPrefs(): Prefs {
  const raw = getPreferenceValues<Raw>();
  return {
    motion: raw.motion ?? "balanced",
    unit: raw.temperatureUnit === "f" ? "f" : "c",
    rows: Number(raw.listRows) || DEFAULT_ROWS,
    limits: limitsFrom(raw),
    panes: new Set(PANES.filter((p) => ALWAYS.has(p) || raw[paneSetting(p)] !== false)),
    history: raw["pane-history"] !== false,
    publicIp: isIpService(raw.publicIp) ? raw.publicIp : undefined,
    pingHost: raw.pingHost?.trim() || PING_HOST,
    firstSort: isSortKey(raw.firstSort) ? raw.firstSort : "cpu",
    widgetSet: isWidgetSet(raw.widgetSet) ? raw.widgetSet : "usage",
  };
}

/** The machine the Dashboard and Processes open with. In the cache, because a screen needs it for its first drawing. */
export type First = { id: string; name: string };
const cache = new Cache();
export function firstMachine(): First | undefined {
  try {
    const first = JSON.parse(cache.get("first") ?? "null") as First | null;
    return first?.id ? first : undefined;
  } catch {
    return undefined;
  }
}
export const setFirstMachine = (first: First | undefined) =>
  first ? cache.set("first", JSON.stringify(first)) : void cache.remove("first");
