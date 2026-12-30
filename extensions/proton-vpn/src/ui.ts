// The look shared by every list: tinted icons, the route drawing and escaped names.
import { Color, environment, Icon } from "@raycast/api";
import { getProgressIcon } from "@raycast/utils";
import { brand, danger, routeMarkdown, success, warning, type RouteMotion, type RouteView } from "./route";
import motion from "./route-motion.json";

export const appearance = {
  Connected: { source: Icon.CheckCircle, tintColor: success },
  Disconnected: { source: Icon.Circle, tintColor: Color.SecondaryText },
  Connecting: { source: Icon.CircleProgress, tintColor: brand },
  Dropped: { source: Icon.XMarkCircle, tintColor: danger },
};
export const attention = { source: Icon.ExclamationMark, tintColor: warning };
export const tint = (source: Icon) => ({ source, tintColor: brand });
export const quiet = (source: Icon) => ({ source, tintColor: Color.SecondaryText });

const dark = () => environment.appearance === "dark";

type ProgressIcon = ReturnType<typeof getProgressIcon>;
const darkLoadIcons: (ProgressIcon | undefined)[] = new Array(101);
const lightLoadIcons: (ProgressIcon | undefined)[] = new Array(101);

export function loadIcon(load: number): ProgressIcon {
  const isDark = dark();
  if (Number.isInteger(load) && load >= 0 && load <= 100) {
    const cache = isDark ? darkLoadIcons : lightLoadIcons;
    let icon = cache[load];
    if (icon === undefined) {
      icon = getProgressIcon(load / 100, isDark ? brand.dark : brand.light);
      cache[load] = icon;
    }
    return icon;
  }
  return getProgressIcon(load / 100, isDark ? brand.dark : brand.light);
}

const flags = new Map<string, string>();
// Proton lists the United Kingdom as UK. Its flag uses GB.
export function flag(code: string) {
  let emoji = flags.get(code);
  if (emoji === undefined) {
    emoji = String.fromCodePoint(...[...(code === "UK" ? "GB" : code)].map((letter) => 0x1f1a5 + letter.charCodeAt(0)));
    if (flags.size < 512) flags.set(code, emoji);
  }
  return emoji;
}

const numberFormat = new Intl.NumberFormat();
export const formatCount = (n: number) =>
  Number.isInteger(n) && n >= 0 && n < 1000 ? String(n) : numberFormat.format(n);

const updatedFormat = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});
export const formatUpdated = (epochSec: number) => updatedFormat.format(epochSec * 1000);

const listFormat = new Intl.ListFormat("en");
export const formatList = (items: string[]) => (items.length ? listFormat.format(items) : "");

// Names come from the CLI cache. Show them as plain text inside Markdown.
export const plain = (value: string) => value.replace(/\s+/g, " ").replace(/[\\`*_{}[\]<>#|!~]/g, "\\$&");

// Every row in a list has its own drawing, so reuse them while typing.
const maxDrawings = 2000;
const drawings = new Map<string, string>();

export function routeCacheKey(view: Omit<RouteView, "dark">, isDark: boolean) {
  const { state, focus, motionId, arrived, left, secureCore, load, city, country, entry, server, ip, version, shield } =
    view;
  return (
    state.length +
    ":" +
    state +
    (isDark ? "\x001" : "\x000") +
    (focus === undefined ? "\x00" : "\x00" + focus.length + ":" + focus) +
    (motionId === undefined ? "\x00" : "\x00" + motionId) +
    (arrived === undefined ? "\x00" : arrived ? "\x001" : "\x000") +
    (left === undefined ? "\x00" : left ? "\x001" : "\x000") +
    (secureCore === undefined ? "\x00" : secureCore ? "\x001" : "\x000") +
    (load === undefined ? "\x00" : "\x00" + load) +
    (city === undefined ? "\x00" : "\x00" + city.length + ":" + city) +
    (country === undefined ? "\x00" : "\x00" + country.length + ":" + country) +
    (entry === undefined ? "\x00" : "\x00" + entry.length + ":" + entry) +
    (server === undefined ? "\x00" : "\x00" + server.length + ":" + server) +
    (ip === undefined ? "\x00" : "\x00" + ip.length + ":" + ip) +
    (version === undefined ? "\x00" : "\x00" + version.length + ":" + version) +
    (shield === undefined ? "\x00" : "\x00" + shield.length + ":" + shield)
  );
}

export function drawRoute(view: Omit<RouteView, "dark">) {
  const isDark = dark();
  const key = routeCacheKey(view, isDark);
  let drawing = drawings.get(key);
  if (drawing !== undefined) {
    drawings.delete(key);
    drawings.set(key, drawing);
    return drawing;
  }
  // Raycast can reuse the last frame of an identical SVG across command launches.
  drawing = routeMarkdown({ ...view, dark: isDark, motionId: view.motionId ?? Date.now() }, motion as RouteMotion);
  if (drawings.size >= maxDrawings) {
    const oldest = drawings.keys().next().value;
    if (oldest !== undefined) drawings.delete(oldest);
  }
  drawings.set(key, drawing);
  return drawing;
}
